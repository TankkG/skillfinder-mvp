import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import { logger } from '../config/logger';
import { env } from '../config/env';
import {
  AuditLog,
  Booking,
  BookingMessage,
  MaintenanceRecord,
  ProfessionalProfile,
  Review,
  Service,
  ServiceArea,
  User,
  Vehicle,
} from '../models';
import {
  auditEventsTotal,
  bidirectionalReviewRatio,
  bookingConfirmationRatio,
  bookingDemandByDistrict,
  bookingEventsTotal,
  bookingHistory,
  bookingsByCustomer,
  bookingsByDay,
  bookingsByProfessional,
  bookingsByStatus,
  bookingsCreatedByWeek,
  bookingsMonthly,
  clientRanking,
  databaseConnected,
  maintenanceByProfessional,
  maintenanceHistory,
  metricsLastRefreshTimestamp,
  metricsRefreshErrors,
  moderationBlockedUsers,
  moderationHiddenReviews,
  postServiceFeedbackAverage,
  professionalRanking,
  professionalsByVerification,
  professionalsVerifiedRatio,
  quoteAmountByDay,
  quoteAmountByStatus,
  quoteCountByStatus,
  quoteHistory,
  reviewAverage,
  reviewCount,
  reviewHistory,
  reviewRatingDistribution,
  reviewRatingDistributionByCategory,
  servicesByMonth,
  servicesByProfessional,
  servicesCompletedByCategory,
  serviceCategoryInfo,
  userDirectory,
  userRegistrationTarget,
  userRegistrationsByDay,
  userRegistrationsByMonth,
  usersRegistered,
  vehicleDirectory,
} from './registry';

type CountRow = { _id: string; count: number };
type MonthlyRow = { _id: { month: string; status: string }; count: number };
type WeeklyBookingRow = { week: string; count: number };
type ServiceRow = { _id: { category: string; subservice: string }; count: number };
const asCount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const VERIFICATION_STATUSES = [
  'INCOMPLETE',
  'PENDING_VERIFICATION',
  'APPROVED',
  'REJECTED',
  'REQUIRES_CORRECTION',
  'SUSPENDED',
] as const;
const BOOKING_STATUSES = [
  'PENDING_PROFESSIONAL',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'REJECTED',
  'CANCELLED_BY_CLIENT',
  'CANCELLED_BY_PROFESSIONAL',
  'EXPIRED',
  'NO_SHOW',
] as const;
const REVIEW_DIRECTIONS = [
  'CUSTOMER_TO_PROFESSIONAL',
  'PROFESSIONAL_TO_CUSTOMER',
] as const;
const CATEGORY_CODES = ['MEC', 'CHA', 'GOM', 'ELA'] as const;
const RATINGS = [1, 2, 3, 4, 5] as const;

/**
 * Escribe una serie por cada valor esperado y usa 0 cuando la base aun no
 * tiene registros. Asi Grafana no muestra "No data" en los paneles.
 */
const setCounterRowsWithZeros = (
  metric: { set: (value: number, labels?: Record<string, string | number>) => void },
  rows: Array<{ _id: string; count: number }>,
  labelName: string,
  expectedValues: readonly string[],
): void => {
  const counts = new Map(rows.map((row) => [row._id, asCount(row.count)]));
  for (const value of expectedValues) {
    metric.set(counts.get(value) ?? 0, { [labelName]: value });
  }
  for (const [value, count] of counts) {
    if (!expectedValues.includes(value)) metric.set(count, { [labelName]: value });
  }
};

const monthStart = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
};

const pseudonymFor = (index: number): string => {
  let n = index;
  let result = '';
  do {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Cliente ${result}`;
};

/**
 * Limites de filas historicas. Prometheus no esta pensado para guardar toda
 * la base, pero en el piloto necesitamos que los dashboards muestren quien y
 * cuando. Guardamos las filas mas recientes y dejamos los agregados completos
 * en las metricas de conteo.
 */
const PERSON_HISTORY_LIMIT = 500;

/** Devuelve el campo si tiene texto; si esta vacio, usa el respaldo. */
const filledText = (field: string, fallback: unknown) => ({
  $cond: [
    { $gt: [{ $strLenCP: { $ifNull: [field, ''] } }, 0] },
    field,
    fallback,
  ],
});

/** Limpia y recorta un valor para usarlo como etiqueta de Prometheus. */
const safeLabel = (
  value: unknown,
  fallback = 'Sin dato',
  maxLength = 160,
): string => {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!text) return fallback;
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
};

/** Une productos o repuestos en un texto legible para la tabla. */
const joinMaterials = (items: unknown, fallback: string): string => {
  if (!Array.isArray(items)) return fallback;
  const text = items
    .map((item) => {
      if (!item || typeof item !== 'object') return '';
      const row = item as Record<string, unknown>;
      return [row.brand, row.name, row.reference]
        .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
        .join(' ');
    })
    .filter(Boolean)
    .join(', ');
  return text || fallback;
};

const recentMonths = (count: number): string[] => {
  const now = DateTime.now().setZone(env.DEFAULT_TIMEZONE);
  return Array.from({ length: count }, (_, index) =>
    now.minus({ months: count - 1 - index }).toFormat('yyyy-MM'),
  );
};

const recentDays = (count: number): string[] => {
  const now = DateTime.now().setZone(env.DEFAULT_TIMEZONE);
  return Array.from({ length: count }, (_, index) =>
    now.minus({ days: count - 1 - index }).toFormat('yyyy-MM-dd'),
  );
};

const monthsAgoStart = (months: number): Date =>
  DateTime.now()
    .setZone(env.DEFAULT_TIMEZONE)
    .minus({ months })
    .startOf('month')
    .toJSDate();

const daysAgoStart = (days: number): Date =>
  DateTime.now()
    .setZone(env.DEFAULT_TIMEZONE)
    .minus({ days })
    .startOf('day')
    .toJSDate();

const vehicleText = {
  $trim: {
    input: {
      $concat: [
        { $ifNull: ['$vehicleSnapshot.make', ''] },
        ' ',
        { $ifNull: ['$vehicleSnapshot.model', ''] },
        ' ',
        { $ifNull: ['$vehicleSnapshot.plate', ''] },
      ],
    },
  },
};

export const refreshBusinessMetrics = async (): Promise<void> => {
  if (mongoose.connection.readyState !== 1) {
    databaseConnected.set(0);
    return;
  }

  try {
    const [
      registeredClients,
      registeredProfessionals,
      verificationRows,
      bookingStatusRows,
      totalBookings,
      confirmedBookings,
      monthlyRows,
      weeklyBookingRows,
      reviewRows,
      completedBookingCount,
      bidirectionalRows,
      feedbackRows,
      blockedUsers,
      hiddenReviews,
      auditRows,
      districtRows,
      categoryServiceRows,
      professionalCompletionRows,
      professionalRankingRows,
      completedByCustomerRows,
      customerReviewRows,
      ratingDistributionRows,
      categoryRatingDistributionRows,
      directoryRows,
      registrationMonthlyRows,
      registrationDailyRows,
      bookingPersonRows,
      bookingDailyRows,
      bookingHistoryRows,
      servicePersonRows,
      serviceMonthlyRows,
      vehicleDirectoryRows,
      maintenanceHistoryRows,
      maintenanceMonthlyRows,
      quoteHistoryRows,
      quoteDailyRows,
      quoteTotalsRows,
      reviewHistoryRows,
    ] = await Promise.all([
      User.countDocuments({ role: 'CLIENT' }),
      User.countDocuments({ role: 'PROFESSIONAL' }),
      ProfessionalProfile.aggregate([
        { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
      ]) as Promise<CountRow[]>,
      Booking.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]) as Promise<CountRow[]>,
      Booking.countDocuments(),
      Booking.countDocuments({
        status: { $in: ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'] },
      }),
      Booking.aggregate([
        {
          $project: {
            status: 1,
            eventDate: {
              $switch: {
                branches: [
                  {
                    case: { $eq: ['$status', 'COMPLETED'] },
                    then: { $ifNull: ['$completedAt', '$updatedAt'] },
                  },
                  {
                    case: {
                      $in: [
                        '$status',
                        ['CANCELLED_BY_CLIENT', 'CANCELLED_BY_PROFESSIONAL'],
                      ],
                    },
                    then: { $ifNull: ['$cancelledAt', '$updatedAt'] },
                  },
                ],
                default: '$createdAt',
              },
            },
          },
        },
        { $match: { eventDate: { $gte: monthStart() } } },
        {
          $match: {
            status: {
              $in: [
                'COMPLETED',
                'CANCELLED_BY_CLIENT',
                'CANCELLED_BY_PROFESSIONAL',
              ],
            },
          },
        },
        {
          $project: {
            status: {
              $cond: [
                { $eq: ['$status', 'COMPLETED'] },
                'COMPLETED',
                'CANCELLED',
              ],
            },
            month: {
              $dateToString: {
                format: '%Y-%m',
                date: '$eventDate',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
        {
          $group: {
            _id: { month: '$month', status: '$status' },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.month': 1 } },
      ]) as Promise<MonthlyRow[]>,
      Booking.aggregate([
        {
          $match: {
            createdAt: { $gte: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000) },
          },
        },
        {
          $group: {
            _id: {
              $dateTrunc: {
                date: '$createdAt',
                unit: 'week',
                startOfWeek: 'monday',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
            count: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            week: {
              $dateToString: {
                format: '%G-W%V',
                date: '$_id',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
            count: 1,
          },
        },
        { $sort: { week: 1 } },
      ]) as Promise<WeeklyBookingRow[]>,
      Review.aggregate([
        { $match: { moderationStatus: 'PUBLISHED' } },
        {
          $group: {
            _id: '$direction',
            average: { $avg: '$rating' },
            count: { $sum: 1 },
          },
        },
      ]) as Promise<Array<{ _id: string; average: number; count: number }>>,
      Booking.countDocuments({ status: 'COMPLETED' }),
      Review.aggregate([
        {
          $match: {
            moderationStatus: 'PUBLISHED',
            direction: {
              $in: ['CUSTOMER_TO_PROFESSIONAL', 'PROFESSIONAL_TO_CUSTOMER'],
            },
          },
        },
        {
          $group: {
            _id: '$bookingId',
            directions: { $addToSet: '$direction' },
          },
        },
        {
          $match: {
            directions: {
              $all: ['CUSTOMER_TO_PROFESSIONAL', 'PROFESSIONAL_TO_CUSTOMER'],
            },
          },
        },
        { $count: 'count' },
      ]) as Promise<Array<{ count: number }>>,
      Review.aggregate([
        { $match: { moderationStatus: 'PUBLISHED' } },
        {
          $lookup: {
            from: Booking.collection.name,
            localField: 'bookingId',
            foreignField: '_id',
            as: 'booking',
          },
        },
        { $unwind: '$booking' },
        { $match: { 'booking.status': 'COMPLETED' } },
        { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]) as Promise<Array<{ average: number; count: number }>>,
      User.countDocuments({ status: 'BLOCKED' }),
      Review.countDocuments({ moderationStatus: 'HIDDEN' }),
      AuditLog.aggregate([
        { $group: { _id: '$action', count: { $sum: 1 } } },
      ]) as Promise<CountRow[]>,
      Booking.aggregate([
        { $lookup: {
          from: ProfessionalProfile.collection.name,
          localField: 'professionalId',
          foreignField: 'userId',
          as: 'profile',
        } },
        { $unwind: '$profile' },
        { $lookup: {
          from: ServiceArea.collection.name,
          localField: 'profile.serviceAreaId',
          foreignField: '_id',
          as: 'area',
        } },
        { $unwind: '$area' },
        { $group: { _id: '$area.code', count: { $sum: 1 } } },
        { $match: { count: { $gte: env.GRAFANA_MIN_DISTRICT_RECORDS } } },
      ]) as Promise<CountRow[]>,
      Booking.aggregate([
        { $match: { status: 'COMPLETED' } },
        { $lookup: {
          from: Service.collection.name,
          localField: 'serviceId',
          foreignField: '_id',
          as: 'service',
        } },
        { $unwind: '$service' },
        {
          $group: {
            _id: {
              category: '$service.categoryCode',
              subservice: {
                $ifNull: ['$service.specialtyName', '$service.name'],
              },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]) as Promise<ServiceRow[]>,
      Booking.aggregate([
        { $match: { status: 'COMPLETED' } },
        { $group: { _id: '$professionalId', completions: { $sum: 1 } } },
      ]) as Promise<Array<{ _id: mongoose.Types.ObjectId; completions: number }>>,
      Review.aggregate([
        {
          $match: {
            direction: 'CUSTOMER_TO_PROFESSIONAL',
            moderationStatus: 'PUBLISHED',
          },
        },
        {
          $group: {
            _id: '$revieweeId',
            average: { $avg: '$rating' },
            reviews: { $sum: 1 },
          },
        },
        { $match: { reviews: { $gte: 3 } } },
        { $lookup: {
          from: ProfessionalProfile.collection.name,
          localField: '_id',
          foreignField: 'userId',
          as: 'profile',
        } },
        { $unwind: '$profile' },
        { $unwind: '$profile.categories' },
        { $sort: { average: -1, reviews: -1 } },
        {
          $group: {
            _id: '$profile.categories',
            rows: {
              $push: {
                businessName: '$profile.businessName',
                average: '$average',
                reviews: '$reviews',
                professionalId: '$_id',
              },
            },
          },
        },
        { $project: { rows: { $slice: ['$rows', 10] } } },
      ]) as Promise<Array<{
        _id: string;
        rows: Array<{
          businessName: string;
          average: number;
          reviews: number;
          professionalId: mongoose.Types.ObjectId;
        }>;
      }>>,
      Booking.aggregate([
        { $match: { status: 'COMPLETED' } },
        { $group: { _id: '$customerId', services: { $sum: 1 } } },
        { $match: { services: { $gte: 2 } } },
        { $sort: { services: -1 } },
      ]) as Promise<Array<{ _id: mongoose.Types.ObjectId; services: number }>>,
      Review.aggregate([
        {
          $match: {
            direction: 'PROFESSIONAL_TO_CUSTOMER',
            moderationStatus: 'PUBLISHED',
          },
        },
        {
          $group: {
            _id: '$revieweeId',
            average: { $avg: '$rating' },
            reviews: { $sum: 1 },
          },
        },
      ]) as Promise<Array<{
        _id: mongoose.Types.ObjectId;
        average: number;
        reviews: number;
      }>>,
      Review.aggregate([
        { $match: { moderationStatus: 'PUBLISHED' } },
        {
          $group: {
            _id: { direction: '$direction', rating: '$rating' },
            count: { $sum: 1 },
          },
        },
      ]) as Promise<Array<{
        _id: { direction: string; rating: number };
        count: number;
      }>>,
      Review.aggregate([
        {
          $match: {
            moderationStatus: 'PUBLISHED',
            direction: 'CUSTOMER_TO_PROFESSIONAL',
          },
        },
        { $lookup: {
          from: ProfessionalProfile.collection.name,
          localField: 'revieweeId',
          foreignField: 'userId',
          as: 'profile',
        } },
        { $unwind: '$profile' },
        { $unwind: '$profile.categories' },
        {
          $group: {
            _id: { category: '$profile.categories', rating: '$rating' },
            count: { $sum: 1 },
          },
        },
      ]) as Promise<Array<{
        _id: { category: string; rating: number };
        count: number;
      }>>,
      User.aggregate([
        { $sort: { createdAt: -1 } },
        { $limit: PERSON_HISTORY_LIMIT },
        {
          $lookup: {
            from: ProfessionalProfile.collection.name,
            localField: '_id',
            foreignField: 'userId',
            as: 'profile',
          },
        },
        { $unwind: { path: '$profile', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            name: 1,
            role: 1,
            status: 1,
            businessName: '$profile.businessName',
            categories: '$profile.categories',
            registered: {
              $dateToString: {
                format: '%Y-%m-%d %H:%M:%S',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
      ]) as Promise<Array<{
        _id: mongoose.Types.ObjectId;
        name: string;
        role: string;
        status: string;
        businessName?: string;
        categories?: string[];
        registered: string;
      }>>,
      User.aggregate([
        { $match: { createdAt: { $gte: monthsAgoStart(11) } } },
        {
          $project: {
            role: 1,
            month: {
              $dateToString: {
                format: '%Y-%m',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
        {
          $group: {
            _id: { month: '$month', role: '$role' },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.month': 1 } },
      ]) as Promise<Array<{ _id: { month: string; role: string }; count: number }>>,
      User.aggregate([
        { $match: { createdAt: { $gte: daysAgoStart(29) } } },
        {
          $project: {
            role: 1,
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
        {
          $group: {
            _id: { date: '$date', role: '$role' },
            count: { $sum: 1 },
          },
        },
      ]) as Promise<Array<{ _id: { date: string; role: string }; count: number }>>,
      Booking.aggregate([
        {
          $lookup: {
            from: User.collection.name,
            localField: 'professionalId',
            foreignField: '_id',
            as: 'professionalDoc',
          },
        },
        { $unwind: { path: '$professionalDoc', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'customerId',
            foreignField: '_id',
            as: 'customerDoc',
          },
        },
        { $unwind: { path: '$customerDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            status: 1,
            professional: filledText(
              '$professionalDoc.name',
              filledText('$professionalName', 'Sin profesional'),
            ),
            customer: filledText(
              '$customerDoc.name',
              filledText('$customerName', 'Sin cliente'),
            ),
          },
        },
        {
          $group: {
            _id: {
              professional: '$professional',
              customer: '$customer',
              status: '$status',
            },
            count: { $sum: 1 },
          },
        },
      ]) as Promise<Array<{
        _id: { professional: string; customer: string; status: string };
        count: number;
      }>>,
      Booking.aggregate([
        { $match: { startAt: { $gte: daysAgoStart(29) } } },
        {
          $project: {
            status: 1,
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$startAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
        {
          $group: {
            _id: { date: '$date', status: '$status' },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.date': 1 } },
      ]) as Promise<Array<{ _id: { date: string; status: string }; count: number }>>,
      Booking.aggregate([
        { $sort: { startAt: -1 } },
        { $limit: PERSON_HISTORY_LIMIT },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'customerId',
            foreignField: '_id',
            as: 'customerDoc',
          },
        },
        { $unwind: { path: '$customerDoc', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'professionalId',
            foreignField: '_id',
            as: 'professionalDoc',
          },
        },
        { $unwind: { path: '$professionalDoc', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: Service.collection.name,
            localField: 'serviceId',
            foreignField: '_id',
            as: 'serviceDoc',
          },
        },
        { $unwind: { path: '$serviceDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            status: 1,
            service: filledText('$serviceName', {
              $ifNull: ['$serviceDoc.name', 'Servicio'],
            }),
            customer: filledText(
              '$customerDoc.name',
              filledText('$customerName', 'Sin cliente'),
            ),
            professional: filledText(
              '$professionalDoc.name',
              filledText('$professionalName', 'Sin profesional'),
            ),
            vehicle: vehicleText,
            scheduled: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$startAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
            created: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
      ]) as Promise<Array<{
        _id: mongoose.Types.ObjectId;
        status: string;
        service: string;
        customer: string;
        professional: string;
        vehicle: string;
        scheduled: string;
        created: string;
      }>>,
      Booking.aggregate([
        { $match: { status: 'COMPLETED' } },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'professionalId',
            foreignField: '_id',
            as: 'professionalDoc',
          },
        },
        { $unwind: { path: '$professionalDoc', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: Service.collection.name,
            localField: 'serviceId',
            foreignField: '_id',
            as: 'serviceDoc',
          },
        },
        { $unwind: { path: '$serviceDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            professional: filledText(
              '$professionalDoc.name',
              filledText('$professionalName', 'Sin profesional'),
            ),
            category: { $ifNull: ['$serviceDoc.categoryCode', 'Sin categoria'] },
          },
        },
        {
          $group: {
            _id: { professional: '$professional', category: '$category' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]) as Promise<Array<{
        _id: { professional: string; category: string };
        count: number;
      }>>,
      Booking.aggregate([
        {
          $match: {
            status: 'COMPLETED',
            completedAt: { $gte: monthsAgoStart(11) },
          },
        },
        {
          $lookup: {
            from: Service.collection.name,
            localField: 'serviceId',
            foreignField: '_id',
            as: 'serviceDoc',
          },
        },
        { $unwind: { path: '$serviceDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            category: { $ifNull: ['$serviceDoc.categoryCode', 'Sin categoria'] },
            month: {
              $dateToString: {
                format: '%Y-%m',
                date: { $ifNull: ['$completedAt', '$updatedAt'] },
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
        {
          $group: {
            _id: { month: '$month', category: '$category' },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.month': 1 } },
      ]) as Promise<Array<{ _id: { month: string; category: string }; count: number }>>,
      Vehicle.aggregate([
        { $sort: { createdAt: -1 } },
        { $limit: PERSON_HISTORY_LIMIT },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'ownerId',
            foreignField: '_id',
            as: 'ownerDoc',
          },
        },
        { $unwind: { path: '$ownerDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            make: 1,
            model: 1,
            plate: 1,
            currentMileage: 1,
            status: 1,
            type: 1,
            owner: { $ifNull: ['$ownerDoc.name', 'Sin propietario'] },
            registered: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
      ]) as Promise<Array<{
        _id: mongoose.Types.ObjectId;
        make: string;
        model: string;
        plate?: string | null;
        currentMileage?: number | null;
        status: string;
        type: string;
        owner: string;
        registered: string;
      }>>,
      MaintenanceRecord.aggregate([
        { $sort: { performedAt: -1 } },
        { $limit: PERSON_HISTORY_LIMIT },
        {
          $lookup: {
            from: Vehicle.collection.name,
            localField: 'vehicleId',
            foreignField: '_id',
            as: 'vehicleDoc',
          },
        },
        { $unwind: { path: '$vehicleDoc', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'vehicleDoc.ownerId',
            foreignField: '_id',
            as: 'ownerDoc',
          },
        },
        { $unwind: { path: '$ownerDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            description: 1,
            type: 1,
            createdByName: 1,
            professionalId: 1,
            status: 1,
            mileageAtService: 1,
            nextIntervalKm: 1,
            nextIntervalMonths: 1,
            products: 1,
            parts: 1,
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$performedAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
            vehicle: {
              $trim: {
                input: {
                  $concat: [
                    { $ifNull: ['$vehicleDoc.make', ''] },
                    ' ',
                    { $ifNull: ['$vehicleDoc.model', ''] },
                    ' ',
                    { $ifNull: ['$vehicleDoc.plate', ''] },
                  ],
                },
              },
            },
            owner: { $ifNull: ['$ownerDoc.name', 'Sin cliente'] },
          },
        },
      ]) as Promise<Array<{
        _id: mongoose.Types.ObjectId;
        description: string;
        type: string;
        createdByName?: string;
        professionalId?: mongoose.Types.ObjectId | null;
        status: string;
        mileageAtService?: number | null;
        nextIntervalKm?: number | null;
        nextIntervalMonths?: number | null;
        products?: unknown[];
        parts?: unknown[];
        date: string;
        vehicle: string;
        owner: string;
      }>>,
      MaintenanceRecord.aggregate([
        {
          $match: {
            status: 'confirmed',
            performedAt: { $gte: monthsAgoStart(11) },
          },
        },
        {
          $project: {
            professional: {
              $cond: [
                { $gt: [{ $strLenCP: { $ifNull: ['$createdByName', ''] } }, 0] },
                '$createdByName',
                {
                  $cond: [
                    { $ne: [{ $ifNull: ['$professionalId', null] }, null] },
                    'Profesional',
                    'Propietario',
                  ],
                },
              ],
            },
            month: {
              $dateToString: {
                format: '%Y-%m',
                date: '$performedAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
        {
          $group: {
            _id: { month: '$month', professional: '$professional' },
            count: { $sum: 1 },
          },
        },
        { $sort: { '_id.month': 1 } },
      ]) as Promise<Array<{ _id: { month: string; professional: string }; count: number }>>,
      BookingMessage.aggregate([
        { $match: { kind: 'quote' } },
        { $sort: { createdAt: -1 } },
        { $limit: PERSON_HISTORY_LIMIT },
        {
          $lookup: {
            from: Booking.collection.name,
            localField: 'bookingId',
            foreignField: '_id',
            as: 'bookingDoc',
          },
        },
        { $unwind: { path: '$bookingDoc', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'bookingDoc.customerId',
            foreignField: '_id',
            as: 'customerDoc',
          },
        },
        { $unwind: { path: '$customerDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            senderName: 1,
            senderRole: 1,
            description: '$quote.description',
            amount: '$quote.amount',
            currency: '$quote.currency',
            status: '$quote.status',
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
            customer: { $ifNull: ['$customerDoc.name', 'Sin cliente'] },
            professional: filledText('$senderName', {
              $ifNull: ['$bookingDoc.professionalName', 'Sin profesional'],
            }),
          },
        },
      ]) as Promise<Array<{
        _id: mongoose.Types.ObjectId;
        senderName?: string;
        senderRole: string;
        description: string;
        amount: number;
        currency: string;
        status: string;
        date: string;
        customer: string;
        professional: string;
      }>>,
      BookingMessage.aggregate([
        { $match: { kind: 'quote', createdAt: { $gte: daysAgoStart(29) } } },
        {
          $project: {
            status: { $ifNull: ['$quote.status', 'pending'] },
            amount: { $ifNull: ['$quote.amount', 0] },
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
          },
        },
        {
          $group: {
            _id: { date: '$date', status: '$status' },
            total: { $sum: '$amount' },
          },
        },
        { $sort: { '_id.date': 1 } },
      ]) as Promise<Array<{ _id: { date: string; status: string }; total: number }>>,
      BookingMessage.aggregate([
        { $match: { kind: 'quote' } },
        {
          $group: {
            _id: {
              status: { $ifNull: ['$quote.status', 'pending'] },
              currency: { $ifNull: ['$quote.currency', 'BOB'] },
            },
            total: { $sum: '$quote.amount' },
            count: { $sum: 1 },
          },
        },
      ]) as Promise<Array<{
        _id: { status: string; currency: string };
        total: number;
        count: number;
      }>>,
      Review.aggregate([
        { $match: { moderationStatus: 'PUBLISHED' } },
        { $sort: { createdAt: -1 } },
        { $limit: PERSON_HISTORY_LIMIT },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'reviewerId',
            foreignField: '_id',
            as: 'reviewerDoc',
          },
        },
        { $unwind: { path: '$reviewerDoc', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: User.collection.name,
            localField: 'revieweeId',
            foreignField: '_id',
            as: 'revieweeDoc',
          },
        },
        { $unwind: { path: '$revieweeDoc', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            direction: 1,
            rating: 1,
            date: {
              $dateToString: {
                format: '%Y-%m-%d',
                date: '$createdAt',
                timezone: env.DEFAULT_TIMEZONE,
              },
            },
            reviewer: { $ifNull: ['$reviewerDoc.name', 'Anonimo'] },
            reviewee: { $ifNull: ['$revieweeDoc.name', 'Anonimo'] },
          },
        },
      ]) as Promise<Array<{
        _id: mongoose.Types.ObjectId;
        direction: string;
        rating: number;
        date: string;
        reviewer: string;
        reviewee: string;
      }>>,
    ]);

    usersRegistered.set(registeredClients, { role: 'CLIENT' });
    usersRegistered.set(registeredProfessionals, { role: 'PROFESSIONAL' });
    userRegistrationTarget.set(20, { role: 'CLIENT' });
    userRegistrationTarget.set(10, { role: 'PROFESSIONAL' });

    const approvedProfessionals = verificationRows.find((row) => row._id === 'APPROVED')?.count ?? 0;
    professionalsVerifiedRatio.set(
      registeredProfessionals > 0 ? approvedProfessionals / registeredProfessionals : 0,
    );
    professionalsByVerification.reset();
    setCounterRowsWithZeros(
      professionalsByVerification,
      verificationRows,
      'status',
      VERIFICATION_STATUSES,
    );

    bookingsByStatus.reset();
    setCounterRowsWithZeros(
      bookingsByStatus,
      bookingStatusRows,
      'status',
      BOOKING_STATUSES,
    );
    bookingConfirmationRatio.set(totalBookings > 0 ? confirmedBookings / totalBookings : 0);
    bookingEventsTotal.set(totalBookings, { event: 'created' });
    bookingEventsTotal.set(confirmedBookings, { event: 'confirmed_or_attended' });
    bookingEventsTotal.set(bookingStatusRows.find((row) => row._id === 'COMPLETED')?.count ?? 0, { event: 'completed' });
    bookingEventsTotal.set(
      bookingStatusRows
        .filter((row) => row._id === 'CANCELLED_BY_CLIENT' || row._id === 'CANCELLED_BY_PROFESSIONAL')
        .reduce((sum, row) => sum + row.count, 0),
      { event: 'cancelled' },
    );

    bookingsMonthly.reset();
    const monthlyCounts = new Map(
      monthlyRows.map((row) => [`${row._id.month}|${row._id.status}`, row.count]),
    );
    const now = new Date();
    for (let offset = 11; offset >= 0; offset -= 1) {
      const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
      const month = `${monthDate.getUTCFullYear()}-${String(monthDate.getUTCMonth() + 1).padStart(2, '0')}`;
      for (const status of ['COMPLETED', 'CANCELLED'] as const) {
        bookingsMonthly.set(monthlyCounts.get(`${month}|${status}`) ?? 0, { month, status });
      }
    }
    for (const row of monthlyRows) {
      if (!row._id.month) continue;
      bookingsMonthly.set(row.count, {
        month: row._id.month,
        status: row._id.status,
      });
    }

    bookingsCreatedByWeek.reset();
    for (const row of weeklyBookingRows) {
      bookingsCreatedByWeek.set(row.count, { week: row.week });
    }

    reviewAverage.set(0, { recipient_role: 'PROFESSIONAL' });
    reviewAverage.set(0, { recipient_role: 'CLIENT' });
    reviewCount.set(0, { recipient_role: 'PROFESSIONAL' });
    reviewCount.set(0, { recipient_role: 'CLIENT' });
    for (const row of reviewRows) {
      const recipientRole =
        row._id === 'CUSTOMER_TO_PROFESSIONAL' ? 'PROFESSIONAL' : 'CLIENT';
      reviewAverage.set(row.average ?? 0, { recipient_role: recipientRole });
      reviewCount.set(row.count, { recipient_role: recipientRole });
    }

    const bidirectionalCount = bidirectionalRows[0]?.count ?? 0;
    bidirectionalReviewRatio.set(
      completedBookingCount > 0 ? bidirectionalCount / completedBookingCount : 0,
    );
    postServiceFeedbackAverage.set(feedbackRows[0]?.average ?? 0);

    moderationBlockedUsers.set(blockedUsers);
    moderationHiddenReviews.set(hiddenReviews);
    auditEventsTotal.reset();
    if (auditRows.length === 0) {
      auditEventsTotal.set(0, { action: 'sin_eventos' });
    } else {
      for (const row of auditRows) auditEventsTotal.set(row.count, { action: row._id });
    }

    bookingDemandByDistrict.reset();
    for (const row of districtRows) {
      bookingDemandByDistrict.set(row.count, { district_code: row._id });
    }

    serviceCategoryInfo.reset();
    for (const category of CATEGORY_CODES) {
      serviceCategoryInfo.set(1, { category });
    }

    servicesCompletedByCategory.reset();
    for (const row of categoryServiceRows) {
      servicesCompletedByCategory.set(row.count, {
        category: row._id.category,
        subservice: row._id.subservice || 'Sin subservicio',
      });
    }

    const completionsByProfessional = new Map(
      professionalCompletionRows.map((row) => [String(row._id), row.completions]),
    );
    professionalRanking.reset();
    for (const category of professionalRankingRows) {
      category.rows.forEach((row, index) => {
        professionalRanking.set(row.average, {
          category: category._id,
          business_name: row.businessName,
          position: index + 1,
          reviews: row.reviews,
          completed_services: completionsByProfessional.get(String(row.professionalId)) ?? 0,
        });
      });
    }

    const customerRatingById = new Map(
      customerReviewRows.map((row) => [String(row._id), row.average]),
    );
    clientRanking.reset();
    completedByCustomerRows
      .map((row) => ({
        id: String(row._id),
        services: row.services,
        average: customerRatingById.get(String(row._id)) ?? 0,
      }))
      .sort((a, b) => b.average - a.average || b.services - a.services)
      .slice(0, 10)
      .forEach((row, index) => {
        clientRanking.set(row.average, {
          customer_alias: pseudonymFor(index),
          position: index + 1,
          completed_services: row.services,
        });
      });

    reviewRatingDistribution.reset();
    const ratingCounts = new Map(
      ratingDistributionRows.map((row) => [
        `${row._id.direction}|${row._id.rating}`,
        row.count,
      ]),
    );
    for (const direction of REVIEW_DIRECTIONS) {
      for (const rating of RATINGS) {
        reviewRatingDistribution.set(ratingCounts.get(`${direction}|${rating}`) ?? 0, {
          direction,
          rating,
        });
      }
    }
    reviewRatingDistributionByCategory.reset();
    const categoryRatingCounts = new Map(
      categoryRatingDistributionRows.map((row) => [
        `${row._id.category}|${row._id.rating}`,
        row.count,
      ]),
    );
    for (const category of CATEGORY_CODES) {
      for (const rating of RATINGS) {
        reviewRatingDistributionByCategory.set(
          categoryRatingCounts.get(`${category}|${rating}`) ?? 0,
          { category, rating },
        );
      }
    }

    // ------------------------------------------------------------------
    // Historico por persona y por fecha
    // ------------------------------------------------------------------
    userDirectory.reset();
    for (const row of directoryRows) {
      const professionalDetail =
        row.role === 'PROFESSIONAL'
          ? [row.businessName, (row.categories ?? []).join('/')]
              .filter(
                (value): value is string =>
                  typeof value === 'string' && value.trim().length > 0,
              )
              .join(' · ')
          : '';
      const detail =
        row.role === 'PROFESSIONAL'
          ? professionalDetail || 'Profesional'
          : row.role === 'ADMIN'
            ? 'Administracion'
            : 'Cliente';
      userDirectory.set(1, {
        person_id: String(row._id),
        name: safeLabel(row.name, 'Sin nombre', 120),
        role: row.role,
        status: row.status,
        registered: row.registered || 'Sin fecha',
        detail: safeLabel(detail, 'Sin detalle', 160),
      });
    }

    userRegistrationsByMonth.reset();
    const registrationMonthCounts = new Map(
      registrationMonthlyRows.map((row) => [
        `${row._id.month}|${row._id.role}`,
        row.count,
      ]),
    );
    for (const month of recentMonths(12)) {
      for (const role of ['CLIENT', 'PROFESSIONAL'] as const) {
        userRegistrationsByMonth.set(
          registrationMonthCounts.get(`${month}|${role}`) ?? 0,
          { month, role },
        );
      }
    }

    userRegistrationsByDay.reset();
    for (const row of registrationDailyRows) {
      if (!row._id.date) continue;
      userRegistrationsByDay.set(row.count, {
        date: row._id.date,
        role: row._id.role,
      });
    }

    vehicleDirectory.reset();
    for (const row of vehicleDirectoryRows) {
      vehicleDirectory.set(asCount(row.currentMileage), {
        vehicle_id: String(row._id),
        owner: safeLabel(row.owner, 'Sin propietario', 120),
        vehicle: safeLabel(
          [row.make, row.model].filter(Boolean).join(' ') || 'Sin vehiculo',
          'Sin vehiculo',
          120,
        ),
        plate: safeLabel(row.plate ?? 'Sin placa', 'Sin placa', 40),
        type: row.type,
        status: row.status,
        registered: row.registered || 'Sin fecha',
      });
    }

    bookingsByProfessional.reset();
    bookingsByCustomer.reset();
    for (const row of bookingPersonRows) {
      bookingsByProfessional.set(row.count, {
        professional: safeLabel(row._id.professional, 'Sin profesional', 120),
        status: row._id.status,
      });
      bookingsByCustomer.set(row.count, {
        customer: safeLabel(row._id.customer, 'Sin cliente', 120),
        status: row._id.status,
      });
    }

    bookingsByDay.reset();
    for (const row of bookingDailyRows) {
      if (!row._id.date) continue;
      bookingsByDay.set(row.count, {
        date: row._id.date,
        status: row._id.status,
      });
    }

    bookingHistory.reset();
    for (const row of bookingHistoryRows) {
      bookingHistory.set(1, {
        booking_id: String(row._id),
        scheduled: row.scheduled || 'Sin fecha',
        created: row.created || 'Sin fecha',
        status: row.status,
        service: safeLabel(row.service, 'Servicio', 160),
        customer: safeLabel(row.customer, 'Sin cliente', 120),
        professional: safeLabel(row.professional, 'Sin profesional', 120),
        vehicle: safeLabel(row.vehicle, 'Sin vehiculo', 120),
      });
    }

    servicesByProfessional.reset();
    for (const row of servicePersonRows) {
      servicesByProfessional.set(row.count, {
        professional: safeLabel(row._id.professional, 'Sin profesional', 120),
        category: row._id.category || 'Sin categoria',
      });
    }

    servicesByMonth.reset();
    for (const row of serviceMonthlyRows) {
      if (!row._id.month) continue;
      servicesByMonth.set(row.count, {
        month: row._id.month,
        category: row._id.category || 'Sin categoria',
      });
    }

    maintenanceHistory.reset();
    for (const row of maintenanceHistoryRows) {
      const author =
        row.createdByName && row.createdByName.trim().length > 0
          ? row.createdByName
          : row.professionalId
            ? 'Profesional'
            : 'Propietario';
      maintenanceHistory.set(asCount(row.mileageAtService), {
        record_id: String(row._id),
        date: row.date || 'Sin fecha',
        author: safeLabel(author, 'Sin autor', 120),
        customer: safeLabel(row.owner, 'Sin cliente', 120),
        vehicle: safeLabel(row.vehicle, 'Sin vehiculo', 120),
        service: safeLabel(row.description, 'Mantenimiento', 200),
        type: row.type,
        products: safeLabel(
          joinMaterials(row.products, 'Sin productos'),
          'Sin productos',
          240,
        ),
        parts: safeLabel(
          joinMaterials(row.parts, 'Sin repuestos'),
          'Sin repuestos',
          240,
        ),
        next_km: asCount(row.nextIntervalKm),
        next_months: asCount(row.nextIntervalMonths),
        status: row.status,
      });
    }

    maintenanceByProfessional.reset();
    for (const row of maintenanceMonthlyRows) {
      if (!row._id.month) continue;
      maintenanceByProfessional.set(row.count, {
        month: row._id.month,
        professional: safeLabel(row._id.professional, 'Propietario', 120),
      });
    }

    quoteHistory.reset();
    for (const row of quoteHistoryRows) {
      quoteHistory.set(asCount(row.amount), {
        quote_id: String(row._id),
        date: row.date || 'Sin fecha',
        professional: safeLabel(row.professional, 'Sin profesional', 120),
        customer: safeLabel(row.customer, 'Sin cliente', 120),
        status: row.status || 'pending',
        currency: row.currency || 'BOB',
        service: safeLabel(row.description, 'Servicio adicional', 200),
      });
    }

    quoteAmountByDay.reset();
    for (const row of quoteDailyRows) {
      if (!row._id.date) continue;
      quoteAmountByDay.set(asCount(row.total), {
        date: row._id.date,
        status: row._id.status || 'pending',
      });
    }

    quoteAmountByStatus.reset();
    quoteCountByStatus.reset();
    for (const row of quoteTotalsRows) {
      const status = row._id.status || 'pending';
      const currency = row._id.currency || 'BOB';
      quoteAmountByStatus.set(asCount(row.total), { status, currency });
      quoteCountByStatus.set(asCount(row.count), { status, currency });
    }

    reviewHistory.reset();
    for (const row of reviewHistoryRows) {
      reviewHistory.set(asCount(row.rating), {
        review_id: String(row._id),
        date: row.date || 'Sin fecha',
        direction: row.direction,
        reviewer: safeLabel(row.reviewer, 'Anonimo', 120),
        reviewee: safeLabel(row.reviewee, 'Anonimo', 120),
      });
    }

    databaseConnected.set(1);
    metricsLastRefreshTimestamp.set(Date.now() / 1000);
  } catch (error) {
    databaseConnected.set(0);
    metricsRefreshErrors.inc({ source: 'business_collector' });
    logger.error('Error actualizando las metricas para Grafana', {
      message: (error as Error).message,
    });
    throw error;
  }
};

export const startMetricsCollector = (): (() => void) => {
  const refresh = () => {
    void refreshBusinessMetrics().catch(() => undefined);
  };
  refresh();
  const timer = setInterval(refresh, env.GRAFANA_METRICS_REFRESH_MS);
  timer.unref();
  return () => clearInterval(timer);
};
