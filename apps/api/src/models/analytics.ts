import { Schema, model, type InferSchemaType } from 'mongoose';
import { baseSchemaOptions, timestampFields } from './schemaHelpers';

/**
 * Serie historica de demanda administrada manualmente por el administrador.
 *
 * Complementa a las reservas reales: permite cargar/importar el historial de
 * solicitudes por mes y categoria cuando la plataforma todavia no acumula
 * suficientes meses de reservas propias. Nunca se usa para inventar reservas:
 * la fuente se informa siempre en la respuesta y en la interfaz.
 */
export const DEMAND_OBSERVATION_SOURCES = ['MANUAL', 'IMPORTED', 'DEMO'] as const;
export type DemandObservationSource =
  (typeof DEMAND_OBSERVATION_SOURCES)[number];

const demandObservationSchema = new Schema(
  {
    month: {
      type: String,
      required: true,
      match: /^\d{4}-(0[1-9]|1[0-2])$/,
      index: true,
    },
    categoryCode: {
      type: String,
      required: true,
      uppercase: true,
      enum: ['MEC', 'CHA', 'GOM', 'ELA'],
    },
    requests: { type: Number, required: true, min: 0, max: 1_000_000 },
    source: {
      type: String,
      enum: DEMAND_OBSERVATION_SOURCES,
      default: 'MANUAL',
      index: true,
    },
    note: { type: String, default: '', maxlength: 500 },
    ...timestampFields,
  },
  baseSchemaOptions,
);

demandObservationSchema.index(
  { month: 1, categoryCode: 1 },
  { unique: true },
);

export type DemandObservationDoc = InferSchemaType<
  typeof demandObservationSchema
>;
export const DemandObservation = model(
  'DemandObservation',
  demandObservationSchema,
);
