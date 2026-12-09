import type {
  AIDraftStatus,
  AIMessageRole,
  BookingMessageKind,
  BookingQuoteStatus,
  BookingStatus,
  ContentKind,
  DayStatus,
  DocumentStatus,
  ExceptionType,
  MaintenanceRecommendationStatus,
  MaintenanceStatus,
  MaintenanceType,
  ModerationStatus,
  ProfessionalVerificationStatus,
  ReviewDirection,
  Role,
  ServiceLocationType,
  UserStatus,
  Vehicle3DStatus,
  VehiclePhotoView,
  VehicleStatus,
  VehicleType,
  VerificationChannel,
  VerificationStatus,
} from './constants';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number];
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: UserStatus;
  emailVerifiedAt?: string | null;
  phoneVerifiedAt?: string | null;
  customerRatingSummary?: RatingSummary;
  createdAt: string;
}

export interface RatingSummary {
  average: number;
  count: number;
}

export interface ServiceCategory {
  id: string;
  code: string;
  name: string;
  description?: string;
  parentId?: string | null;
  isSpecialty?: boolean;
  active: boolean;
  sortOrder: number;
}

export interface ProfessionalService {
  id: string;
  professionalId: string;
  categoryId: string;
  categoryCode?: string;
  specialtyId?: string | null;
  specialtyName?: string | null;
  name: string;
  description?: string;
  estimatedDurationMinutes: number;
  estimatedPrice?: number | null;
  active: boolean;
}

export interface ScheduleInterval {
  start: string;
  end: string;
}

export interface WeeklyScheduleDay {
  dayOfWeek: number;
  intervals: ScheduleInterval[];
  breaks: ScheduleInterval[];
  active: boolean;
  timezone: string;
}

export interface AvailabilityException {
  id: string;
  professionalId: string;
  startAt: string;
  endAt: string;
  type: ExceptionType;
  reason?: string;
}

export interface ProfessionalSummary {
  id: string;
  userId: string;
  displayName: string;
  businessName: string;
  description?: string;
  categories: string[];
  specialties: string[];
  addressText?: string;
  location: GeoPoint;
  photoUrl?: string | null;
  verificationStatus: VerificationStatus;
  isVisible: boolean;
  ratingSummary: RatingSummary;
  distanceMeters?: number;
  nextAvailability?: string | null;
  serviceAreaId?: string | null;
  offersHomeService?: boolean;
  createdAt: string;
}

export interface ProfessionalProfile extends ProfessionalSummary {
  phone?: string;
  email?: string;
  services?: ProfessionalService[];
  weeklySchedule?: WeeklyScheduleDay[];
}

export interface AvailabilityDay {
  date: string;
  status: DayStatus;
  slots: string[];
  bookedCount: number;
}

export interface AvailabilityResponse {
  professionalId: string;
  serviceId?: string | null;
  timezone: string;
  slotMinutes: number;
  days: AvailabilityDay[];
}

export interface CalendarItem {
  id: string;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  serviceName?: string;
  customerName?: string;
  professionalName?: string;
  scale?: number;
}

export interface Booking {
  id: string;
  customerId: string;
  professionalId: string;
  serviceId: string;
  startAt: string;
  endAt: string;
  timezone: string;
  status: BookingStatus;
  notes?: string;
  serviceLocationType: ServiceLocationType;
  serviceLocation?: GeoPoint | null;
  serviceName?: string;
  professionalName?: string;
  customerName?: string;
  holdExpiresAt?: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
  cancelledAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  canReview?: boolean;
  myReview?: Review | null;
  customerRatingSummary?: RatingSummary;
  professionalRatingSummary?: RatingSummary;
  vehicleId?: string | null;
  vehicle?: BookingVehicleSummary | null;
  vehicleSharing?: BookingVehicleSharing | null;
  pendingMaintenanceProposal?: MaintenanceRecord | null;
  bookingMaintenance?: MaintenanceRecord[];
}

export interface BookingQuote {
  description: string;
  amount: number;
  currency: string;
  status: BookingQuoteStatus;
  respondedAt?: string | null;
  respondedByName?: string | null;
  responseNote?: string | null;
}

export interface BookingMessage {
  id: string;
  bookingId: string;
  senderId: string;
  senderName?: string;
  senderRole: Role;
  kind: BookingMessageKind;
  message: string;
  quote?: BookingQuote | null;
  createdAt: string;
}

export interface VerificationRequestResult {
  channel: VerificationChannel;
  target: string;
  expiresAt: string;
  devCode?: string;
}

export interface WeeklyLeaderboardEntry extends ProfessionalSummary {
  weeklyAverage: number;
  weeklyReviews: number;
  completedBookings: number;
}

export interface WeeklyLeaderboard {
  items: WeeklyLeaderboardEntry[];
  minimumReviews: number;
  periodStart: string;
  periodEnd: string;
  message?: string;
}

export interface ContentFaqItem {
  question: string;
  answer: string;
}

export interface ContentEntry {
  id: string;
  key: string;
  kind: ContentKind;
  title: string;
  body: string;
  items: ContentFaqItem[];
  published: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface Review {
  id: string;
  bookingId: string;
  reviewerId: string;
  revieweeId: string;
  reviewerName?: string;
  reviewerRole: Role;
  direction: ReviewDirection;
  rating: number;
  comment?: string;
  moderationStatus: ModerationStatus;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  readAt?: string | null;
  createdAt: string;
}

export interface VerificationDocument {
  id: string;
  professionalId: string;
  documentType: string;
  status: DocumentStatus;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface Report {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  description?: string;
  status: string;
  resolution?: string;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  professionalProfile?: ProfessionalProfile | null;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface AdminDashboard {
  clients: number;
  professionals: number;
  pendingProfessionals: number;
  approvedProfessionals: number;
  suspendedProfessionals: number;
  rejectedProfessionals: number;
  bookingsByStatus: Record<string, number>;
  recentBookings: Booking[];
  pendingReports: number;
  distributionByCategory: Record<string, number>;
}

export interface ProfessionalRegistrationPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
  businessName: string;
  description?: string;
  addressText: string;
  categories: string[];
  specialties: string[];
  location: { latitude: number; longitude: number };
  offersHomeService?: boolean;
}

/* ------------------------------------------------------------------------- */
/* Garaje digital, mantenimiento, IA y verificacion de negocio                */
/* ------------------------------------------------------------------------- */

export interface VehiclePhoto {
  id: string;
  view: VehiclePhotoView;
  url: string;
  mimeType: string;
  size: number;
  isPrimary: boolean;
  createdAt: string;
}

export interface Vehicle3DModel {
  id: string;
  vehicleId: string;
  provider: string;
  providerJobId?: string | null;
  modelUrl?: string | null;
  previewUrl?: string | null;
  format: 'glb' | 'gltf';
  status: Vehicle3DStatus;
  providerConfigured: boolean;
  message?: string | null;
  consentAcceptedAt?: string | null;
  attemptCount: number;
  lastAttemptAt?: string | null;
  ownerConfirmedAt?: string | null;
  ownerRejectedAt?: string | null;
  ownerNote?: string | null;
  retentionUntil?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceProduct {
  name: string;
  brand?: string | null;
  model?: string | null;
  specification?: string | null;
  quantity?: string | null;
}

export interface MaintenancePart {
  name: string;
  brand?: string | null;
  reference?: string | null;
  quantity?: string | null;
}

export interface SourceReference {
  name: string;
  organization?: string | null;
  title: string;
  url?: string | null;
  date?: string | null;
  dataUsed?: string | null;
  appliesToVehicle?: boolean;
}

export interface MaintenanceRecommendation {
  id: string;
  vehicleId: string;
  maintenanceRecordId?: string | null;
  recommendationType: 'date' | 'mileage' | 'both';
  targetDate?: string | null;
  targetMileage?: number | null;
  sourceReferences: SourceReference[];
  conditions?: string;
  confidence: 'high' | 'medium' | 'low' | 'unknown';
  status: MaintenanceRecommendationStatus;
  remainingKm?: number | null;
  createdAt: string;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  createdBy: string;
  createdByName?: string;
  confirmedByOwnerAt?: string | null;
  bookingId?: string | null;
  professionalId?: string | null;
  type: MaintenanceType;
  description: string;
  performedAt: string;
  mileageAtService?: number | null;
  products: MaintenanceProduct[];
  parts: MaintenancePart[];
  nextIntervalKm?: number | null;
  nextIntervalMonths?: number | null;
  status: MaintenanceStatus;
  recommendation?: MaintenanceRecommendation | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceDraft {
  type: MaintenanceType;
  description: string;
  performedAt: string;
  mileageAtService?: number | null;
  products: MaintenanceProduct[];
  parts: MaintenancePart[];
  nextIntervalKm?: number | null;
  nextIntervalMonths?: number | null;
  notes?: string | null;
  source?: 'assistant' | 'manual' | 'professional';
}

export interface MaintenanceReminder {
  recommendationId?: string;
  maintenanceRecordId?: string | null;
  label: string;
  type: MaintenanceType | null;
  recommendationType: 'date' | 'mileage' | 'both';
  targetDate?: string | null;
  targetMileage?: number | null;
  remainingKm?: number | null;
  remainingDays?: number | null;
  status: MaintenanceRecommendationStatus;
  source?: SourceReference[];
}

export interface VehicleSummary {
  id: string;
  ownerId: string;
  type: VehicleType;
  make: string;
  model: string;
  year?: number | null;
  variant?: string | null;
  color?: string | null;
  plate?: string | null;
  currentMileage?: number | null;
  mileageUnit: string;
  fuelType?: string | null;
  engine?: string | null;
  displacementCc?: number | null;
  vin?: string | null;
  status: VehicleStatus;
  primaryPhotoUrl?: string | null;
  photoCount: number;
  requiredViewsComplete: boolean;
  model3d?: Vehicle3DModel | null;
  nextReminder?: MaintenanceReminder | null;
  createdAt: string;
  updatedAt: string;
}

export interface Vehicle extends VehicleSummary {
  photos: VehiclePhoto[];
  plateConfirmedAt?: string | null;
  plateVisibleInPublic: boolean;
  identificationSuggestion?: VehicleIdentificationSuggestion | null;
}

export interface VehicleIdentificationSuggestion {
  available: boolean;
  make?: string | null;
  model?: string | null;
  type?: VehicleType | null;
  color?: string | null;
  year?: number | null;
  confidence: 'high' | 'medium' | 'low' | 'unknown';
  notes?: string | null;
  providerConfigured?: boolean;
}

export interface PlateOcrResult {
  available: boolean;
  plate?: string | null;
  rawText?: string | null;
  confidence: 'high' | 'medium' | 'low' | 'unknown';
  notes?: string | null;
  providerConfigured: boolean;
  photo?: VehiclePhoto | null;
}

export interface AssistantSuggestedQuestion {
  id: string;
  text: string;
  kind: 'log' | 'interval' | 'symptom' | 'cost' | 'general';
}

export interface AssistantMessage {
  id: string;
  conversationId: string;
  role: AIMessageRole;
  content: string;
  draft?: MaintenanceDraft | null;
  draftStatus?: AIDraftStatus | null;
  draftRecordId?: string | null;
  sources: SourceReference[];
  safety?: string | null;
  createdAt: string;
}

export interface AIConversationSummary {
  id: string;
  vehicleId: string;
  title: string;
  lastMessage?: string | null;
  messageCount: number;
  updatedAt: string;
}

export interface AIConversation {
  id: string;
  vehicleId: string;
  title: string;
  messages: AssistantMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface BookingVehicleSharing {
  sharePhotos: boolean;
  shareMileage: boolean;
  sharePlate: boolean;
  shareMaintenance: boolean;
  shareModel3d: boolean;
  reason?: string | null;
}

export interface BookingVehicleSummary {
  id: string;
  type: VehicleType;
  make: string;
  model: string;
  year?: number | null;
  color?: string | null;
  mileage?: number | null;
  plate?: string | null;
  photoUrl?: string | null;
  modelUrl?: string | null;
  modelStatus?: Vehicle3DStatus | null;
  reason?: string | null;
  sharedMaintenance?: MaintenanceRecord[];
}

export interface ProfessionalVerification {
  id: string;
  professionalId: string;
  businessPhotoUrls: string[];
  proofDocumentUrl?: string | null;
  proofDocumentName?: string | null;
  status: ProfessionalVerificationStatus;
  rejectionReason?: string | null;
  reviewedAt?: string | null;
  submittedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}
