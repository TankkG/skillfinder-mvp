import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Prioriza el .env de la raiz para compartir una sola configuracion con Grafana.
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
// Si no existe el .env raiz, permite usar apps/api/.env como alternativa.
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  METRICS_PORT: z.coerce.number().int().positive().default(9100),
  METRICS_BIND_ADDRESS: z.string().ip().default('0.0.0.0'),
  GRAFANA_METRICS_REFRESH_MS: z.coerce.number().int().min(5000).default(30000),
  GRAFANA_MIN_DISTRICT_RECORDS: z.coerce.number().int().min(1).default(5),
  // Instancia de Grafana usada para embeber dashboards en el panel admin.
  GRAFANA_INTERNAL_URL: z.string().default('http://127.0.0.1:3002'),
  GRAFANA_PUBLIC_URL: z.string().default('http://localhost:3002'),
  GRAFANA_EMBED_ADMIN_USER: z.string().default('admin'),
  GRAFANA_EMBED_ADMIN_PASSWORD: z.string().default('admin'),
  API_BASE_URL: z.string().default('http://localhost:3000/api'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/skillfinder'),
  JWT_ACCESS_SECRET: z.string().min(8).default('dev-access-secret-change-me'),
  JWT_REFRESH_SECRET: z.string().min(8).default('dev-refresh-secret-change-me'),
  ACCESS_TOKEN_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default('30d'),
  WEB_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:8081,http://localhost:19006'),
  ADMIN_NAME: z.string().default('Administrador SkillFinder'),
  ADMIN_EMAIL: z.string().email().default('admin@skillfinder.bo'),
  ADMIN_PASSWORD: z.string().min(8).default('Admin12345!'),
  AUTO_APPROVE_PROFESSIONALS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  MAP_PROVIDER: z.string().default('openstreetmap'),
  MAP_API_KEY: z.string().optional().default(''),
  FILE_STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  FILE_STORAGE_BUCKET: z.string().optional().default(''),
  UPLOAD_DIR: z.string().default('uploads'),
  EMAIL_PROVIDER: z.string().default('console'),
  EMAIL_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('no-reply@skillfinder.bo'),
  PUSH_PROVIDER: z.string().default('console'),
  PUSH_CREDENTIALS: z.string().optional().default(''),
  DEFAULT_TIMEZONE: z.string().default('America/La_Paz'),
  PILOT_SERVICE_AREA_CODE: z.string().default('CBBA-D2'),
  PILOT_SERVICE_AREA_ID: z.string().optional().default(''),
  PILOT_ENFORCE_BOUNDARY: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  BOOKING_SLOT_MINUTES: z.coerce.number().int().positive().default(15),
  BOOKING_HOLD_MINUTES: z.coerce.number().int().positive().default(15),
  BOOKING_MIN_ADVANCE_MINUTES: z.coerce.number().int().min(0).default(60),
  BOOKING_MAX_FUTURE_DAYS: z.coerce.number().int().positive().default(60),
  SERVICE_BUFFER_MINUTES: z.coerce.number().int().min(0).default(0),
  EXPIRATION_JOB_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  ASSET_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  MAX_VEHICLE_PHOTOS: z.coerce.number().int().min(4).max(40).default(20),
  AI_PROVIDER: z.enum(['rules', 'openai_compatible']).default('rules'),
  AI_API_KEY: z.string().optional().default(''),
  AI_BASE_URL: z.string().optional().default(''),
  AI_MODEL: z.string().optional().default(''),
  WEB_SEARCH_PROVIDER: z.enum(['none', 'custom']).default('none'),
  WEB_SEARCH_API_KEY: z.string().optional().default(''),
  WEB_SEARCH_BASE_URL: z.string().optional().default(''),
  WEB_SEARCH_MAX_RESULTS: z.coerce.number().int().min(1).max(10).default(5),
  VEHICLE_3D_PROVIDER: z
    .enum(['none', 'custom', 'hunyuan3d'])
    .default('none'),
  VEHICLE_3D_API_KEY: z.string().optional().default(''),
  VEHICLE_3D_API_URL: z.string().optional().default(''),
  VEHICLE_3D_STEPS: z.coerce.number().int().min(1).max(100).default(10),
  VEHICLE_3D_OCTREE_RESOLUTION: z.coerce
    .number()
    .int()
    .min(16)
    .max(512)
    .default(256),
  VEHICLE_3D_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(30_000)
    .max(1_800_000)
    .default(300_000),
  VEHICLE_3D_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  VEHICLE_3D_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  VEHICLE_IDENTIFICATION_PROVIDER: z
    .enum(['none', 'custom'])
    .default('none'),
  VEHICLE_IDENTIFICATION_API_KEY: z.string().optional().default(''),
  VEHICLE_IDENTIFICATION_API_URL: z.string().optional().default(''),
  VEHICLE_PLATE_OCR_PROVIDER: z.enum(['none', 'custom']).default('none'),
  VEHICLE_PLATE_OCR_API_KEY: z.string().optional().default(''),
  VEHICLE_PLATE_OCR_API_URL: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error(
    'Configuracion de entorno invalida:',
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  allowedOrigins: parsed.data.WEB_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  uploadDir: path.isAbsolute(parsed.data.UPLOAD_DIR)
    ? parsed.data.UPLOAD_DIR
    : path.resolve(process.cwd(), parsed.data.UPLOAD_DIR),
};

export type Env = typeof env;
