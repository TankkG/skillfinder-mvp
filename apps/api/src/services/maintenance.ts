import mongoose, { Types } from 'mongoose';
import { DateTime } from 'luxon';
import {
  BOOKING_STATUSES,
  MAINTENANCE_RECOMMENDATION_STATUSES,
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  type MaintenanceStatus,
  type MaintenanceType,
} from '@skillfinder/shared';
import {
  Booking,
  MaintenanceRecommendation,
  MaintenanceRecord,
  Vehicle,
} from '../models';
import { ApiError } from '../utils/errors';
import { notifyUser } from './notifications';
import { loadOwnedVehicle } from './garage';

export interface MaintenanceProductInput {
  name: string;
  brand?: string | null;
  model?: string | null;
  specification?: string | null;
  quantity?: string | null;
}

export interface MaintenancePartInput {
  name: string;
  brand?: string | null;
  reference?: string | null;
  quantity?: string | null;
}

export interface MaintenanceInput {
  type: MaintenanceType;
  description: string;
  performedAt: string;
  mileageAtService?: number | null;
  products?: MaintenanceProductInput[];
  parts?: MaintenancePartInput[];
  nextIntervalKm?: number | null;
  nextIntervalMonths?: number | null;
  evidenceKeys?: string[];
  allowLowerMileage?: boolean;
}

const assertObjectId = (id: string, label: string): void => {
  if (!mongoose.isValidObjectId(id)) {
    throw ApiError.badRequest(`Identificador de ${label} invalido.`);
  }
};

const assertType = (type: string): MaintenanceType => {
  if (!Object.values(MAINTENANCE_TYPES).includes(type as MaintenanceType)) {
    throw ApiError.badRequest('Tipo de mantenimiento no permitido.');
  }
  return type as MaintenanceType;
};

const parsePerformedAt = (value: string): Date => {
  const parsed = DateTime.fromISO(value, { setZone: true });
  if (!parsed.isValid) {
    throw ApiError.badRequest('La fecha del mantenimiento no es valida.');
  }
  const date = parsed.toUTC().toJSDate();
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    throw ApiError.unprocessable(
      'La fecha del mantenimiento no puede estar en el futuro.',
    );
  }
  return date;
};

const normalizeProducts = (products?: MaintenanceProductInput[]) =>
  (products ?? [])
    .filter((product) => product && product.name && product.name.trim())
    .slice(0, 30)
    .map((product) => ({
      name: product.name.trim().slice(0, 160),
      brand: product.brand?.trim().slice(0, 120) ?? null,
      model: product.model?.trim().slice(0, 120) ?? null,
      specification: product.specification?.trim().slice(0, 120) ?? null,
      quantity: product.quantity?.trim().slice(0, 80) ?? null,
    }));

const normalizeParts = (parts?: MaintenancePartInput[]) =>
  (parts ?? [])
    .filter((part) => part && part.name && part.name.trim())
    .slice(0, 30)
    .map((part) => ({
      name: part.name.trim().slice(0, 160),
      brand: part.brand?.trim().slice(0, 120) ?? null,
      reference: part.reference?.trim().slice(0, 120) ?? null,
      quantity: part.quantity?.trim().slice(0, 80) ?? null,
    }));

const assertMileage = async (
  vehicleId: Types.ObjectId | string,
  mileage: number | null | undefined,
  allowLowerMileage: boolean,
): Promise<void> => {
  if (mileage === null || mileage === undefined) return;
  if (!Number.isFinite(mileage) || mileage < 0) {
    throw ApiError.badRequest('El kilometraje debe ser un numero positivo.');
  }
  if (allowLowerMileage) return;
  const latest = await MaintenanceRecord.findOne({
    vehicleId,
    status: MAINTENANCE_STATUSES.CONFIRMED,
    mileageAtService: { $ne: null },
  })
    .sort({ performedAt: -1, createdAt: -1 })
    .select('mileageAtService')
    .lean();
  const previous = latest?.mileageAtService;
  if (
    typeof previous === 'number' &&
    previous > 0 &&
    mileage < previous
  ) {
    throw ApiError.conflict(
      `El kilometraje (${mileage}) es menor al ultimo servicio registrado (${previous}). Confirma la correccion de forma explicita.`,
    );
  }
};

/**
 * Crea la recomendacion derivada de un mantenimiento confirmado. Nunca se
 * inventan intervalos universales: solo se usan los intervalos que el dueno o
 * el profesional indicaron explicitamente en el registro.
 */
export const createRecommendationForRecord = async (
  record: {
    _id: Types.ObjectId | string;
    vehicleId: Types.ObjectId | string;
    performedAt: Date;
    mileageAtService?: number | null;
    nextIntervalKm?: number | null;
    nextIntervalMonths?: number | null;
  },
) => {
  const hasKm =
    typeof record.nextIntervalKm === 'number' && record.nextIntervalKm > 0;
  const hasMonths =
    typeof record.nextIntervalMonths === 'number' &&
    record.nextIntervalMonths > 0;
  if (!hasKm && !hasMonths) return null;

  const targetMileage =
    hasKm && typeof record.mileageAtService === 'number'
      ? record.mileageAtService + (record.nextIntervalKm as number)
      : null;
  const targetDate = hasMonths
    ? DateTime.fromJSDate(new Date(record.performedAt))
        .plus({ months: record.nextIntervalMonths as number })
        .toUTC()
        .toJSDate()
    : null;

  const recommendationType =
    targetMileage !== null && targetDate !== null
      ? 'both'
      : targetMileage !== null
        ? 'mileage'
        : 'date';

  const recommendation = await MaintenanceRecommendation.create({
    vehicleId: record.vehicleId,
    maintenanceRecordId: record._id,
    recommendationType,
    targetDate,
    targetMileage,
    sourceReferences: [],
    conditions:
      'Intervalo indicado explicitamente al registrar el mantenimiento. No es un intervalo universal; revisa el manual del fabricante.',
    confidence: 'unknown',
    status: MAINTENANCE_RECOMMENDATION_STATUSES.UPCOMING,
  });

  return recommendation;
};

export const listMaintenanceRecords = async (
  vehicleId: string,
  options: { includePending?: boolean; limit?: number } = {},
) => {
  const statuses = options.includePending
    ? [
        MAINTENANCE_STATUSES.CONFIRMED,
        MAINTENANCE_STATUSES.PENDING_OWNER_CONFIRMATION,
      ]
    : [MAINTENANCE_STATUSES.CONFIRMED];
  return MaintenanceRecord.find({ vehicleId, status: { $in: statuses } })
    .sort({ performedAt: -1, createdAt: -1 })
    .limit(options.limit ?? 100)
    .lean();
};

export const createOwnerRecord = async (
  ownerId: string,
  vehicleId: string,
  input: MaintenanceInput,
) => {
  const vehicle = await loadOwnedVehicle(ownerId, vehicleId);
  const type = assertType(input.type);
  if (!input.description || input.description.trim().length < 3) {
    throw ApiError.badRequest('Describe el trabajo realizado.');
  }
  await assertMileage(
    vehicle._id,
    input.mileageAtService ?? null,
    Boolean(input.allowLowerMileage),
  );

  const performedAt = parsePerformedAt(input.performedAt);
  const record = await MaintenanceRecord.create({
    vehicleId: vehicle._id,
    createdBy: new Types.ObjectId(ownerId),
    createdByName: '',
    confirmedByOwnerAt: new Date(),
    type,
    description: input.description.trim().slice(0, 2000),
    performedAt,
    mileageAtService: input.mileageAtService ?? null,
    products: normalizeProducts(input.products),
    parts: normalizeParts(input.parts),
    evidenceKeys: (input.evidenceKeys ?? []).slice(0, 10),
    nextIntervalKm: input.nextIntervalKm ?? null,
    nextIntervalMonths: input.nextIntervalMonths ?? null,
    status: MAINTENANCE_STATUSES.CONFIRMED,
  });

  if (
    typeof input.mileageAtService === 'number' &&
    (vehicle.currentMileage === null ||
      vehicle.currentMileage === undefined ||
      input.mileageAtService > vehicle.currentMileage)
  ) {
    vehicle.currentMileage = input.mileageAtService;
    await vehicle.save();
  }

  const recommendation = await createRecommendationForRecord(record);
  return { record, recommendation };
};

export const updateOwnerRecord = async (
  ownerId: string,
  recordId: string,
  input: Partial<MaintenanceInput>,
) => {
  assertObjectId(recordId, 'mantenimiento');
  const record = await MaintenanceRecord.findById(recordId);
  if (!record) throw ApiError.notFound('El mantenimiento no existe.');
  const vehicle = await loadOwnedVehicle(ownerId, String(record.vehicleId));
  if (record.status !== MAINTENANCE_STATUSES.CONFIRMED) {
    throw ApiError.conflict(
      'Solo puedes editar mantenimientos confirmados por ti.',
    );
  }

  if (input.type !== undefined) record.type = assertType(input.type);
  if (input.description !== undefined) {
    if (input.description.trim().length < 3) {
      throw ApiError.badRequest('Describe el trabajo realizado.');
    }
    record.description = input.description.trim().slice(0, 2000);
  }
  if (input.performedAt !== undefined) {
    record.performedAt = parsePerformedAt(input.performedAt);
  }
  if (input.mileageAtService !== undefined) {
    await assertMileage(
      vehicle._id,
      input.mileageAtService,
      Boolean(input.allowLowerMileage),
    );
    record.mileageAtService = input.mileageAtService;
  }
  if (input.products !== undefined) {
    record.products = normalizeProducts(input.products) as never;
  }
  if (input.parts !== undefined) {
    record.parts = normalizeParts(input.parts) as never;
  }
  if (input.nextIntervalKm !== undefined) {
    record.nextIntervalKm = input.nextIntervalKm;
  }
  if (input.nextIntervalMonths !== undefined) {
    record.nextIntervalMonths = input.nextIntervalMonths;
  }
  await record.save();

  await MaintenanceRecommendation.deleteMany({
    maintenanceRecordId: record._id,
    status: MAINTENANCE_RECOMMENDATION_STATUSES.UPCOMING,
  });
  const recommendation = await createRecommendationForRecord(record);
  return { record, recommendation };
};

export const cancelOwnerRecord = async (ownerId: string, recordId: string) => {
  assertObjectId(recordId, 'mantenimiento');
  const record = await MaintenanceRecord.findById(recordId);
  if (!record) throw ApiError.notFound('El mantenimiento no existe.');
  await loadOwnedVehicle(ownerId, String(record.vehicleId));
  if (record.status === MAINTENANCE_STATUSES.PENDING_OWNER_CONFIRMATION) {
    throw ApiError.conflict(
      'Para una propuesta pendiente usa la confirmacion o el rechazo.',
    );
  }
  record.status = MAINTENANCE_STATUSES.CANCELLED;
  await record.save();
  await MaintenanceRecommendation.deleteMany({
    maintenanceRecordId: record._id,
  });
  return record;
};

export const dismissRecommendation = async (
  ownerId: string,
  recommendationId: string,
) => {
  assertObjectId(recommendationId, 'recordatorio');
  const recommendation = await MaintenanceRecommendation.findById(
    recommendationId,
  );
  if (!recommendation) {
    throw ApiError.notFound('El recordatorio no existe.');
  }
  await loadOwnedVehicle(ownerId, String(recommendation.vehicleId));
  recommendation.status = MAINTENANCE_RECOMMENDATION_STATUSES.DISMISSED;
  recommendation.dismissedAt = new Date();
  await recommendation.save();
  return recommendation;
};

const proposalBookableStatuses: string[] = [
  BOOKING_STATUSES.CONFIRMED,
  BOOKING_STATUSES.IN_PROGRESS,
  BOOKING_STATUSES.COMPLETED,
];

/**
 * El profesional registra el mantenimiento directamente en el historial del
 * cliente: queda confirmado al instante, actualiza el kilometraje del vehiculo
 * y programa el proximo servicio segun los intervalos indicados. El cliente
 * recibe una notificacion con el detalle.
 */
export const createProfessionalProposal = async (input: {
  professionalId: string;
  professionalName: string;
  bookingId: string;
  payload: MaintenanceInput;
}) => {
  assertObjectId(input.bookingId, 'reserva');
  const booking = await Booking.findById(input.bookingId);
  if (!booking) throw ApiError.notFound('La reserva no existe.');
  if (String(booking.professionalId) !== input.professionalId) {
    throw ApiError.forbidden('La reserva no pertenece a tu agenda.');
  }
  if (!proposalBookableStatuses.includes(booking.status)) {
    throw ApiError.conflict(
      'Solo puedes registrar mantenimiento para reservas confirmadas, en curso o finalizadas.',
    );
  }
  if (!booking.vehicleId || !booking.vehicleSnapshot) {
    throw ApiError.unprocessable(
      'La reserva no tiene un vehiculo asociado por el cliente.',
    );
  }

  const type = assertType(input.payload.type);
  if (!input.payload.description || input.payload.description.trim().length < 3) {
    throw ApiError.badRequest('Describe el trabajo realizado.');
  }
  await assertMileage(
    booking.vehicleId,
    input.payload.mileageAtService ?? null,
    Boolean(input.payload.allowLowerMileage),
  );

  const record = await MaintenanceRecord.create({
    vehicleId: booking.vehicleId,
    createdBy: new Types.ObjectId(input.professionalId),
    createdByName: input.professionalName,
    confirmedByOwnerAt: null,
    bookingId: booking._id,
    professionalId: new Types.ObjectId(input.professionalId),
    type,
    description: input.payload.description.trim().slice(0, 2000),
    performedAt: parsePerformedAt(input.payload.performedAt),
    mileageAtService: input.payload.mileageAtService ?? null,
    products: normalizeProducts(input.payload.products),
    parts: normalizeParts(input.payload.parts),
    evidenceKeys: (input.payload.evidenceKeys ?? []).slice(0, 10),
    nextIntervalKm: input.payload.nextIntervalKm ?? null,
    nextIntervalMonths: input.payload.nextIntervalMonths ?? null,
    status: MAINTENANCE_STATUSES.CONFIRMED,
  });

  if (
    typeof input.payload.mileageAtService === 'number' &&
    input.payload.mileageAtService > 0
  ) {
    await Vehicle.updateOne(
      { _id: booking.vehicleId },
      { $max: { currentMileage: input.payload.mileageAtService } },
    );
  }

  const recommendation = await createRecommendationForRecord(record);

  await notifyUser({
    userId: String(booking.customerId),
    type: 'MAINTENANCE_RECORDED',
    title: 'Mantenimiento registrado en tu historial',
    message: `${input.professionalName} registro "${input.payload.description.trim().slice(0, 120)}" en tu vehiculo. Ya aparece en tu historial con los productos, repuestos y el proximo servicio.`,
    entityType: 'VEHICLE',
    entityId: String(booking.vehicleId),
  });

  return { record, recommendation };
};

const loadPendingProposal = async (ownerId: string, recordId: string) => {
  assertObjectId(recordId, 'mantenimiento');
  const record = await MaintenanceRecord.findById(recordId);
  if (!record) throw ApiError.notFound('El mantenimiento no existe.');
  const vehicle = await loadOwnedVehicle(ownerId, String(record.vehicleId));
  if (record.status !== MAINTENANCE_STATUSES.PENDING_OWNER_CONFIRMATION) {
    throw ApiError.conflict(
      'La propuesta ya fue procesada o no requiere confirmacion.',
    );
  }
  return { record, vehicle };
};

export const confirmProfessionalProposal = async (
  ownerId: string,
  recordId: string,
) => {
  const { record } = await loadPendingProposal(ownerId, recordId);
  record.status = MAINTENANCE_STATUSES.CONFIRMED;
  record.confirmedByOwnerAt = new Date();
  await record.save();

  if (
    typeof record.mileageAtService === 'number' &&
    record.mileageAtService > 0
  ) {
    await Vehicle.updateOne(
      { _id: record.vehicleId },
      { $max: { currentMileage: record.mileageAtService } },
    );
  }

  const recommendation = await createRecommendationForRecord(record);

  if (record.professionalId) {
    await notifyUser({
      userId: String(record.professionalId),
      type: 'MAINTENANCE_PROPOSAL_CONFIRMED',
      title: 'Propuesta confirmada',
      message:
        'El cliente confirmo la propuesta de mantenimiento y ya forma parte de su historial.',
      entityType: 'MAINTENANCE_RECORD',
      entityId: String(record._id),
    });
  }

  return { record, recommendation };
};

export const rejectProfessionalProposal = async (
  ownerId: string,
  recordId: string,
  reason?: string,
) => {
  const { record } = await loadPendingProposal(ownerId, recordId);
  record.status = MAINTENANCE_STATUSES.REJECTED;
  record.rejectionReason = reason?.trim().slice(0, 500) ?? null;
  await record.save();

  if (record.professionalId) {
    await notifyUser({
      userId: String(record.professionalId),
      type: 'MAINTENANCE_PROPOSAL_REJECTED',
      title: 'Propuesta rechazada',
      message:
        'El cliente rechazo la propuesta de mantenimiento. No se agrego a su historial.',
      entityType: 'MAINTENANCE_RECORD',
      entityId: String(record._id),
    });
  }

  return record;
};

export const pendingProposalForBooking = async (bookingId: string) =>
  MaintenanceRecord.findOne({
    bookingId,
    status: MAINTENANCE_STATUSES.PENDING_OWNER_CONFIRMATION,
  }).lean();

export const sharedMaintenanceForVehicle = async (vehicleId: string) =>
  MaintenanceRecord.find({
    vehicleId,
    status: MAINTENANCE_STATUSES.CONFIRMED,
  })
    .sort({ performedAt: -1 })
    .limit(30)
    .lean();

export const assertRecordStatus = (
  record: { status: string },
  status: MaintenanceStatus,
): void => {
  if (record.status !== status) {
    throw ApiError.conflict(`El mantenimiento no esta en estado ${status}.`);
  }
};
