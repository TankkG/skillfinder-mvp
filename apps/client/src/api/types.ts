import type {
  AvailabilityException,
  Booking,
  ContentEntry,
  PlateOcrResult,
  ProfessionalProfile,
  ProfessionalService,
  PublicUser,
  Report,
  Review,
  ServiceCategory,
  VehiclePhoto,
  WeeklyScheduleDay,
} from '@skillfinder/shared';

export interface MeResponse {
  user: PublicUser;
  professionalProfile: ProfessionalProfile | null;
}

export interface CategoryTreeItem extends ServiceCategory {
  specialties: ServiceCategory[];
}

export interface CategoryResponse {
  items: ServiceCategory[];
  tree: CategoryTreeItem[];
}

export interface ServiceAreaBoundary {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface ServiceAreaInfo {
  id: string;
  code: string;
  name: string;
  municipality?: string;
  department?: string;
  country?: string;
  boundary: ServiceAreaBoundary;
  active?: boolean;
  sourceReference?: string;
  updatedAt?: string;
}

export interface ActiveServiceAreaResponse {
  area: ServiceAreaInfo | null;
  usingPlaceholder: boolean;
}

export interface FaqResponse {
  items: { question: string; answer: string }[];
}

export interface ContentResponse {
  entry: ContentEntry;
}

export interface ContentListResponse {
  items: ContentEntry[];
}

export interface ProfessionalCalendarResponse {
  timezone: string;
  from: string;
  to: string;
  bookings: Booking[];
  exceptions: AvailabilityException[];
  schedule: WeeklyScheduleDay[];
  pendingCount: number;
  upcoming: Booking[];
}

export interface BookingsOverview {
  pendingRequests: number;
  todayBookings: number;
  completedTotal: number;
  upcoming: Booking[];
}

export interface NotificationList {
  items: import('@skillfinder/shared').Notification[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  unread: number;
}

export interface AdminProfessionalRow extends ProfessionalProfile {
  accountName?: string;
  accountEmail?: string;
  accountPhone?: string;
}

export interface AdminProfessionalDetail {
  profile: ProfessionalProfile;
  user: PublicUser | null;
  documents: import('@skillfinder/shared').VerificationDocument[];
  verificationNotes?: string;
}

export interface AdminDashboardResponse {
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

export interface AdminMetricsDashboard {
  uid: string;
  title: string;
  description: string;
  publicUid: string | null;
  embedUrl: string | null;
  viewUrl: string;
  enabled: boolean;
}

export interface AdminMetricsResponse {
  available: boolean;
  internalUrl: string;
  publicUrl: string;
  error: string | null;
  dashboards: AdminMetricsDashboard[];
}

export interface AuditLogRow {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  result: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface BookingVehicleSharingPayload {
  sharePhotos?: boolean;
  shareMileage?: boolean;
  sharePlate?: boolean;
  shareMaintenance?: boolean;
  shareModel3d?: boolean;
  reason?: string | null;
}

export interface BookingPayload {
  professionalId: string;
  serviceId: string;
  startAt: string;
  notes?: string;
  serviceLocationType?: 'AT_BUSINESS' | 'AT_CUSTOMER';
  serviceLocation?: { latitude: number; longitude: number };
  idempotencyKey?: string;
  vehicleId?: string | null;
  vehicleSharing?: BookingVehicleSharingPayload | null;
}

export interface CreateServicePayload {
  categoryCode: string;
  specialtyId?: string | null;
  specialtyName?: string | null;
  name: string;
  description?: string;
  estimatedDurationMinutes: number;
  estimatedPrice?: number | null;
  active?: boolean;
}

export type AdminReviewRow = Review;
export type AdminReportRow = Report;
export type AdminUserRow = PublicUser;
export type { ProfessionalService };

/* ------------------------------------------------------------------------- */
/* Garaje digital, asistente y verificacion                                  */
/* ------------------------------------------------------------------------- */

export interface CreateVehiclePayload {
  type: 'car' | 'motorcycle';
  make: string;
  model: string;
  year?: number | null;
  variant?: string | null;
  color?: string | null;
  plate?: string | null;
  currentMileage?: number | null;
  mileageUnit?: 'km' | 'mi';
  fuelType?: string | null;
  engine?: string | null;
  displacementCc?: number | null;
  vin?: string | null;
}

export type UpdateVehiclePayload = Partial<CreateVehiclePayload> & {
  status?: 'active' | 'archived' | 'sold';
};

export interface VehicleListResponse {
  items: import('@skillfinder/shared').Vehicle[];
}

export interface MaintenancePayload {
  type: import('@skillfinder/shared').MaintenanceType;
  description: string;
  performedAt: string;
  mileageAtService?: number | null;
  products?: { name: string; brand?: string | null; model?: string | null; specification?: string | null; quantity?: string | null }[];
  parts?: { name: string; brand?: string | null; reference?: string | null; quantity?: string | null }[];
  nextIntervalKm?: number | null;
  nextIntervalMonths?: number | null;
  allowLowerMileage?: boolean;
}

export interface MaintenanceListResponse {
  items: import('@skillfinder/shared').MaintenanceRecord[];
}

export interface MaintenanceRecordResponse {
  record: import('@skillfinder/shared').MaintenanceRecord;
}

export interface RecommendationListResponse {
  items: Array<
    import('@skillfinder/shared').MaintenanceRecommendation & {
      remainingDays?: number | null;
    }
  >;
}

export interface ReminderListResponse {
  items: import('@skillfinder/shared').MaintenanceReminder[];
  requiredViews: import('@skillfinder/shared').VehiclePhotoView[];
  requiredViewsComplete: boolean;
  hasRecommendations: boolean;
}

export interface ConversationListResponse {
  items: import('@skillfinder/shared').AIConversationSummary[];
}

export interface AssistantSendResponse {
  conversation: import('@skillfinder/shared').AIConversation;
  userMessage: import('@skillfinder/shared').AssistantMessage;
  assistantMessage: import('@skillfinder/shared').AssistantMessage;
}

export interface AssistantConfirmResponse {
  record: import('@skillfinder/shared').MaintenanceRecord;
  message: import('@skillfinder/shared').AssistantMessage;
}

export interface AssistantCancelResponse {
  message: import('@skillfinder/shared').AssistantMessage;
}

export interface AssistantDraftUpdateResponse {
  message: import('@skillfinder/shared').AssistantMessage;
}

export interface AssistantSuggestionListResponse {
  items: import('@skillfinder/shared').AssistantSuggestedQuestion[];
}

export interface AssistantDraftUpdatePayload {
  type?: import('@skillfinder/shared').MaintenanceType;
  description?: string;
  performedAt?: string;
  mileageAtService?: number | null;
  nextIntervalKm?: number | null;
  nextIntervalMonths?: number | null;
  notes?: string | null;
}

export interface PlateOcrResponse extends PlateOcrResult {
  photo?: VehiclePhoto | null;
}

export interface VerificationListResponse {
  items: import('@skillfinder/shared').ProfessionalVerification[];
}

export interface MaintenanceProposalResponse {
  proposal: import('@skillfinder/shared').MaintenanceRecord;
}
