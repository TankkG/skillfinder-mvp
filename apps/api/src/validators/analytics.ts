import { z } from 'zod';

export const demandForecastQuerySchema = z.object({
  source: z.enum(['auto', 'bookings', 'manual']).default('auto'),
  basis: z.enum(['service', 'request']).default('service'),
  months: z.coerce.number().int().min(3).max(36).default(12),
  horizon: z.coerce.number().int().min(1).max(12).default(3),
});

export const demandDemoSeriesSchema = z.object({
  months: z.coerce.number().int().min(3).max(36).default(12),
});

export const demandObservationSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'El mes debe tener el formato YYYY-MM.'),
  categoryCode: z.enum(['MEC', 'CHA', 'GOM', 'ELA']),
  requests: z.coerce.number().int().min(0).max(1_000_000),
  source: z.enum(['MANUAL', 'IMPORTED', 'DEMO']).default('MANUAL'),
  note: z.string().trim().max(500).optional(),
});

export const demandObservationListQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(120).default(36),
});
