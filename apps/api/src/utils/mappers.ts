/* eslint-disable @typescript-eslint/no-explicit-any */
import type {
  AIConversation,
  AIConversationSummary,
  AssistantMessage,
  AvailabilityException,
  Booking,
  BookingMessage,
  BookingVehicleSummary,
  ContentEntry,
  DocumentStatus,
  MaintenanceRecommendation,
  MaintenanceRecord,
  MaintenanceReminder,
  Notification,
  ProfessionalProfile,
  ProfessionalService,
  ProfessionalVerification,
  PublicUser,
  Report,
  Review,
  Vehicle,
  Vehicle3DModel,
  VehiclePhoto,
  VehicleSummary,
  VerificationDocument,
  WeeklyScheduleDay,
} from '@skillfinder/shared';
import { idOf, isoOrNull, pointToObject } from './serialize';

const valueOf = (value: any): any =>
  value && typeof value === 'object' && '_id' in value ? value._id : value;

export const mapUser = (user: any): PublicUser => ({
  id: idOf(user._id),
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  status: user.status,
  emailVerifiedAt: isoOrNull(user.emailVerifiedAt),
  phoneVerifiedAt: isoOrNull(user.phoneVerifiedAt),
  customerRatingSummary: {
    average: user.customerRatingSummary?.average ?? 0,
    count: user.customerRatingSummary?.count ?? 0,
  },
  createdAt: new Date(user.createdAt).toISOString(),
});

export const mapProfessional = (
  profile: any,
  extras: Partial<ProfessionalProfile> = {},
): ProfessionalProfile => ({
  id: idOf(profile._id),
  userId: idOf(valueOf(profile.userId)),
  displayName: profile.displayName,
  businessName: profile.businessName,
  description: profile.description ?? '',
  categories: profile.categories ?? [],
  specialties: profile.specialties ?? [],
  addressText: profile.addressText ?? '',
  location: pointToObject(profile.location) ?? {
    type: 'Point',
    coordinates: [0, 0],
  },
  photoUrl: profile.photoUrl ?? null,
  verificationStatus: profile.verificationStatus,
  isVisible: Boolean(profile.isVisible),
  ratingSummary: {
    average: profile.ratingSummary?.average ?? 0,
    count: profile.ratingSummary?.count ?? 0,
  },
  distanceMeters: extras.distanceMeters,
  nextAvailability: extras.nextAvailability ?? null,
  serviceAreaId: profile.serviceAreaId ? idOf(profile.serviceAreaId) : null,
  offersHomeService: Boolean(profile.offersHomeService),
  phone: extras.phone,
  email: extras.email,
  services: extras.services,
  weeklySchedule: extras.weeklySchedule,
  createdAt: new Date(profile.createdAt).toISOString(),
});

export const mapService = (
  service: any,
  category?: any,
  specialty?: any,
): ProfessionalService => ({
  id: idOf(service._id),
  professionalId: idOf(valueOf(service.professionalId)),
  categoryId: idOf(valueOf(service.categoryId)),
  categoryCode: service.categoryCode ?? category?.code,
  specialtyId: service.specialtyId ? idOf(valueOf(service.specialtyId)) : null,
  specialtyName: service.specialtyName ?? specialty?.name ?? null,
  name: service.name,
  description: service.description ?? '',
  estimatedDurationMinutes: service.estimatedDurationMinutes,
  estimatedPrice: service.estimatedPrice ?? null,
  active: Boolean(service.active),
});

export const mapSchedule = (schedule: any): WeeklyScheduleDay => ({
  dayOfWeek: schedule.dayOfWeek,
  intervals: (schedule.intervals ?? []).map((item: any) => ({
    start: item.start,
    end: item.end,
  })),
  breaks: (schedule.breaks ?? []).map((item: any) => ({
    start: item.start,
    end: item.end,
  })),
  active: Boolean(schedule.active),
  timezone: schedule.timezone,
});

export const mapException = (exception: any): AvailabilityException => ({
  id: idOf(exception._id),
  professionalId: idOf(valueOf(exception.professionalId)),
  startAt: new Date(exception.startAt).toISOString(),
  endAt: new Date(exception.endAt).toISOString(),
  type: exception.type,
  reason: exception.reason ?? '',
});

export const mapBooking = (
  booking: any,
  extras: Partial<Booking> = {},
): Booking => ({
  id: idOf(booking._id),
  customerId: idOf(valueOf(booking.customerId)),
  professionalId: idOf(valueOf(booking.professionalId)),
  serviceId: idOf(valueOf(booking.serviceId)),
  startAt: new Date(booking.startAt).toISOString(),
  endAt: new Date(booking.endAt).toISOString(),
  timezone: booking.timezone,
  status: booking.status,
  notes: booking.notes ?? '',
  serviceLocationType: booking.serviceLocationType,
  serviceLocation: pointToObject(booking.serviceLocation),
  serviceName: booking.serviceName ?? extras.serviceName,
  professionalName: booking.professionalName ?? extras.professionalName,
  customerName: booking.customerName ?? extras.customerName,
  holdExpiresAt: isoOrNull(booking.holdExpiresAt),
  acceptedAt: isoOrNull(booking.acceptedAt),
  rejectedAt: isoOrNull(booking.rejectedAt),
  cancelledAt: isoOrNull(booking.cancelledAt),
  completedAt: isoOrNull(booking.completedAt),
  createdAt: new Date(booking.createdAt).toISOString(),
  canReview: extras.canReview,
  myReview: extras.myReview ?? null,
  customerRatingSummary: extras.customerRatingSummary,
  professionalRatingSummary: extras.professionalRatingSummary,
  vehicleId: booking.vehicleId ? idOf(valueOf(booking.vehicleId)) : null,
  vehicle: extras.vehicle ?? null,
  vehicleSharing: booking.vehicleSharing
    ? {
        sharePhotos: Boolean(booking.vehicleSharing.sharePhotos),
        shareMileage: Boolean(booking.vehicleSharing.shareMileage),
        sharePlate: Boolean(booking.vehicleSharing.sharePlate),
        shareMaintenance: Boolean(booking.vehicleSharing.shareMaintenance),
        shareModel3d: Boolean(booking.vehicleSharing.shareModel3d),
        reason: booking.vehicleSharing.reason ?? null,
      }
    : null,
  pendingMaintenanceProposal: extras.pendingMaintenanceProposal ?? null,
});

export const mapReview = (review: any, reviewerName?: string): Review => ({
  id: idOf(review._id),
  bookingId: idOf(valueOf(review.bookingId)),
  reviewerId: idOf(valueOf(review.reviewerId)),
  revieweeId: idOf(valueOf(review.revieweeId)),
  reviewerName: reviewerName ?? review.reviewerName,
  reviewerRole: review.reviewerRole,
  direction: review.direction,
  rating: review.rating,
  comment: review.comment ?? '',
  moderationStatus: review.moderationStatus,
  createdAt: new Date(review.createdAt).toISOString(),
});

export const mapBookingMessage = (message: any): BookingMessage => ({
  id: idOf(message._id),
  bookingId: idOf(valueOf(message.bookingId)),
  senderId: idOf(valueOf(message.senderId)),
  senderName: message.senderName ?? '',
  senderRole: message.senderRole,
  kind: message.kind === 'quote' ? 'quote' : 'text',
  message: message.message ?? '',
  quote: message.quote
    ? {
        description: message.quote.description,
        amount: message.quote.amount,
        currency: message.quote.currency ?? 'BOB',
        status: message.quote.status ?? 'pending',
        respondedAt: isoOrNull(message.quote.respondedAt),
        respondedByName: message.quote.respondedByName ?? null,
        responseNote: message.quote.responseNote ?? null,
      }
    : null,
  createdAt: new Date(message.createdAt).toISOString(),
});

export const mapContentEntry = (entry: any): ContentEntry => ({
  id: idOf(entry._id),
  key: entry.key,
  kind: entry.kind,
  title: entry.title,
  body: entry.body ?? '',
  items: (entry.items ?? []).map((item: any) => ({
    question: item.question,
    answer: item.answer,
  })),
  published: Boolean(entry.published),
  sortOrder: entry.sortOrder ?? 0,
  updatedAt: new Date(entry.updatedAt ?? entry.createdAt).toISOString(),
});

export const mapNotification = (notification: any): Notification => ({
  id: idOf(notification._id),
  type: notification.type,
  title: notification.title,
  message: notification.message,
  entityType: notification.entityType ?? undefined,
  entityId: notification.entityId ?? undefined,
  readAt: isoOrNull(notification.readAt),
  createdAt: new Date(notification.createdAt).toISOString(),
});

export const mapDocument = (document: any): VerificationDocument => ({
  id: idOf(document._id),
  professionalId: idOf(valueOf(document.professionalId)),
  documentType: document.documentType,
  status: document.status as DocumentStatus,
  rejectionReason: document.rejectionReason ?? null,
  reviewedAt: isoOrNull(document.reviewedAt),
  createdAt: new Date(document.createdAt).toISOString(),
});

export const mapReport = (report: any): Report => ({
  id: idOf(report._id),
  reporterId: idOf(valueOf(report.reporterId)),
  targetType: report.targetType,
  targetId: report.targetId,
  reason: report.reason,
  description: report.description ?? '',
  status: report.status,
  resolution: report.resolution ?? undefined,
  createdAt: new Date(report.createdAt).toISOString(),
  resolvedAt: isoOrNull(report.resolvedAt),
});

/* ------------------------------------------------------------------------- */
/* Garaje digital, mantenimiento, IA y verificacion de negocio                */
/* ------------------------------------------------------------------------- */

export const mapVehiclePhoto = (media: any, url: string): VehiclePhoto => ({
  id: idOf(media._id),
  view: media.view,
  url,
  mimeType: media.mimeType ?? '',
  size: media.size ?? 0,
  isPrimary: Boolean(media.isPrimary),
  createdAt: new Date(media.createdAt).toISOString(),
});

export const mapVehicle3DModel = (
  model: any,
  extras: { modelUrl?: string | null; previewUrl?: string | null } = {},
): Vehicle3DModel => ({
  id: idOf(model._id),
  vehicleId: idOf(valueOf(model.vehicleId)),
  provider: model.provider ?? 'not_configured',
  providerJobId: model.providerJobId ?? null,
  modelUrl: extras.modelUrl ?? model.externalModelUrl ?? null,
  previewUrl: extras.previewUrl ?? model.externalPreviewUrl ?? null,
  format: model.format ?? 'glb',
  status: model.status ?? 'pending',
  providerConfigured: Boolean(model.providerConfigured),
  message: model.message ?? null,
  consentAcceptedAt: isoOrNull(model.consentAcceptedAt),
  attemptCount: model.attemptCount ?? 0,
  lastAttemptAt: isoOrNull(model.lastAttemptAt),
  ownerConfirmedAt: isoOrNull(model.ownerConfirmedAt),
  ownerRejectedAt: isoOrNull(model.ownerRejectedAt),
  ownerNote: model.ownerNote ?? null,
  retentionUntil: isoOrNull(model.retentionUntil),
  createdAt: new Date(model.createdAt).toISOString(),
  updatedAt: new Date(model.updatedAt ?? model.createdAt).toISOString(),
});

export const mapVehicleSummary = (
  vehicle: any,
  extras: Partial<VehicleSummary> = {},
): VehicleSummary => ({
  id: idOf(vehicle._id),
  ownerId: idOf(valueOf(vehicle.ownerId)),
  type: vehicle.type,
  make: vehicle.make,
  model: vehicle.model,
  year: vehicle.year ?? null,
  variant: vehicle.variant ?? null,
  color: vehicle.color ?? null,
  plate: vehicle.plate ?? null,
  currentMileage: vehicle.currentMileage ?? null,
  mileageUnit: vehicle.mileageUnit ?? 'km',
  fuelType: vehicle.fuelType ?? null,
  engine: vehicle.engine ?? null,
  displacementCc: vehicle.displacementCc ?? null,
  vin: vehicle.vin ?? null,
  status: vehicle.status ?? 'active',
  primaryPhotoUrl: extras.primaryPhotoUrl ?? null,
  photoCount: extras.photoCount ?? 0,
  requiredViewsComplete: extras.requiredViewsComplete ?? false,
  model3d: extras.model3d ?? null,
  nextReminder: extras.nextReminder ?? null,
  createdAt: new Date(vehicle.createdAt).toISOString(),
  updatedAt: new Date(vehicle.updatedAt ?? vehicle.createdAt).toISOString(),
});

export const mapVehicle = (
  vehicle: any,
  extras: Partial<Vehicle> = {},
): Vehicle => ({
  ...mapVehicleSummary(vehicle, extras),
  photos: extras.photos ?? [],
  plateConfirmedAt: isoOrNull(vehicle.plateConfirmedAt),
  plateVisibleInPublic: Boolean(vehicle.plateVisibleInPublic),
  identificationSuggestion: vehicle.identificationSuggestion ?? null,
});

export const mapMaintenanceRecommendation = (
  recommendation: any,
  remainingKm?: number | null,
): MaintenanceRecommendation => ({
  id: idOf(recommendation._id),
  vehicleId: idOf(valueOf(recommendation.vehicleId)),
  maintenanceRecordId: recommendation.maintenanceRecordId
    ? idOf(valueOf(recommendation.maintenanceRecordId))
    : null,
  recommendationType: recommendation.recommendationType ?? 'mileage',
  targetDate: isoOrNull(recommendation.targetDate),
  targetMileage: recommendation.targetMileage ?? null,
  sourceReferences: (recommendation.sourceReferences ?? []).map((source: any) => ({
    name: source.name,
    organization: source.organization ?? null,
    title: source.title,
    url: source.url ?? null,
    date: source.date ?? null,
    dataUsed: source.dataUsed ?? null,
    appliesToVehicle: Boolean(source.appliesToVehicle),
  })),
  conditions: recommendation.conditions ?? '',
  confidence: recommendation.confidence ?? 'unknown',
  status: recommendation.status ?? 'upcoming',
  remainingKm: remainingKm ?? null,
  createdAt: new Date(recommendation.createdAt).toISOString(),
});

export const mapMaintenanceRecord = (
  record: any,
  extras: { recommendation?: MaintenanceRecommendation | null } = {},
): MaintenanceRecord => ({
  id: idOf(record._id),
  vehicleId: idOf(valueOf(record.vehicleId)),
  createdBy: idOf(valueOf(record.createdBy)),
  createdByName: record.createdByName ?? '',
  confirmedByOwnerAt: isoOrNull(record.confirmedByOwnerAt),
  bookingId: record.bookingId ? idOf(valueOf(record.bookingId)) : null,
  professionalId: record.professionalId
    ? idOf(valueOf(record.professionalId))
    : null,
  type: record.type,
  description: record.description,
  performedAt: new Date(record.performedAt).toISOString(),
  mileageAtService: record.mileageAtService ?? null,
  products: (record.products ?? []).map((product: any) => ({
    name: product.name,
    brand: product.brand ?? null,
    model: product.model ?? null,
    specification: product.specification ?? null,
    quantity: product.quantity ?? null,
  })),
  parts: (record.parts ?? []).map((part: any) => ({
    name: part.name,
    brand: part.brand ?? null,
    reference: part.reference ?? null,
    quantity: part.quantity ?? null,
  })),
  nextIntervalKm: record.nextIntervalKm ?? null,
  nextIntervalMonths: record.nextIntervalMonths ?? null,
  status: record.status ?? 'confirmed',
  recommendation: extras.recommendation ?? null,
  createdAt: new Date(record.createdAt).toISOString(),
  updatedAt: new Date(record.updatedAt ?? record.createdAt).toISOString(),
});

export const mapMaintenanceReminder = (
  record: any,
  recommendation: any,
  status: MaintenanceReminder['status'],
  remainingKm: number | null,
  remainingDays: number | null,
): MaintenanceReminder => ({
  recommendationId: idOf(recommendation._id),
  maintenanceRecordId: record ? idOf(record._id) : null,
  label: record?.description ?? recommendation.conditions ?? 'Mantenimiento',
  type: record?.type ?? null,
  recommendationType: recommendation.recommendationType ?? 'mileage',
  targetDate: isoOrNull(recommendation.targetDate),
  targetMileage: recommendation.targetMileage ?? null,
  remainingKm,
  remainingDays,
  status,
  source: (recommendation.sourceReferences ?? []).map((source: any) => ({
    name: source.name,
    organization: source.organization ?? null,
    title: source.title,
    url: source.url ?? null,
    date: source.date ?? null,
    dataUsed: source.dataUsed ?? null,
    appliesToVehicle: Boolean(source.appliesToVehicle),
  })),
});

export const mapAssistantMessage = (message: any): AssistantMessage => ({
  id: idOf(message._id),
  conversationId: idOf(valueOf(message.conversationId)),
  role: message.role,
  content: message.content,
  draft: message.draft ?? null,
  draftStatus: message.draftStatus ?? null,
  draftRecordId: message.draftRecordId
    ? idOf(valueOf(message.draftRecordId))
    : null,
  sources: (message.sources ?? []).map((source: any) => ({
    name: source.name,
    organization: source.organization ?? null,
    title: source.title,
    url: source.url ?? null,
    date: source.date ?? null,
    dataUsed: source.dataUsed ?? null,
    appliesToVehicle: Boolean(source.appliesToVehicle),
  })),
  safety: message.safety ?? null,
  createdAt: new Date(message.createdAt).toISOString(),
});

export const mapAIConversationSummary = (
  conversation: any,
): AIConversationSummary => ({
  id: idOf(conversation._id),
  vehicleId: idOf(valueOf(conversation.vehicleId)),
  title: conversation.title ?? 'Conversacion',
  lastMessage: conversation.lastMessage ?? null,
  messageCount: conversation.messageCount ?? 0,
  updatedAt: new Date(conversation.updatedAt ?? conversation.createdAt).toISOString(),
});

export const mapAIConversation = (
  conversation: any,
  messages: AssistantMessage[],
): AIConversation => ({
  id: idOf(conversation._id),
  vehicleId: idOf(valueOf(conversation.vehicleId)),
  title: conversation.title ?? 'Conversacion',
  messages,
  createdAt: new Date(conversation.createdAt).toISOString(),
  updatedAt: new Date(conversation.updatedAt ?? conversation.createdAt).toISOString(),
});

export const mapBookingVehicle = (
  booking: any,
  extras: {
    photoUrl?: string | null;
    modelUrl?: string | null;
    sharedMaintenance?: MaintenanceRecord[];
  } = {},
): BookingVehicleSummary | null => {
  const snapshot = booking.vehicleSnapshot;
  if (!snapshot) return null;
  const sharing = booking.vehicleSharing ?? {};
  return {
    id: booking.vehicleId ? idOf(valueOf(booking.vehicleId)) : '',
    type: snapshot.type,
    make: snapshot.make,
    model: snapshot.model,
    year: snapshot.year ?? null,
    color: snapshot.color ?? null,
    mileage: sharing.shareMileage ? snapshot.mileage ?? null : null,
    plate: sharing.sharePlate ? snapshot.plate ?? null : null,
    photoUrl: sharing.sharePhotos ? extras.photoUrl ?? null : null,
    modelUrl: sharing.shareModel3d ? extras.modelUrl ?? null : null,
    modelStatus: sharing.shareModel3d ? snapshot.modelStatus ?? null : null,
    reason: sharing.reason ?? null,
    sharedMaintenance: sharing.shareMaintenance
      ? extras.sharedMaintenance ?? []
      : [],
  };
};

export const mapProfessionalVerification = (
  verification: any,
  extras: {
    businessPhotoUrls?: string[];
    proofDocumentUrl?: string | null;
  } = {},
): ProfessionalVerification => ({
  id: idOf(verification._id),
  professionalId: idOf(valueOf(verification.professionalId)),
  businessPhotoUrls: extras.businessPhotoUrls ?? [],
  proofDocumentUrl: extras.proofDocumentUrl ?? null,
  proofDocumentName: verification.proofDocumentName ?? null,
  status: verification.status ?? 'not_submitted',
  rejectionReason: verification.rejectionReason ?? null,
  reviewedAt: isoOrNull(verification.reviewedAt),
  submittedAt: isoOrNull(verification.submittedAt),
  createdAt: new Date(verification.createdAt).toISOString(),
  updatedAt: new Date(verification.updatedAt ?? verification.createdAt).toISOString(),
});
