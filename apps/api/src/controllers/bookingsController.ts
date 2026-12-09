import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import type { Request } from 'express';
import {
  ACTIVE_BOOKING_STATUSES,
  BOOKING_MESSAGE_KINDS,
  BOOKING_QUOTE_STATUSES,
  BOOKING_STATUSES,
  MAINTENANCE_STATUSES,
  VEHICLE_3D_STATUSES,
} from '@skillfinder/shared';
import { env } from '../config/env';
import {
  Booking,
  BookingMessage,
  MaintenanceRecord,
  ProfessionalProfile,
  Review,
  User,
} from '../models';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from '../utils/errors';
import {
  mapBooking,
  mapBookingMessage,
  mapBookingVehicle,
  mapMaintenanceRecord,
  mapReview,
} from '../utils/mappers';
import {
  absoluteAssetUrl,
  vehicleMediaPath,
  vehicleModelPath,
} from '../utils/signedAssets';
import { paginated, parsePagination } from '../utils/pagination';
import {
  acceptBooking,
  cancelBooking,
  completeBooking,
  createBooking,
  markNoShow,
  rejectBooking,
  startBooking,
} from '../services/bookings';
import {
  createProfessionalProposal,
  pendingProposalForBooking,
  sharedMaintenanceForVehicle,
} from '../services/maintenance';
import {
  primaryVehicleMedia,
  vehicleModel3D,
} from '../services/garage';
import { idempotencyKeyFrom } from '../validators/bookings';
import { writeAuditLog } from '../utils/audit';
import { notifyUser } from '../services/notifications';

const bookingWithReview = async (
  booking: any,
  userId: string,
) => {
  if (!booking) return null;
  const id = String((booking as { _id?: unknown })._id ?? (booking as { id?: string }).id);
  const customerId = String(booking.customerId);
  const professionalId = String(booking.professionalId);
  const [myReview, customer, professional] = await Promise.all([
    Review.findOne({ bookingId: id, reviewerId: userId }),
    User.findById(customerId).select('customerRatingSummary').lean(),
    ProfessionalProfile.findOne({ userId: professionalId })
      .select('ratingSummary')
      .lean(),
  ]);
  const status = (booking as { status?: string }).status;
  return mapBooking(booking, {
    canReview:
      status === BOOKING_STATUSES.COMPLETED && !myReview && userId !== '',
    myReview: myReview ? mapReview(myReview) : null,
    customerRatingSummary: {
      average: customer?.customerRatingSummary?.average ?? 0,
      count: customer?.customerRatingSummary?.count ?? 0,
    },
    professionalRatingSummary: {
      average: professional?.ratingSummary?.average ?? 0,
      count: professional?.ratingSummary?.count ?? 0,
    },
  });
};

/**
 * Devuelve el vehiculo de la reserva respetando lo que el cliente compartio.
 * El cliente ve sus propios datos; el profesional solo lo autorizado.
 */
const vehicleExtrasForViewer = async (
  req: Request,
  booking: any,
  userId: string,
) => {
  const snapshot = booking.vehicleSnapshot;
  if (!booking.vehicleId || !snapshot) {
    return { vehicle: null, pendingMaintenanceProposal: null, bookingMaintenance: [] };
  }
  const isCustomer = String(booking.customerId) === userId;
  const isProfessional = String(booking.professionalId) === userId;
  const isAdmin = req.user?.role === 'ADMIN';
  const sharing = booking.vehicleSharing ?? {};
  const canSeePhoto = isCustomer || isAdmin || Boolean(sharing.sharePhotos);
  const canSeeModel = isCustomer || isAdmin || Boolean(sharing.shareModel3d);

  const [primary, model, pending, bookingRecords] = await Promise.all([
    primaryVehicleMedia(String(booking.vehicleId)),
    vehicleModel3D(String(booking.vehicleId)),
    pendingProposalForBooking(String(booking._id)),
    MaintenanceRecord.find({
      bookingId: booking._id,
      status: MAINTENANCE_STATUSES.CONFIRMED,
    })
      .sort({ performedAt: 1, createdAt: 1 })
      .lean(),
  ]);
  const bookingMaintenance = bookingRecords.map((record) =>
    mapMaintenanceRecord(record),
  );

  const photoUrl =
    primary && canSeePhoto
      ? absoluteAssetUrl(req, vehicleMediaPath(String(primary._id)))
      : null;
  const modelUrl =
    model &&
    model.status === VEHICLE_3D_STATUSES.READY &&
    canSeeModel
      ? absoluteAssetUrl(req, vehicleModelPath(String(booking.vehicleId)))
      : null;

  if (isCustomer || isAdmin) {
    return {
      vehicle: {
        id: String(booking.vehicleId),
        type: snapshot.type,
        make: snapshot.make,
        model: snapshot.model,
        year: snapshot.year ?? null,
        color: snapshot.color ?? null,
        mileage: snapshot.mileage ?? null,
        plate: snapshot.plate ?? null,
        photoUrl,
        modelUrl,
        modelStatus: snapshot.modelStatus ?? null,
        reason: sharing.reason ?? null,
        sharedMaintenance: [],
      },
      pendingMaintenanceProposal: pending ? mapMaintenanceRecord(pending) : null,
      bookingMaintenance,
    };
  }

  if (isProfessional) {
    const sharedMaintenance = sharing.shareMaintenance
      ? (await sharedMaintenanceForVehicle(String(booking.vehicleId))).map(
          (record) => mapMaintenanceRecord(record),
        )
      : [];
    return {
      vehicle: mapBookingVehicle(booking, {
        photoUrl,
        modelUrl,
        sharedMaintenance,
      }),
      pendingMaintenanceProposal: pending ? mapMaintenanceRecord(pending) : null,
      bookingMaintenance,
    };
  }

  return { vehicle: null, pendingMaintenanceProposal: null, bookingMaintenance: [] };
};

const bookingForViewer = async (
  req: Request,
  booking: any,
  userId: string,
) => {
  const base = await bookingWithReview(booking, userId);
  if (!base) return null;
  const extras = await vehicleExtrasForViewer(req, booking, userId);
  return { ...base, ...extras };
};

export const createBookingHandler = asyncHandler(async (req, res) => {
  const body = req.body as {
    professionalId: string;
    serviceId: string;
    startAt: string;
    notes?: string;
    serviceLocationType?: 'AT_BUSINESS' | 'AT_CUSTOMER';
    serviceLocation?: { latitude: number; longitude: number };
    idempotencyKey?: string;
    vehicleId?: string | null;
    vehicleSharing?: {
      sharePhotos?: boolean;
      shareMileage?: boolean;
      sharePlate?: boolean;
      shareMaintenance?: boolean;
      shareModel3d?: boolean;
      reason?: string | null;
    };
  };

  const headerKey = idempotencyKeyFrom(req.get('idempotency-key'));
  const idempotencyKey = headerKey ?? body.idempotencyKey ?? null;

  const result = await createBooking({
    customerId: req.user!.id,
    customerName: req.user!.name,
    professionalId: body.professionalId,
    serviceId: body.serviceId,
    startAt: body.startAt,
    notes: body.notes,
    serviceLocationType: body.serviceLocationType,
    serviceLocation: body.serviceLocation,
    idempotencyKey,
    vehicleId: body.vehicleId ?? null,
    vehicleSharing: body.vehicleSharing ?? null,
  });

  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'BOOKING_CREATED',
      entityType: 'BOOKING',
      entityId: String(result.booking._id),
      metadata: {
        reused: result.reused,
        idempotencyKey: Boolean(idempotencyKey),
        vehicleId: body.vehicleId ?? null,
      },
    },
    req,
  );

  res.status(result.reused ? 200 : 201).json({
    booking: await bookingForViewer(req, result.booking, req.user!.id),
    reused: result.reused,
  });
});

export const listMyBookings = asyncHandler(async (req, res) => {
  const query = req.query as unknown as {
    status?: string;
    scope?: 'upcoming' | 'history' | 'all';
  };
  const pagination = parsePagination(req.query as Record<string, unknown>);

  const filter: Record<string, unknown> = {};
  if (req.user!.role === 'CLIENT') filter.customerId = req.user!.id;
  else if (req.user!.role === 'PROFESSIONAL') filter.professionalId = req.user!.id;
  else if (req.user!.role === 'ADMIN') {
    // acceso administrativo sin filtro por participante
  } else {
    throw ApiError.forbidden();
  }

  if (query.status) filter.status = query.status;

  const now = new Date();
  const scope = query.scope ?? 'all';
  if (scope === 'upcoming') {
    filter.status = { $in: ACTIVE_BOOKING_STATUSES };
    filter.endAt = { $gte: now };
  } else if (scope === 'history') {
    filter.$or = [
      { endAt: { $lt: now } },
      {
        status: {
          $in: [
            BOOKING_STATUSES.COMPLETED,
            BOOKING_STATUSES.REJECTED,
            BOOKING_STATUSES.CANCELLED_BY_CLIENT,
            BOOKING_STATUSES.CANCELLED_BY_PROFESSIONAL,
            BOOKING_STATUSES.EXPIRED,
            BOOKING_STATUSES.NO_SHOW,
          ],
        },
      },
    ];
  }

  const sort: Record<string, 1 | -1> =
    scope === 'upcoming' ? { startAt: 1 } : { startAt: -1 };

  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .sort(sort)
      .skip(pagination.skip)
      .limit(pagination.pageSize)
      .lean(),
    Booking.countDocuments(filter),
  ]);

  const dto = await Promise.all(
    bookings.map((booking) => bookingForViewer(req, booking, req.user!.id)),
  );

  res.json(paginated(dto, total, pagination.page, pagination.pageSize));
});

export const getBooking = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw ApiError.notFound('La reserva no existe.');

  const isParticipant =
    String(booking.customerId) === req.user!.id ||
    String(booking.professionalId) === req.user!.id;
  if (!isParticipant && req.user!.role !== 'ADMIN') {
    throw ApiError.forbidden('No participas en esta reserva.');
  }

  res.json(await bookingForViewer(req, booking, req.user!.id));
});

export const listBookingMessages = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id).lean();
  if (!booking) throw ApiError.notFound('La reserva no existe.');
  const isParticipant =
    String(booking.customerId) === req.user!.id ||
    String(booking.professionalId) === req.user!.id;
  if (!isParticipant && req.user!.role !== 'ADMIN') {
    throw ApiError.forbidden('No participas en esta reserva.');
  }
  const messages = await BookingMessage.find({ bookingId: booking._id })
    .sort({ createdAt: 1 })
    .limit(500);
  res.json({ items: messages.map(mapBookingMessage) });
});

export const sendBookingMessage = asyncHandler(async (req, res) => {
  const body = req.body as { message: string };
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw ApiError.notFound('La reserva no existe.');
  const isCustomer = String(booking.customerId) === req.user!.id;
  const isProfessional = String(booking.professionalId) === req.user!.id;
  if (!isCustomer && !isProfessional) {
    throw ApiError.forbidden('Solo los participantes pueden enviar mensajes.');
  }

  const message = await BookingMessage.create({
    bookingId: booking._id,
    senderId: req.user!.id,
    senderName: req.user!.name,
    senderRole: req.user!.role,
    kind: BOOKING_MESSAGE_KINDS.TEXT,
    message: body.message.trim(),
  });

  const recipientId = isCustomer
    ? String(booking.professionalId)
    : String(booking.customerId);
  await notifyUser({
    userId: recipientId,
    type: 'BOOKING_MESSAGE',
    title: 'Nuevo mensaje en tu reserva',
    message: `${req.user!.name}: ${body.message.trim().slice(0, 160)}`,
    entityType: 'BOOKING',
    entityId: String(booking._id),
  });

  res.status(201).json({ message: mapBookingMessage(message) });
});

const quoteBookableStatuses: string[] = [
  BOOKING_STATUSES.CONFIRMED,
  BOOKING_STATUSES.IN_PROGRESS,
  BOOKING_STATUSES.COMPLETED,
];

export const createBookingQuote = asyncHandler(async (req, res) => {
  const body = req.body as {
    description: string;
    amount: number;
    currency?: string;
    message?: string;
  };
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw ApiError.notFound('La reserva no existe.');
  if (String(booking.professionalId) !== req.user!.id) {
    throw ApiError.forbidden('Solo el profesional de la reserva puede cotizar.');
  }
  if (!quoteBookableStatuses.includes(booking.status)) {
    throw ApiError.conflict(
      'Solo puedes cotizar servicios adicionales en reservas confirmadas, en curso o finalizadas.',
    );
  }

  const message = await BookingMessage.create({
    bookingId: booking._id,
    senderId: req.user!.id,
    senderName: req.user!.name,
    senderRole: req.user!.role,
    kind: BOOKING_MESSAGE_KINDS.QUOTE,
    message: body.message?.trim() ?? '',
    quote: {
      description: body.description.trim(),
      amount: body.amount,
      currency: body.currency?.trim() || 'BOB',
      status: BOOKING_QUOTE_STATUSES.PENDING,
    },
  });

  await notifyUser({
    userId: String(booking.customerId),
    type: 'BOOKING_QUOTE',
    title: 'Nueva cotizacion en tu reserva',
    message: `${req.user!.name} cotizo "${body.description.trim()}" por ${body.amount} ${body.currency?.trim() || 'BOB'}. Revisala y acepta o rechaza en el chat.`,
    entityType: 'BOOKING',
    entityId: String(booking._id),
  });

  res.status(201).json({ message: mapBookingMessage(message) });
});

export const respondBookingQuote = asyncHandler(async (req, res) => {
  const body = req.body as { decision: 'accepted' | 'rejected'; note?: string };
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw ApiError.notFound('La reserva no existe.');
  if (String(booking.customerId) !== req.user!.id) {
    throw ApiError.forbidden('Solo el cliente puede responder la cotizacion.');
  }

  const message = await BookingMessage.findOne({
    _id: req.params.messageId,
    bookingId: booking._id,
  });
  if (!message || message.kind !== BOOKING_MESSAGE_KINDS.QUOTE || !message.quote) {
    throw ApiError.notFound('La cotizacion no existe.');
  }
  if (message.quote.status !== BOOKING_QUOTE_STATUSES.PENDING) {
    throw ApiError.conflict('Esta cotizacion ya fue respondida.');
  }

  message.quote.status = body.decision;
  message.quote.respondedAt = new Date();
  message.quote.respondedByName = req.user!.name;
  message.quote.responseNote = body.note?.trim() || null;
  await message.save();

  await notifyUser({
    userId: String(booking.professionalId),
    type: 'BOOKING_QUOTE_RESPONSE',
    title:
      body.decision === 'accepted'
        ? 'Cotizacion aceptada'
        : 'Cotizacion rechazada',
    message: `${req.user!.name} ${
      body.decision === 'accepted' ? 'acepto' : 'rechazo'
    } la cotizacion "${message.quote.description}" por ${message.quote.amount} ${message.quote.currency}.`,
    entityType: 'BOOKING',
    entityId: String(booking._id),
  });

  res.json({ message: mapBookingMessage(message) });
});

const actionHandler =
  (
    action: (
      userId: string,
      bookingId: string,
      reason?: string,
    ) => Promise<unknown>,
    actionName: string,
  ) =>
    asyncHandler(async (req, res) => {
      const body = req.body as { reason?: string };
      const booking = await action(
        req.user!.id,
        req.params.id,
        body.reason,
      );
      await writeAuditLog(
        {
          actorId: req.user!.id,
          action: actionName,
          entityType: 'BOOKING',
          entityId: req.params.id,
          metadata: { reason: body.reason },
        },
        req,
      );
      res.json(await bookingForViewer(req, booking as never, req.user!.id));
    });

export const acceptBookingHandler = actionHandler(
  (userId, bookingId) => acceptBooking(userId, bookingId),
  'BOOKING_ACCEPTED',
);

export const rejectBookingHandler = actionHandler(
  (userId, bookingId, reason) => rejectBooking(userId, bookingId, reason),
  'BOOKING_REJECTED',
);

export const startBookingHandler = actionHandler(
  (userId, bookingId) => startBooking(userId, bookingId),
  'BOOKING_STARTED',
);

export const completeBookingHandler = actionHandler(
  (userId, bookingId) => completeBooking(userId, bookingId),
  'BOOKING_COMPLETED',
);

export const noShowHandler = actionHandler(
  (userId, bookingId, reason) => markNoShow(userId, bookingId, reason),
  'BOOKING_NO_SHOW',
);

export const cancelBookingHandler = asyncHandler(async (req, res) => {
  const body = req.body as { reason?: string };
  const booking = await cancelBooking({
    userId: req.user!.id,
    role: req.user!.role as 'CLIENT' | 'PROFESSIONAL' | 'ADMIN',
    bookingId: req.params.id,
    reason: body.reason,
  });
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'BOOKING_CANCELLED',
      entityType: 'BOOKING',
      entityId: req.params.id,
      metadata: { reason: body.reason },
    },
    req,
  );
  res.json(await bookingForViewer(req, booking, req.user!.id));
});

export const bookingsOverview = asyncHandler(async (req, res) => {
  if (req.user!.role !== 'PROFESSIONAL') {
    throw ApiError.forbidden('Solo profesionales tienen agenda.');
  }
  const zone = env.DEFAULT_TIMEZONE;
  const now = DateTime.now().setZone(zone);
  const soon = now.plus({ hours: 48 }).toUTC().toJSDate();

  const [pending, upcoming, totalCompleted, today] = await Promise.all([
    Booking.countDocuments({
      professionalId: req.user!.id,
      status: BOOKING_STATUSES.PENDING_PROFESSIONAL,
      holdExpiresAt: { $gt: new Date() },
    }),
    Booking.find({
      professionalId: req.user!.id,
      status: { $in: ACTIVE_BOOKING_STATUSES },
      startAt: { $gte: now.toUTC().toJSDate(), $lte: soon },
    })
      .sort({ startAt: 1 })
      .limit(10)
      .lean(),
    Booking.countDocuments({
      professionalId: req.user!.id,
      status: BOOKING_STATUSES.COMPLETED,
    }),
    Booking.countDocuments({
      professionalId: req.user!.id,
      startAt: {
        $gte: now.startOf('day').toUTC().toJSDate(),
        $lte: now.endOf('day').toUTC().toJSDate(),
      },
      status: { $in: ACTIVE_BOOKING_STATUSES },
    }),
  ]);

  res.json({
    pendingRequests: pending,
    todayBookings: today,
    completedTotal: totalCompleted,
    upcoming: upcoming.map((booking) => mapBooking(booking)),
  });
});

export const createMaintenanceProposalHandler = asyncHandler(
  async (req, res) => {
    const booking = await Booking.findById(req.params.id);
    if (!booking) throw ApiError.notFound('La reserva no existe.');
    if (String(booking.professionalId) !== req.user!.id) {
      throw ApiError.forbidden('La reserva no pertenece a tu agenda.');
    }
    const result = await createProfessionalProposal({
      professionalId: req.user!.id,
      professionalName: req.user!.name,
      bookingId: req.params.id,
      payload: req.body,
    });
    const record = result.record;
    await writeAuditLog(
      {
        actorId: req.user!.id,
        action: 'MAINTENANCE_RECORD_CREATED_BY_PROFESSIONAL',
        entityType: 'MAINTENANCE_RECORD',
        entityId: String(record._id),
        metadata: { bookingId: req.params.id },
      },
      req,
    );
    res.status(201).json({ proposal: mapMaintenanceRecord(record) });
  },
);
