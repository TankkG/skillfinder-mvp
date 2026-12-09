import type {
  AIConversation,
  AuthResult,
  AvailabilityResponse,
  Booking,
  BookingMessage,
  MaintenanceRecord,
  Notification,
  Paginated,
  ProfessionalProfile,
  ProfessionalService,
  ProfessionalVerification,
  PublicUser,
  Review,
  ServiceCategory,
  Vehicle,
  Vehicle3DModel,
  VehiclePhoto,
  VerificationChannel,
  VerificationRequestResult,
  WeeklyLeaderboard,
  WeeklyScheduleDay,
} from '@skillfinder/shared';
import { api } from './client';
import type {
  ActiveServiceAreaResponse,
  AdminDashboardResponse,
  AdminMetricsResponse,
  AdminProfessionalDetail,
  AdminProfessionalRow,
  AdminReportRow,
  AdminReviewRow,
  AdminUserRow,
  AssistantCancelResponse,
  AssistantConfirmResponse,
  AssistantDraftUpdatePayload,
  AssistantDraftUpdateResponse,
  AssistantSendResponse,
  AssistantSuggestionListResponse,
  AuditLogRow,
  BookingPayload,
  BookingsOverview,
  CategoryResponse,
  ContentListResponse,
  ContentResponse,
  ConversationListResponse,
  CreateServicePayload,
  CreateVehiclePayload,
  DemandClearResponse,
  DemandDemoResponse,
  DemandForecastResponse,
  DemandObservationListResponse,
  DemandObservationPayload,
  DemandObservationResponse,
  DemandSource,
  DemandBasis,
  FaqResponse,
  MaintenanceListResponse,
  MaintenancePayload,
  MaintenanceProposalResponse,
  MaintenanceRecordResponse,
  MeResponse,
  NotificationList,
  PlateOcrResponse,
  ProfessionalCalendarResponse,
  RecommendationListResponse,
  ReminderListResponse,
  ServiceAreaInfo,
  UpdateVehiclePayload,
  VehicleListResponse,
  VerificationListResponse,
} from './types';

export interface LoginPayload {
  email: string;
  password: string;
}

export interface ClientRegistrationPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  acceptTerms: true;
  acceptPrivacy: true;
  locationConsent?: boolean;
}

export interface ProfessionalRegistrationPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  acceptTerms: true;
  acceptPrivacy: true;
  businessName: string;
  description?: string;
  addressText: string;
  categories: string[];
  specialties: string[];
  location: { latitude: number; longitude: number };
  offersHomeService?: boolean;
  weeklySchedule?: {
    dayOfWeek: number;
    intervals: { start: string; end: string }[];
    breaks: { start: string; end: string }[];
    active: boolean;
  }[];
}

export const authApi = {
  login: (payload: LoginPayload) => api.post<AuthResult>('/auth/login', payload),
  registerClient: (payload: ClientRegistrationPayload) =>
    api.post<AuthResult>('/auth/register/client', payload),
  registerProfessional: (payload: ProfessionalRegistrationPayload) =>
    api.post<AuthResult>('/auth/register/professional', payload),
  me: () => api.get<MeResponse>('/auth/me'),
  logout: (refreshToken: string) =>
    api.post<void>('/auth/logout', { refreshToken }),
  forgotPassword: (email: string) =>
    api.post<{ message: string }>('/auth/forgot-password', { email }),
  resetPassword: (payload: {
    token: string;
    newPassword: string;
    confirmPassword: string;
  }) => api.post<{ message: string }>('/auth/reset-password', payload),
  changePassword: (payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => api.post<{ message: string }>('/auth/change-password', payload),
  requestVerification: (channel: VerificationChannel) =>
    api.post<VerificationRequestResult>('/auth/verification/request', {
      channel,
    }),
  confirmVerification: (channel: VerificationChannel, code: string) =>
    api.post<{ user: PublicUser }>('/auth/verification/confirm', {
      channel,
      code,
    }),
};

export const catalogApi = {
  categories: () => api.get<CategoryResponse>('/service-categories'),
  activeArea: () => api.get<ActiveServiceAreaResponse>('/service-areas/active'),
  faq: () => api.get<FaqResponse>('/help/faq'),
  content: (key: string) =>
    api.get<ContentResponse>(`/content/${encodeURIComponent(key)}`),
};

export interface ProfessionalListParams {
  page?: number;
  pageSize?: number;
  category?: string;
  specialty?: string;
  search?: string;
  minRating?: number;
  sort?: 'rating' | 'name' | 'createdAt';
}

export interface NearbyParams {
  page?: number;
  pageSize?: number;
  category?: string;
  specialty?: string;
  search?: string;
  minRating?: number;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  sort?: 'distance' | 'rating' | 'availability';
  includeNextAvailability?: 'true' | 'false';
}

export const professionalsApi = {
  list: (params: ProfessionalListParams = {}) =>
    api.get<Paginated<ProfessionalProfile>>('/professionals', params),
  nearby: (params: NearbyParams = {}) =>
    api.get<Paginated<ProfessionalProfile>>('/professionals/nearby', params),
  weeklyLeaderboard: () =>
    api.get<WeeklyLeaderboard>('/professionals/leaderboard/weekly'),
  get: (id: string) =>
    api.get<ProfessionalProfile>(`/professionals/${id}`),
  services: (id: string) =>
    api.get<ProfessionalService[]>(`/professionals/${id}/services`),
  availability: (
    id: string,
    params: { from: string; to: string; serviceId?: string; timezone?: string },
  ) =>
    api.get<AvailabilityResponse>(`/professionals/${id}/availability`, params),
  reviews: (id: string, page = 1, pageSize = 20) =>
    api.get<Paginated<Review>>(`/professionals/${id}/reviews`, {
      page,
      pageSize,
    }),
  me: () => api.get<ProfessionalProfile>('/professionals/me'),
  updateMe: (payload: Partial<ProfessionalProfile>) =>
    api.put<ProfessionalProfile>('/professionals/me', payload),
  updateLocation: (payload: {
    latitude: number;
    longitude: number;
    addressText?: string;
  }) => api.post<ProfessionalProfile>('/professionals/me/location', payload),
  uploadPhoto: (form: FormData) =>
    api.upload<{ photoUrl: string }>('/professionals/me/photo', form),
  myServices: () => api.get<ProfessionalService[]>('/professionals/me/services'),
  createService: (payload: CreateServicePayload) =>
    api.post<ProfessionalService>('/professionals/me/services', payload),
  updateService: (serviceId: string, payload: Partial<CreateServicePayload>) =>
    api.put<ProfessionalService>(
      `/professionals/me/services/${serviceId}`,
      payload,
    ),
  myDocuments: () =>
    api.get<import('@skillfinder/shared').VerificationDocument[]>(
      '/professionals/me/documents',
    ),
  uploadDocument: (form: FormData) =>
    api.upload<{ id: string; documentType: string; status: string }>(
      '/professionals/me/documents',
      form,
    ),
  getSchedule: () =>
    api.get<WeeklyScheduleDay[]>('/professionals/me/schedule'),
  saveSchedule: (days: WeeklyScheduleDay[]) =>
    api.put<WeeklyScheduleDay[]>('/professionals/me/schedule', { days }),
  getExceptions: () =>
    api.get<import('@skillfinder/shared').AvailabilityException[]>(
      '/professionals/me/exceptions',
    ),
  createException: (payload: {
    startAt: string;
    endAt: string;
    type: string;
    reason?: string;
  }) =>
    api.post<import('@skillfinder/shared').AvailabilityException>(
      '/professionals/me/exceptions',
      payload,
    ),
  deleteException: (id: string) =>
    api.delete<void>(`/professionals/me/exceptions/${id}`),
  calendar: (from?: string, to?: string) =>
    api.get<ProfessionalCalendarResponse>('/professionals/me/calendar', {
      from,
      to,
    }),
};

export const bookingsApi = {
  create: (payload: BookingPayload, idempotencyKey: string) =>
    api.post<{ booking: Booking; reused: boolean }>('/bookings', {
      ...payload,
      idempotencyKey,
    }),
  myBookings: (params: {
    scope?: 'upcoming' | 'history' | 'all';
    status?: string;
    page?: number;
    pageSize?: number;
  } = {}) => api.get<Paginated<Booking>>('/bookings/me', params),
  overview: () => api.get<BookingsOverview>('/bookings/overview'),
  get: (id: string) => api.get<Booking>(`/bookings/${id}`),
  accept: (id: string) => api.patch<Booking>(`/bookings/${id}/accept`),
  reject: (id: string, reason?: string) =>
    api.patch<Booking>(`/bookings/${id}/reject`, { reason }),
  cancel: (id: string, reason?: string) =>
    api.patch<Booking>(`/bookings/${id}/cancel`, { reason }),
  start: (id: string) => api.patch<Booking>(`/bookings/${id}/start`),
  complete: (id: string) => api.patch<Booking>(`/bookings/${id}/complete`),
  noShow: (id: string, reason?: string) =>
    api.patch<Booking>(`/bookings/${id}/no-show`, { reason }),
  review: (id: string, payload: { rating: number; comment?: string }) =>
    api.post<Review>(`/bookings/${id}/reviews`, payload),
  messages: (id: string) =>
    api.get<{ items: BookingMessage[] }>(`/bookings/${id}/messages`),
  sendMessage: (id: string, message: string) =>
    api.post<{ message: BookingMessage }>(`/bookings/${id}/messages`, {
      message,
    }),
  sendQuote: (
    id: string,
    payload: {
      description: string;
      amount: number;
      currency?: string;
      message?: string;
    },
  ) =>
    api.post<{ message: BookingMessage }>(`/bookings/${id}/quotes`, payload),
  respondQuote: (
    id: string,
    messageId: string,
    decision: 'accepted' | 'rejected',
    note?: string,
  ) =>
    api.post<{ message: BookingMessage }>(
      `/bookings/${id}/quotes/${messageId}/respond`,
      { decision, note },
    ),
  proposeMaintenance: (id: string, payload: MaintenancePayload) =>
    api.post<MaintenanceProposalResponse>(
      `/bookings/${id}/maintenance-proposals`,
      payload,
    ),
};

export const vehiclesApi = {
  list: () => api.get<VehicleListResponse>('/vehicles'),
  get: (id: string) => api.get<Vehicle>(`/vehicles/${id}`),
  create: (payload: CreateVehiclePayload) =>
    api.post<Vehicle>('/vehicles', payload),
  update: (id: string, payload: UpdateVehiclePayload) =>
    api.patch<Vehicle>(`/vehicles/${id}`, payload),
  archive: (id: string) => api.delete<Vehicle>(`/vehicles/${id}`),
  updateMileage: (
    id: string,
    mileage: number,
    allowLowerMileage = false,
  ) =>
    api.patch<Vehicle>(`/vehicles/${id}/mileage`, {
      mileage,
      allowLowerMileage,
    }),
  setPlate: (id: string, plate: string, visibleInPublic = false) =>
    api.post<Vehicle>(`/vehicles/${id}/plate`, { plate, visibleInPublic }),
  ocrPlate: (id: string, form: FormData) =>
    api.upload<PlateOcrResponse>(`/vehicles/${id}/plate/ocr`, form),
  uploadPhoto: (id: string, form: FormData) =>
    api.upload<VehiclePhoto>(`/vehicles/${id}/photos`, form),
  deletePhoto: (mediaId: string) =>
    api.delete<void>(`/vehicles/media/${mediaId}`),
  request3D: (id: string) =>
    api.post<Vehicle3DModel>(`/vehicles/${id}/3d-model`, { consent: true }),
  get3D: (id: string) => api.get<Vehicle3DModel>(`/vehicles/${id}/3d-model`),
  confirm3D: (
    id: string,
    decision: 'confirmed' | 'rejected',
    note?: string,
  ) =>
    api.post<Vehicle3DModel>(`/vehicles/${id}/3d-model/confirm`, {
      decision,
      note,
    }),
  identify: (id: string) =>
    api.post<import('@skillfinder/shared').VehicleIdentificationSuggestion>(
      `/vehicles/${id}/identify`,
    ),
  maintenance: (id: string, includePending = false) =>
    api.get<MaintenanceListResponse>(`/vehicles/${id}/maintenance`, {
      includePending: includePending ? 'true' : undefined,
    }),
  createMaintenance: (id: string, payload: MaintenancePayload) =>
    api.post<MaintenanceRecordResponse>(`/vehicles/${id}/maintenance`, payload),
  updateMaintenance: (recordId: string, payload: Partial<MaintenancePayload>) =>
    api.patch<MaintenanceRecordResponse>(
      `/vehicles/maintenance/${recordId}`,
      payload,
    ),
  cancelMaintenance: (recordId: string) =>
    api.delete<MaintenanceRecord>(`/vehicles/maintenance/${recordId}`),
  confirmProposal: (recordId: string) =>
    api.post<MaintenanceRecordResponse>(
      `/vehicles/maintenance/${recordId}/confirm`,
    ),
  rejectProposal: (recordId: string, reason?: string) =>
    api.post<MaintenanceRecord>(`/vehicles/maintenance/${recordId}/reject`, {
      reason,
    }),
  recommendations: (id: string) =>
    api.get<RecommendationListResponse>(`/vehicles/${id}/recommendations`),
  dismissRecommendation: (recommendationId: string) =>
    api.post<import('@skillfinder/shared').MaintenanceRecommendation>(
      `/vehicles/recommendations/${recommendationId}/dismiss`,
    ),
  reminders: (id: string) =>
    api.get<ReminderListResponse>(`/vehicles/${id}/reminders`),
};

export const assistantApi = {
  conversations: (vehicleId: string) =>
    api.get<ConversationListResponse>(
      `/assistant/vehicles/${vehicleId}/conversations`,
    ),
  createConversation: (vehicleId: string, title?: string) =>
    api.post<AIConversation>(
      `/assistant/vehicles/${vehicleId}/conversations`,
      { title },
    ),
  conversation: (conversationId: string) =>
    api.get<AIConversation>(`/assistant/conversations/${conversationId}`),
  deleteConversation: (conversationId: string) =>
    api.delete<{ id: string }>(
      `/assistant/conversations/${conversationId}`,
    ),
  suggestions: (vehicleId: string) =>
    api.get<AssistantSuggestionListResponse>(
      `/assistant/vehicles/${vehicleId}/suggestions`,
    ),
  send: (conversationId: string, content: string) =>
    api.post<AssistantSendResponse>(
      `/assistant/conversations/${conversationId}/messages`,
      { content },
    ),
  updateDraft: (messageId: string, payload: AssistantDraftUpdatePayload) =>
    api.patch<AssistantDraftUpdateResponse>(
      `/assistant/messages/${messageId}/draft`,
      payload,
    ),
  confirm: (messageId: string) =>
    api.post<AssistantConfirmResponse>(
      `/assistant/messages/${messageId}/confirm`,
    ),
  cancel: (messageId: string) =>
    api.post<AssistantCancelResponse>(
      `/assistant/messages/${messageId}/cancel`,
    ),
};

export const verificationApi = {
  me: () =>
    api.get<ProfessionalVerification>('/professional-verifications/me'),
  uploadPhoto: (form: FormData) =>
    api.upload<ProfessionalVerification>(
      '/professional-verifications/me/photos',
      form,
    ),
  removePhoto: (index: number) =>
    api.delete<ProfessionalVerification>(
      `/professional-verifications/me/photos/${index}`,
    ),
  uploadProof: (form: FormData) =>
    api.upload<ProfessionalVerification>(
      '/professional-verifications/me/proof',
      form,
    ),
  submit: () =>
    api.post<ProfessionalVerification>('/professional-verifications/me/submit'),
};

export const notificationsApi = {
  list: (params: { unreadOnly?: 'true'; page?: number; pageSize?: number } = {}) =>
    api.get<NotificationList>('/notifications/me', params),
  markRead: (id: string) =>
    api.patch<Notification>(`/notifications/${id}/read`),
  markAllRead: () => api.patch<{ updated: number }>('/notifications/read-all'),
};

export const favoritesApi = {
  list: () => api.get<ProfessionalProfile[]>('/favorites'),
  add: (professionalId: string) =>
    api.post<{ id: string; alreadyFavorite: boolean }>(
      `/favorites/${professionalId}`,
    ),
  remove: (professionalId: string) =>
    api.delete<void>(`/favorites/${professionalId}`),
};

export const reportsApi = {
  create: (payload: {
    targetType: 'PROFILE' | 'REVIEW' | 'BOOKING' | 'USER' | 'OTHER';
    targetId: string;
    reason: string;
    description?: string;
  }) => api.post<AdminReportRow>('/reports', payload),
  reportReview: (reviewId: string, reason?: string, description?: string) =>
    api.post<{ message: string }>(`/reviews/${reviewId}/report`, {
      reason,
      description,
    }),
};

export const adminApi = {
  dashboard: () => api.get<AdminDashboardResponse>('/admin/dashboard'),
  metrics: () => api.get<AdminMetricsResponse>('/admin/metrics/grafana'),
  demandForecast: (params: {
    source?: DemandSource;
    basis?: DemandBasis;
    months?: number;
    horizon?: number;
  } = {}) =>
    api.get<DemandForecastResponse>(
      '/admin/analytics/demand-forecast',
      params,
    ),
  loadDemoDemand: (months = 12) =>
    api.post<DemandDemoResponse>(
      '/admin/analytics/demand-observations/demo',
      { months },
    ),
  clearDemandSeries: () =>
    api.delete<DemandClearResponse>('/admin/analytics/demand-observations'),
  demandObservations: (months = 36) =>
    api.get<DemandObservationListResponse>(
      '/admin/analytics/demand-observations',
      { months },
    ),
  saveDemandObservation: (payload: DemandObservationPayload) =>
    api.post<DemandObservationResponse>(
      '/admin/analytics/demand-observations',
      payload,
    ),
  updateDemandObservation: (id: string, payload: DemandObservationPayload) =>
    api.put<DemandObservationResponse>(
      `/admin/analytics/demand-observations/${id}`,
      payload,
    ),
  deleteDemandObservation: (id: string) =>
    api.delete<{ message: string; deleted: number }>(
      `/admin/analytics/demand-observations/${id}`,
    ),
  pendingProfessionals: (page = 1) =>
    api.get<Paginated<ProfessionalProfile>>('/admin/professionals/pending', {
      page,
      pageSize: 20,
    }),
  professionals: (params: { status?: string; search?: string; page?: number } = {}) =>
    api.get<Paginated<AdminProfessionalRow>>('/admin/professionals', {
      pageSize: 20,
      ...params,
    }),
  professional: (id: string) =>
    api.get<AdminProfessionalDetail>(`/admin/professionals/${id}`),
  documents: (id: string) =>
    api.get<import('@skillfinder/shared').VerificationDocument[]>(
      `/admin/professionals/${id}/documents`,
    ),
  setVerification: (
    id: string,
    payload: { status: 'APPROVED' | 'REJECTED' | 'REQUIRES_CORRECTION'; reason?: string },
  ) => api.patch<ProfessionalProfile>(`/admin/professionals/${id}/verification`, payload),
  reviewDocument: (
    id: string,
    payload: {
      status: 'APPROVED' | 'REJECTED' | 'REQUIRES_CORRECTION';
      rejectionReason?: string;
    },
  ) =>
    api.patch<import('@skillfinder/shared').VerificationDocument>(
      `/admin/documents/${id}`,
      payload,
    ),
  users: (params: { role?: string; status?: string; search?: string; page?: number } = {}) =>
    api.get<Paginated<AdminUserRow>>('/admin/users', { pageSize: 20, ...params }),
  setUserStatus: (
    id: string,
    payload: { status: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED'; reason?: string },
  ) => api.patch<PublicUser>(`/admin/users/${id}/status`, payload),
  reports: (params: { status?: string; page?: number } = {}) =>
    api.get<Paginated<AdminReportRow>>('/admin/reports', {
      pageSize: 20,
      ...params,
    }),
  resolveReport: (
    id: string,
    payload: { status: 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED'; resolution?: string },
  ) => api.patch<AdminReportRow>(`/admin/reports/${id}`, payload),
  reportedReviews: (page = 1) =>
    api.get<Paginated<AdminReviewRow>>('/admin/reviews', {
      page,
      pageSize: 20,
    }),
  moderateReview: (
    id: string,
    payload: { status: 'PUBLISHED' | 'HIDDEN'; note?: string },
  ) => api.patch<Review>(`/admin/reviews/${id}`, payload),
  categories: () => api.get<CategoryResponse>('/service-categories'),
  createCategory: (payload: {
    name: string;
    description?: string;
    parentId: string;
    sortOrder?: number;
  }) => api.post<ServiceCategory>('/admin/service-categories', payload),
  updateCategory: (
    id: string,
    payload: {
      name?: string;
      description?: string;
      active?: boolean;
      sortOrder?: number;
    },
  ) => api.put<ServiceCategory>(`/admin/service-categories/${id}`, payload),
  serviceAreas: () => api.get<ServiceAreaInfo[]>('/admin/service-areas'),
  updateServiceArea: (
    id: string,
    payload: {
      name?: string;
      boundary?: { type: 'Polygon'; coordinates: number[][][] };
      sourceReference?: string;
      active?: boolean;
    },
  ) => api.put<ServiceAreaInfo>(`/admin/service-areas/${id}`, payload),
  auditLogs: (params: { action?: string; entityType?: string; page?: number } = {}) =>
    api.get<Paginated<AuditLogRow>>('/admin/audit-logs', {
      pageSize: 20,
      ...params,
    }),
  content: () => api.get<ContentListResponse>('/admin/content'),
  createContent: (payload: {
    key: string;
    kind: 'FAQ' | 'POLICY' | 'INFO';
    title: string;
    body?: string;
    items?: { question: string; answer: string }[];
    published?: boolean;
    sortOrder?: number;
  }) => api.post<ContentResponse>('/admin/content', payload),
  updateContent: (
    id: string,
    payload: Partial<{
      kind: 'FAQ' | 'POLICY' | 'INFO';
      title: string;
      body: string;
      items: { question: string; answer: string }[];
      published: boolean;
      sortOrder: number;
    }>,
  ) => api.patch<ContentResponse>(`/admin/content/${id}`, payload),
  deleteContent: (id: string) => api.delete<void>(`/admin/content/${id}`),
  verifications: (status?: string) =>
    api.get<VerificationListResponse>('/admin/professional-verifications', {
      status,
      pageSize: 50,
    }),
  reviewVerification: (
    id: string,
    payload: {
      status: 'approved' | 'rejected' | 'resubmission_required' | 'in_review';
      reason?: string;
    },
  ) =>
    api.patch<ProfessionalVerification>(
      `/admin/professional-verifications/${id}`,
      payload,
    ),
};

