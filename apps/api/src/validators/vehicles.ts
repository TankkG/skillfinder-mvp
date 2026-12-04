import { z } from 'zod';
import { DateTime } from 'luxon';
import { objectId, paginationSchema } from './common';

export const vehicleTypeSchema = z.enum(['car', 'motorcycle']);

export const vehicleStatusSchema = z.enum(['active', 'archived', 'sold']);

export const vehiclePhotoViewSchema = z.enum([
  'front',
  'right',
  'rear',
  'left',
  'front_left',
  'front_right',
  'rear_left',
  'rear_right',
  'roof',
  'interior',
  'detail',
  'plate',
]);

export const maintenanceTypeSchema = z.enum([
  'oil_change',
  'oil_filter',
  'air_filter',
  'fuel_filter',
  'brakes',
  'tires',
  'battery',
  'electrical',
  'spark_plugs',
  'coolant',
  'brake_fluid',
  'engine',
  'transmission',
  'suspension',
  'bodywork',
  'diagnosis',
  'general',
  'other',
]);

const maintenanceDateSchema = z
  .string()
  .trim()
  .min(8)
  .max(40)
  .refine((value) => DateTime.fromISO(value).isValid, {
    message: 'Se espera una fecha ISO valida (YYYY-MM-DD).',
  });

const productSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().max(120).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  specification: z.string().trim().max(120).nullable().optional(),
  quantity: z.string().trim().max(80).nullable().optional(),
});

const partSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().max(120).nullable().optional(),
  reference: z.string().trim().max(120).nullable().optional(),
  quantity: z.string().trim().max(80).nullable().optional(),
});

export const createVehicleSchema = z.object({
  type: vehicleTypeSchema,
  make: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  year: z.coerce.number().int().min(1900).max(2200).nullable().optional(),
  variant: z.string().trim().max(120).nullable().optional(),
  color: z.string().trim().max(60).nullable().optional(),
  plate: z.string().trim().min(3).max(20).nullable().optional(),
  currentMileage: z.coerce.number().int().min(0).nullable().optional(),
  mileageUnit: z.enum(['km', 'mi']).optional(),
  fuelType: z.string().trim().max(40).nullable().optional(),
  engine: z.string().trim().max(80).nullable().optional(),
  displacementCc: z.coerce.number().int().min(0).nullable().optional(),
  vin: z.string().trim().max(40).nullable().optional(),
});

export const updateVehicleSchema = createVehicleSchema
  .partial()
  .extend({ status: vehicleStatusSchema.optional() })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'No se enviaron cambios.',
  });

export const updateMileageSchema = z.object({
  mileage: z.coerce.number().int().min(0).max(5_000_000),
  allowLowerMileage: z.boolean().optional().default(false),
});

export const setPlateSchema = z.object({
  plate: z.string().trim().min(3).max(20),
  visibleInPublic: z.boolean().optional().default(false),
});

export const uploadVehiclePhotoSchema = z.object({
  view: vehiclePhotoViewSchema,
  purpose: z.enum(['vehicle', 'plate', 'maintenance']).optional().default('vehicle'),
});

export const maintenanceBodySchema = z.object({
  type: maintenanceTypeSchema,
  description: z.string().trim().min(3).max(2000),
  performedAt: maintenanceDateSchema,
  mileageAtService: z.coerce.number().int().min(0).max(5_000_000).nullable().optional(),
  products: z.array(productSchema).max(30).optional().default([]),
  parts: z.array(partSchema).max(30).optional().default([]),
  nextIntervalKm: z.coerce.number().int().min(1).max(1_000_000).nullable().optional(),
  nextIntervalMonths: z.coerce.number().int().min(1).max(120).nullable().optional(),
  allowLowerMileage: z.boolean().optional().default(false),
});

export const updateMaintenanceSchema = maintenanceBodySchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'No se enviaron cambios.',
  });

export const rejectProposalSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const listMaintenanceQuerySchema = paginationSchema.extend({
  includePending: z
    .enum(['true', 'false'])
    .optional()
    .default('false'),
});

export const vehicleIdParamsSchema = z.object({ id: objectId });

export const vehicleMediaParamsSchema = z.object({ mediaId: objectId });

export const maintenanceRecordParamsSchema = z.object({ recordId: objectId });

export const recommendationParamsSchema = z.object({ recommendationId: objectId });

export const createConversationSchema = z.object({
  title: z.string().trim().max(160).optional(),
});

export const assistantMessageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
});

export const updateAssistantDraftSchema = z
  .object({
    type: maintenanceTypeSchema.optional(),
    description: z.string().trim().min(3).max(500).optional(),
    performedAt: maintenanceDateSchema.optional(),
    mileageAtService: z.coerce
      .number()
      .int()
      .min(0)
      .max(5_000_000)
      .nullable()
      .optional(),
    products: z.array(productSchema).max(30).optional(),
    parts: z.array(partSchema).max(30).optional(),
    nextIntervalKm: z.coerce
      .number()
      .int()
      .min(1)
      .max(1_000_000)
      .nullable()
      .optional(),
    nextIntervalMonths: z.coerce
      .number()
      .int()
      .min(1)
      .max(120)
      .nullable()
      .optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'No se enviaron cambios al borrador.',
  });

export const requestVehicle3DSchema = z.object({
  consent: z.literal(true),
});

export const confirmVehicle3DSchema = z.object({
  decision: z.enum(['confirmed', 'rejected']),
  note: z.string().trim().max(500).optional(),
});

export const conversationIdParamsSchema = z.object({ conversationId: objectId });

export const assistantMessageParamsSchema = z.object({ messageId: objectId });
