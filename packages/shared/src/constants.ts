export const ROLES = {
  CLIENT: 'CLIENT',
  PROFESSIONAL: 'PROFESSIONAL',
  ADMIN: 'ADMIN',
} as const;
export type Role = (typeof ROLES)[keyof typeof ROLES];

export const USER_STATUSES = {
  ACTIVE: 'ACTIVE',
  PENDING_VERIFICATION: 'PENDING_VERIFICATION',
  SUSPENDED: 'SUSPENDED',
  BLOCKED: 'BLOCKED',
} as const;
export type UserStatus = (typeof USER_STATUSES)[keyof typeof USER_STATUSES];

export const VERIFICATION_STATUSES = {
  INCOMPLETE: 'INCOMPLETE',
  PENDING_VERIFICATION: 'PENDING_VERIFICATION',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  REQUIRES_CORRECTION: 'REQUIRES_CORRECTION',
  SUSPENDED: 'SUSPENDED',
} as const;
export type VerificationStatus =
  (typeof VERIFICATION_STATUSES)[keyof typeof VERIFICATION_STATUSES];

export const DOCUMENT_STATUSES = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  REQUIRES_CORRECTION: 'REQUIRES_CORRECTION',
} as const;
export type DocumentStatus =
  (typeof DOCUMENT_STATUSES)[keyof typeof DOCUMENT_STATUSES];

export const BOOKING_STATUSES = {
  PENDING_PROFESSIONAL: 'PENDING_PROFESSIONAL',
  CONFIRMED: 'CONFIRMED',
  REJECTED: 'REJECTED',
  CANCELLED_BY_CLIENT: 'CANCELLED_BY_CLIENT',
  CANCELLED_BY_PROFESSIONAL: 'CANCELLED_BY_PROFESSIONAL',
  EXPIRED: 'EXPIRED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  NO_SHOW: 'NO_SHOW',
} as const;
export type BookingStatus =
  (typeof BOOKING_STATUSES)[keyof typeof BOOKING_STATUSES];

export const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
  BOOKING_STATUSES.PENDING_PROFESSIONAL,
  BOOKING_STATUSES.CONFIRMED,
  BOOKING_STATUSES.IN_PROGRESS,
];

export const CLOSED_BOOKING_STATUSES: BookingStatus[] = [
  BOOKING_STATUSES.REJECTED,
  BOOKING_STATUSES.CANCELLED_BY_CLIENT,
  BOOKING_STATUSES.CANCELLED_BY_PROFESSIONAL,
  BOOKING_STATUSES.EXPIRED,
  BOOKING_STATUSES.NO_SHOW,
];

export const BOOKING_MESSAGE_KINDS = {
  TEXT: 'text',
  QUOTE: 'quote',
} as const;
export type BookingMessageKind =
  (typeof BOOKING_MESSAGE_KINDS)[keyof typeof BOOKING_MESSAGE_KINDS];

export const BOOKING_QUOTE_STATUSES = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
} as const;
export type BookingQuoteStatus =
  (typeof BOOKING_QUOTE_STATUSES)[keyof typeof BOOKING_QUOTE_STATUSES];

export const BOOKING_QUOTE_STATUS_LABELS: Record<BookingQuoteStatus, string> = {
  pending: 'Pendiente de respuesta',
  accepted: 'Aceptada',
  rejected: 'Rechazada',
};

export const BOOKING_CURRENCY = 'BOB';

export const EXCEPTION_TYPES = {
  BLOCKED: 'BLOCKED',
  SPECIAL_HOURS: 'SPECIAL_HOURS',
  VACATION: 'VACATION',
  BREAK: 'BREAK',
} as const;
export type ExceptionType =
  (typeof EXCEPTION_TYPES)[keyof typeof EXCEPTION_TYPES];

export const REVIEW_DIRECTIONS = {
  CUSTOMER_TO_PROFESSIONAL: 'CUSTOMER_TO_PROFESSIONAL',
  PROFESSIONAL_TO_CUSTOMER: 'PROFESSIONAL_TO_CUSTOMER',
} as const;
export type ReviewDirection =
  (typeof REVIEW_DIRECTIONS)[keyof typeof REVIEW_DIRECTIONS];

export const MODERATION_STATUSES = {
  PUBLISHED: 'PUBLISHED',
  HIDDEN: 'HIDDEN',
  PENDING: 'PENDING',
} as const;
export type ModerationStatus =
  (typeof MODERATION_STATUSES)[keyof typeof MODERATION_STATUSES];

export const LOCATION_TYPES = {
  AT_BUSINESS: 'AT_BUSINESS',
  AT_CUSTOMER: 'AT_CUSTOMER',
} as const;
export type ServiceLocationType =
  (typeof LOCATION_TYPES)[keyof typeof LOCATION_TYPES];

export const VERIFICATION_CHANNELS = {
  EMAIL: 'EMAIL',
  PHONE: 'PHONE',
} as const;
export type VerificationChannel =
  (typeof VERIFICATION_CHANNELS)[keyof typeof VERIFICATION_CHANNELS];

export const CONTENT_KINDS = {
  FAQ: 'FAQ',
  POLICY: 'POLICY',
  INFO: 'INFO',
} as const;
export type ContentKind = (typeof CONTENT_KINDS)[keyof typeof CONTENT_KINDS];

export const CONTENT_KEYS = {
  FAQ: 'faq',
  CANCELLATION_POLICY: 'cancellation-policy',
} as const;

export const LEADERBOARD_MIN_REVIEWS = 2;
export const LEADERBOARD_WINDOW_DAYS = 7;

export const DAY_NAMES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miercoles',
  'Jueves',
  'Viernes',
  'Sabado',
] as const;

export const SLOT_MINUTES = 15;
export const DEFAULT_TIMEZONE = 'America/La_Paz';

export const PILOT_AREA = {
  code: 'CBBA-D2',
  name: 'Distrito 2 - Cercado',
  municipality: 'Cercado',
  department: 'Cochabamba',
  country: 'Bolivia',
} as const;

/**
 * Catalogo restringido a las cuatro categorias automotrices del MVP.
 * Las subespecialidades son una propuesta inicial; el administrador puede
 * administrarlas desde el panel.
 */
export const CATEGORY_CATALOG = [
  {
    code: 'MEC',
    name: 'Mecanico automotriz',
    description:
      'Diagnostico, mantenimiento y reparacion mecanica de vehiculos.',
    specialties: [
      'Mantenimiento preventivo',
      'Diagnostico de motor',
      'Frenos',
      'Suspension',
      'Embrague',
      'Transmision',
      'Refrigeracion',
      'Escaneo y diagnostico',
    ],
  },
  {
    code: 'CHA',
    name: 'Chapero / Chaperia',
    description: 'Reparacion de carroceria, abolladuras y trabajos de chaperia.',
    specialties: [
      'Desabollado',
      'Enderezado',
      'Reparacion de carroceria',
      'Soldadura de carroceria',
      'Preparacion de superficies',
    ],
  },
  {
    code: 'GOM',
    name: 'Gomero / Gomeria',
    description: 'Reparacion, mantenimiento y cambio de neumaticos.',
    specialties: [
      'Parchado',
      'Vulcanizado',
      'Cambio de neumaticos',
      'Balanceo',
      'Rotacion',
      'Reparacion de llantas',
    ],
  },
  {
    code: 'ELA',
    name: 'Electricista automotriz',
    description:
      'Diagnostico y reparacion de sistemas electricos y electronicos del vehiculo.',
    specialties: [
      'Bateria',
      'Alternador',
      'Motor de arranque',
      'Iluminacion',
      'Cableado',
      'Sensores',
      'Diagnostico electronico',
      'Sistemas de control',
    ],
  },
] as const;

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING_PROFESSIONAL: 'Solicitud pendiente',
  CONFIRMED: 'Confirmada',
  REJECTED: 'Rechazada',
  CANCELLED_BY_CLIENT: 'Cancelada por el cliente',
  CANCELLED_BY_PROFESSIONAL: 'Cancelada por el profesional',
  EXPIRED: 'Expirada',
  IN_PROGRESS: 'Servicio en curso',
  COMPLETED: 'Servicio finalizado',
  NO_SHOW: 'Inasistencia',
};

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  INCOMPLETE: 'Perfil incompleto',
  PENDING_VERIFICATION: 'Pendiente de verificacion',
  APPROVED: 'Aprobado y visible',
  REJECTED: 'Rechazado',
  REQUIRES_CORRECTION: 'Requiere correccion',
  SUSPENDED: 'Suspendido',
};

export const DAY_STATUSES = {
  AVAILABLE: 'AVAILABLE',
  PARTIAL: 'PARTIAL',
  FULL: 'FULL',
  BLOCKED: 'BLOCKED',
  PENDING: 'PENDING',
  BOOKED: 'BOOKED',
  CLOSED: 'CLOSED',
} as const;
export type DayStatus = (typeof DAY_STATUSES)[keyof typeof DAY_STATUSES];

/* ------------------------------------------------------------------------- */
/* Garaje digital, mantenimiento, IA y verificacion de negocio                */
/* ------------------------------------------------------------------------- */

export const VEHICLE_TYPES = {
  CAR: 'car',
  MOTORCYCLE: 'motorcycle',
} as const;
export type VehicleType = (typeof VEHICLE_TYPES)[keyof typeof VEHICLE_TYPES];

export const VEHICLE_STATUSES = {
  ACTIVE: 'active',
  ARCHIVED: 'archived',
  SOLD: 'sold',
} as const;
export type VehicleStatus =
  (typeof VEHICLE_STATUSES)[keyof typeof VEHICLE_STATUSES];

export const VEHICLE_PHOTO_VIEWS = {
  FRONT: 'front',
  RIGHT: 'right',
  REAR: 'rear',
  LEFT: 'left',
  FRONT_LEFT: 'front_left',
  FRONT_RIGHT: 'front_right',
  REAR_LEFT: 'rear_left',
  REAR_RIGHT: 'rear_right',
  ROOF: 'roof',
  INTERIOR: 'interior',
  DETAIL: 'detail',
  PLATE: 'plate',
} as const;
export type VehiclePhotoView =
  (typeof VEHICLE_PHOTO_VIEWS)[keyof typeof VEHICLE_PHOTO_VIEWS];

/** Vistas minimas solicitadas por el protocolo de reconstruccion 3D. */
export const REQUIRED_VEHICLE_PHOTO_VIEWS: VehiclePhotoView[] = [
  VEHICLE_PHOTO_VIEWS.FRONT,
  VEHICLE_PHOTO_VIEWS.RIGHT,
  VEHICLE_PHOTO_VIEWS.REAR,
  VEHICLE_PHOTO_VIEWS.LEFT,
];

export const VEHICLE_PHOTO_VIEW_LABELS: Record<VehiclePhotoView, string> = {
  front: 'Frente',
  right: 'Lado derecho',
  rear: 'Parte trasera',
  left: 'Lado izquierdo',
  front_left: 'Frente izquierda (3/4)',
  front_right: 'Frente derecha (3/4)',
  rear_left: 'Atras izquierda (3/4)',
  rear_right: 'Atras derecha (3/4)',
  roof: 'Techo',
  interior: 'Interior',
  detail: 'Detalle',
  plate: 'Placa',
};

export const VEHICLE_3D_STATUSES = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  READY: 'ready',
  FAILED: 'failed',
} as const;
export type Vehicle3DStatus =
  (typeof VEHICLE_3D_STATUSES)[keyof typeof VEHICLE_3D_STATUSES];

export const VEHICLE_3D_STATUS_LABELS: Record<Vehicle3DStatus, string> = {
  pending: 'Pendiente',
  processing: 'Procesando',
  ready: 'Modelo listo',
  failed: 'No disponible',
};

export const VEHICLE_3D_OWNER_DECISIONS = {
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
} as const;
export type Vehicle3DOwnerDecision =
  (typeof VEHICLE_3D_OWNER_DECISIONS)[keyof typeof VEHICLE_3D_OWNER_DECISIONS];

export const VEHICLE_3D_OWNER_DECISION_LABELS: Record<
  Vehicle3DOwnerDecision,
  string
> = {
  confirmed: 'Modelo confirmado por el propietario',
  rejected: 'Modelo rechazado por el propietario',
};

export const MAINTENANCE_TYPES = {
  OIL_CHANGE: 'oil_change',
  OIL_FILTER: 'oil_filter',
  AIR_FILTER: 'air_filter',
  FUEL_FILTER: 'fuel_filter',
  BRAKES: 'brakes',
  TIRES: 'tires',
  BATTERY: 'battery',
  ELECTRICAL: 'electrical',
  SPARK_PLUGS: 'spark_plugs',
  COOLANT: 'coolant',
  BRAKE_FLUID: 'brake_fluid',
  ENGINE: 'engine',
  TRANSMISSION: 'transmission',
  SUSPENSION: 'suspension',
  BODYWORK: 'bodywork',
  DIAGNOSIS: 'diagnosis',
  GENERAL: 'general',
  OTHER: 'other',
} as const;
export type MaintenanceType =
  (typeof MAINTENANCE_TYPES)[keyof typeof MAINTENANCE_TYPES];

export const MAINTENANCE_TYPE_LABELS: Record<MaintenanceType, string> = {
  oil_change: 'Cambio de aceite',
  oil_filter: 'Filtro de aceite',
  air_filter: 'Filtro de aire',
  fuel_filter: 'Filtro de combustible',
  brakes: 'Frenos',
  tires: 'Neumaticos',
  battery: 'Bateria',
  electrical: 'Sistema electrico',
  spark_plugs: 'Bujias',
  coolant: 'Refrigerante',
  brake_fluid: 'Liquido de frenos',
  engine: 'Motor',
  transmission: 'Transmision',
  suspension: 'Suspension',
  bodywork: 'Chaperia / carroceria',
  diagnosis: 'Diagnostico',
  general: 'Mantenimiento general',
  other: 'Otro trabajo',
};

export const MAINTENANCE_STATUSES = {
  DRAFT: 'draft',
  PENDING_OWNER_CONFIRMATION: 'pending_owner_confirmation',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
} as const;
export type MaintenanceStatus =
  (typeof MAINTENANCE_STATUSES)[keyof typeof MAINTENANCE_STATUSES];

export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatus, string> = {
  draft: 'Borrador',
  pending_owner_confirmation: 'Pendiente de confirmacion',
  confirmed: 'Confirmado',
  rejected: 'Rechazado',
  cancelled: 'Anulado',
};

export const MAINTENANCE_RECOMMENDATION_STATUSES = {
  UPCOMING: 'upcoming',
  DUE: 'due',
  OVERDUE: 'overdue',
  DISMISSED: 'dismissed',
  UNKNOWN: 'unknown',
} as const;
export type MaintenanceRecommendationStatus =
  (typeof MAINTENANCE_RECOMMENDATION_STATUSES)[keyof typeof MAINTENANCE_RECOMMENDATION_STATUSES];

export const MAINTENANCE_RECOMMENDATION_STATUS_LABELS: Record<
  MaintenanceRecommendationStatus,
  string
> = {
  upcoming: 'Proximo',
  due: 'Pendiente',
  overdue: 'Vencido',
  dismissed: 'Descartado',
  unknown: 'Sin datos suficientes',
};

export const PROFESSIONAL_VERIFICATION_STATUSES = {
  NOT_SUBMITTED: 'not_submitted',
  PENDING: 'pending',
  IN_REVIEW: 'in_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  RESUBMISSION_REQUIRED: 'resubmission_required',
} as const;
export type ProfessionalVerificationStatus =
  (typeof PROFESSIONAL_VERIFICATION_STATUSES)[keyof typeof PROFESSIONAL_VERIFICATION_STATUSES];

export const PROFESSIONAL_VERIFICATION_STATUS_LABELS: Record<
  ProfessionalVerificationStatus,
  string
> = {
  not_submitted: 'No enviado',
  pending: 'Pendiente de revision',
  in_review: 'En revision',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  resubmission_required: 'Requiere nueva documentacion',
};

export const AI_MESSAGE_ROLES = {
  USER: 'user',
  ASSISTANT: 'assistant',
} as const;
export type AIMessageRole =
  (typeof AI_MESSAGE_ROLES)[keyof typeof AI_MESSAGE_ROLES];

export const AI_DRAFT_STATUSES = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  CANCELLED: 'cancelled',
} as const;
export type AIDraftStatus =
  (typeof AI_DRAFT_STATUSES)[keyof typeof AI_DRAFT_STATUSES];

export const MAINTENANCE_TYPE_ICONS: Record<MaintenanceType, string> = {
  oil_change: 'water-outline',
  oil_filter: 'filter-outline',
  air_filter: 'leaf-outline',
  fuel_filter: 'flame-outline',
  brakes: 'disc-outline',
  tires: 'ellipse-outline',
  battery: 'battery-charging-outline',
  electrical: 'flash-outline',
  spark_plugs: 'sparkles-outline',
  coolant: 'snow-outline',
  brake_fluid: 'water-outline',
  engine: 'cog-outline',
  transmission: 'git-branch-outline',
  suspension: 'analytics-outline',
  bodywork: 'hammer-outline',
  diagnosis: 'pulse-outline',
  general: 'build-outline',
  other: 'ellipsis-horizontal-outline',
};
