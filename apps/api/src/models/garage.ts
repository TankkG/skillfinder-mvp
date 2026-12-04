import { Schema, model, type InferSchemaType } from 'mongoose';
import {
  AI_DRAFT_STATUSES,
  AI_MESSAGE_ROLES,
  MAINTENANCE_RECOMMENDATION_STATUSES,
  MAINTENANCE_STATUSES,
  MAINTENANCE_TYPES,
  PROFESSIONAL_VERIFICATION_STATUSES,
  VEHICLE_3D_STATUSES,
  VEHICLE_PHOTO_VIEWS,
  VEHICLE_STATUSES,
  VEHICLE_TYPES,
} from '@skillfinder/shared';
import { baseSchemaOptions, timestampFields } from './schemaHelpers';

const vehicleSchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: Object.values(VEHICLE_TYPES),
      required: true,
    },
    make: { type: String, required: true, trim: true, maxlength: 80 },
    model: { type: String, required: true, trim: true, maxlength: 120 },
    year: { type: Number, default: null, min: 1900, max: 2200 },
    variant: { type: String, default: null, trim: true, maxlength: 120 },
    color: { type: String, default: null, trim: true, maxlength: 60 },
    plate: { type: String, default: null, trim: true, maxlength: 20 },
    plateConfirmedAt: { type: Date, default: null },
    plateVisibleInPublic: { type: Boolean, default: false },
    currentMileage: { type: Number, default: null, min: 0 },
    mileageUnit: { type: String, default: 'km', enum: ['km', 'mi'] },
    fuelType: { type: String, default: null, trim: true, maxlength: 40 },
    engine: { type: String, default: null, trim: true, maxlength: 80 },
    displacementCc: { type: Number, default: null, min: 0 },
    vin: { type: String, default: null, trim: true, maxlength: 40 },
    status: {
      type: String,
      enum: Object.values(VEHICLE_STATUSES),
      default: VEHICLE_STATUSES.ACTIVE,
      index: true,
    },
    identificationSuggestion: { type: Schema.Types.Mixed, default: null },
    ...timestampFields,
  },
  baseSchemaOptions,
);

vehicleSchema.index({ ownerId: 1, status: 1, createdAt: -1 });

export type VehicleDoc = InferSchemaType<typeof vehicleSchema>;
export const Vehicle = model('Vehicle', vehicleSchema);

const vehicleMediaSchema = new Schema(
  {
    vehicleId: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    view: {
      type: String,
      enum: Object.values(VEHICLE_PHOTO_VIEWS),
      required: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['vehicle', 'plate', 'maintenance'],
      default: 'vehicle',
      index: true,
    },
    storageKey: { type: String, required: true },
    originalName: { type: String, default: '' },
    mimeType: { type: String, default: '' },
    size: { type: Number, default: 0 },
    isPrimary: { type: Boolean, default: false },
    ...timestampFields,
  },
  baseSchemaOptions,
);

vehicleMediaSchema.index({ vehicleId: 1, view: 1, createdAt: -1 });
vehicleMediaSchema.index({ vehicleId: 1, isPrimary: 1 });

export type VehicleMediaDoc = InferSchemaType<typeof vehicleMediaSchema>;
export const VehicleMedia = model('VehicleMedia', vehicleMediaSchema);

const vehicle3DModelSchema = new Schema(
  {
    vehicleId: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      unique: true,
      index: true,
    },
    provider: { type: String, default: 'not_configured' },
    providerJobId: { type: String, default: null },
    modelStorageKey: { type: String, default: null },
    previewStorageKey: { type: String, default: null },
    externalModelUrl: { type: String, default: null },
    externalPreviewUrl: { type: String, default: null },
    format: { type: String, enum: ['glb', 'gltf'], default: 'glb' },
    status: {
      type: String,
      enum: Object.values(VEHICLE_3D_STATUSES),
      default: VEHICLE_3D_STATUSES.PENDING,
      index: true,
    },
    providerConfigured: { type: Boolean, default: false },
    message: { type: String, default: null, maxlength: 500 },
    consentAcceptedAt: { type: Date, default: null },
    attemptCount: { type: Number, default: 0, min: 0 },
    lastAttemptAt: { type: Date, default: null },
    ownerConfirmedAt: { type: Date, default: null },
    ownerRejectedAt: { type: Date, default: null },
    ownerNote: { type: String, default: null, maxlength: 500 },
    retentionUntil: { type: Date, default: null },
    requestedAt: { type: Date, default: null },
    ...timestampFields,
  },
  baseSchemaOptions,
);

export type Vehicle3DModelDoc = InferSchemaType<typeof vehicle3DModelSchema>;
export const Vehicle3DModel = model('Vehicle3DModel', vehicle3DModelSchema);

const maintenanceProductSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 160 },
    brand: { type: String, default: null, maxlength: 120 },
    model: { type: String, default: null, maxlength: 120 },
    specification: { type: String, default: null, maxlength: 120 },
    quantity: { type: String, default: null, maxlength: 80 },
  },
  { _id: false },
);

const maintenancePartSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 160 },
    brand: { type: String, default: null, maxlength: 120 },
    reference: { type: String, default: null, maxlength: 120 },
    quantity: { type: String, default: null, maxlength: 80 },
  },
  { _id: false },
);

const sourceReferenceSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 200 },
    organization: { type: String, default: null, maxlength: 200 },
    title: { type: String, required: true, maxlength: 300 },
    url: { type: String, default: null, maxlength: 1000 },
    date: { type: String, default: null, maxlength: 40 },
    dataUsed: { type: String, default: null, maxlength: 1000 },
    appliesToVehicle: { type: Boolean, default: false },
  },
  { _id: false },
);

const maintenanceRecordSchema = new Schema(
  {
    vehicleId: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    createdByName: { type: String, default: '' },
    confirmedByOwnerAt: { type: Date, default: null },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
      index: true,
    },
    professionalId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    type: {
      type: String,
      enum: Object.values(MAINTENANCE_TYPES),
      required: true,
      index: true,
    },
    description: { type: String, required: true, maxlength: 2000 },
    performedAt: { type: Date, required: true, index: true },
    mileageAtService: { type: Number, default: null, min: 0 },
    products: { type: [maintenanceProductSchema], default: [] },
    parts: { type: [maintenancePartSchema], default: [] },
    evidenceKeys: { type: [String], default: [] },
    nextIntervalKm: { type: Number, default: null, min: 1 },
    nextIntervalMonths: { type: Number, default: null, min: 1 },
    recommendationId: {
      type: Schema.Types.ObjectId,
      ref: 'MaintenanceRecommendation',
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(MAINTENANCE_STATUSES),
      default: MAINTENANCE_STATUSES.CONFIRMED,
      index: true,
    },
    rejectionReason: { type: String, default: null, maxlength: 500 },
    ...timestampFields,
  },
  baseSchemaOptions,
);

maintenanceRecordSchema.index({ vehicleId: 1, performedAt: -1, status: 1 });

export type MaintenanceRecordDoc = InferSchemaType<
  typeof maintenanceRecordSchema
>;
export const MaintenanceRecord = model(
  'MaintenanceRecord',
  maintenanceRecordSchema,
);

const maintenanceRecommendationSchema = new Schema(
  {
    vehicleId: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    maintenanceRecordId: {
      type: Schema.Types.ObjectId,
      ref: 'MaintenanceRecord',
      default: null,
      index: true,
    },
    recommendationType: {
      type: String,
      enum: ['date', 'mileage', 'both'],
      default: 'mileage',
    },
    targetDate: { type: Date, default: null, index: true },
    targetMileage: { type: Number, default: null, min: 0, index: true },
    sourceReferences: { type: [sourceReferenceSchema], default: [] },
    conditions: { type: String, default: '', maxlength: 1000 },
    confidence: {
      type: String,
      enum: ['high', 'medium', 'low', 'unknown'],
      default: 'unknown',
    },
    status: {
      type: String,
      enum: Object.values(MAINTENANCE_RECOMMENDATION_STATUSES),
      default: MAINTENANCE_RECOMMENDATION_STATUSES.UPCOMING,
      index: true,
    },
    dismissedAt: { type: Date, default: null },
    ...timestampFields,
  },
  baseSchemaOptions,
);

maintenanceRecommendationSchema.index({
  vehicleId: 1,
  status: 1,
  targetDate: 1,
});

export type MaintenanceRecommendationDoc = InferSchemaType<
  typeof maintenanceRecommendationSchema
>;
export const MaintenanceRecommendation = model(
  'MaintenanceRecommendation',
  maintenanceRecommendationSchema,
);

const aiConversationSchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    vehicleId: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    title: { type: String, default: 'Conversacion', maxlength: 160 },
    lastMessage: { type: String, default: '', maxlength: 500 },
    messageCount: { type: Number, default: 0, min: 0 },
    ...timestampFields,
  },
  baseSchemaOptions,
);

aiConversationSchema.index({ vehicleId: 1, ownerId: 1, updatedAt: -1 });

export type AIConversationDoc = InferSchemaType<typeof aiConversationSchema>;
export const AIConversation = model('AIConversation', aiConversationSchema);

const aiMessageSchema = new Schema(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'AIConversation',
      required: true,
      index: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    vehicleId: {
      type: Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: Object.values(AI_MESSAGE_ROLES),
      required: true,
    },
    content: { type: String, required: true, maxlength: 8000 },
    draft: { type: Schema.Types.Mixed, default: null },
    draftStatus: {
      type: String,
      enum: [null, ...Object.values(AI_DRAFT_STATUSES)],
      default: null,
    },
    draftRecordId: {
      type: Schema.Types.ObjectId,
      ref: 'MaintenanceRecord',
      default: null,
    },
    sources: { type: [sourceReferenceSchema], default: [] },
    safety: { type: String, default: null, maxlength: 1000 },
    ...timestampFields,
  },
  baseSchemaOptions,
);

aiMessageSchema.index({ conversationId: 1, createdAt: 1 });

export type AIMessageDoc = InferSchemaType<typeof aiMessageSchema>;
export const AIMessage = model('AIMessage', aiMessageSchema);

const professionalVerificationSchema = new Schema(
  {
    professionalId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    businessPhotoKeys: { type: [String], default: [] },
    proofDocumentKey: { type: String, default: null },
    proofDocumentName: { type: String, default: null },
    proofDocumentMimeType: { type: String, default: null },
    proofDocumentSize: { type: Number, default: 0 },
    status: {
      type: String,
      enum: Object.values(PROFESSIONAL_VERIFICATION_STATUSES),
      default: PROFESSIONAL_VERIFICATION_STATUSES.NOT_SUBMITTED,
      index: true,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null, maxlength: 1000 },
    submittedAt: { type: Date, default: null },
    ...timestampFields,
  },
  baseSchemaOptions,
);

professionalVerificationSchema.index({ status: 1, submittedAt: -1 });

export type ProfessionalVerificationDoc = InferSchemaType<
  typeof professionalVerificationSchema
>;
export const ProfessionalVerification = model(
  'ProfessionalVerification',
  professionalVerificationSchema,
);
