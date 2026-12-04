import {
  VEHICLE_TYPES,
  type VehicleIdentificationSuggestion,
  type VehicleType,
} from '@skillfinder/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { vehicleMediaPath } from '../utils/signedAssets';
import {
  loadOwnedVehicle,
  setIdentificationSuggestion,
  vehiclePhotos,
} from './garage';

const PROVIDER_TIMEOUT_MS = 30_000;

/**
 * URL absoluta y firmada para que un proveedor externo pueda descargar la foto
 * privada. `API_BASE_URL` debe ser alcanzable desde el proveedor (en produccion,
 * la URL publica de la API).
 */
const providerMediaUrl = (mediaId: string): string => {
  const origin = env.API_BASE_URL.replace(/\/api\/?$/, '');
  return `${origin}/api${vehicleMediaPath(mediaId)}`;
};

const confidenceValues = ['high', 'medium', 'low', 'unknown'] as const;
type Confidence = (typeof confidenceValues)[number];

const normalizeConfidence = (value: unknown): Confidence =>
  typeof value === 'string' &&
  confidenceValues.includes(value as Confidence)
    ? (value as Confidence)
    : 'unknown';

const textOrNull = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const yearOrNull = (value: unknown): number | null => {
  const parsed =
    typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return null;
  return parsed >= 1900 && parsed <= 2200 ? Math.trunc(parsed) : null;
};

const vehicleTypeOrNull = (value: unknown): VehicleType | null => {
  const normalized = String(value ?? '').toLowerCase();
  if (normalized === VEHICLE_TYPES.CAR || normalized === 'automovil' || normalized === 'auto') {
    return VEHICLE_TYPES.CAR;
  }
  if (
    normalized === VEHICLE_TYPES.MOTORCYCLE ||
    normalized === 'moto' ||
    normalized === 'motocicleta'
  ) {
    return VEHICLE_TYPES.MOTORCYCLE;
  }
  return null;
};

export const vehicleIdentificationConfigured = (): boolean =>
  env.VEHICLE_IDENTIFICATION_PROVIDER !== 'none' &&
  Boolean(env.VEHICLE_IDENTIFICATION_API_KEY) &&
  Boolean(env.VEHICLE_IDENTIFICATION_API_URL);

const notConfiguredMessage =
  'La identificacion automatica por fotografia no esta configurada. Completa los datos del vehiculo manualmente.';

/**
 * Sugiere marca/modelo a partir de las fotos ya cargadas. Nunca modifica el
 * vehiculo por si solo: el propietario debe aplicar la sugerencia.
 */
export const identifyVehicleFromPhotos = async (
  ownerId: string,
  vehicleId: string,
): Promise<VehicleIdentificationSuggestion> => {
  const vehicle = await loadOwnedVehicle(ownerId, vehicleId);
  const photos = await vehiclePhotos(String(vehicle._id));

  const persist = async (
    suggestion: VehicleIdentificationSuggestion,
  ): Promise<VehicleIdentificationSuggestion> => {
    await setIdentificationSuggestion(ownerId, String(vehicle._id), suggestion);
    return suggestion;
  };

  if (photos.length === 0) {
    return persist({
      available: false,
      confidence: 'unknown',
      notes:
        'Sube al menos una fotografia del vehiculo antes de pedir una identificacion automatica.',
      providerConfigured: vehicleIdentificationConfigured(),
    });
  }

  if (!vehicleIdentificationConfigured()) {
    return persist({
      available: false,
      confidence: 'unknown',
      notes: notConfiguredMessage,
      providerConfigured: false,
    });
  }

  try {
    const response = await fetch(
      `${env.VEHICLE_IDENTIFICATION_API_URL.replace(/\/$/, '')}/identify`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.VEHICLE_IDENTIFICATION_API_KEY}`,
        },
        body: JSON.stringify({
          vehicleId: String(vehicle._id),
          declared: {
            type: vehicle.type,
            make: vehicle.make,
            model: vehicle.model,
            year: vehicle.year ?? null,
            color: vehicle.color ?? null,
          },
          images: photos.map((photo) => ({
            id: String(photo._id),
            key: photo.storageKey,
            url: providerMediaUrl(String(photo._id)),
            view: photo.view,
            mimeType: photo.mimeType ?? null,
          })),
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      logger.warn('Proveedor de identificacion respondio con error', {
        status: response.status,
      });
      return persist({
        available: false,
        confidence: 'unknown',
        notes: `El proveedor de identificacion respondio con estado ${response.status}. Completa los datos manualmente.`,
        providerConfigured: true,
      });
    }

    const payload = (await response.json()) as {
      make?: unknown;
      model?: unknown;
      type?: unknown;
      color?: unknown;
      year?: unknown;
      confidence?: unknown;
      notes?: unknown;
    };
    const make = textOrNull(payload.make, 80);
    const model = textOrNull(payload.model, 120);
    const type = vehicleTypeOrNull(payload.type);
    const color = textOrNull(payload.color, 60);
    const year = yearOrNull(payload.year);
    const available = Boolean(make || model || type || color || year);

    return persist({
      available,
      make,
      model,
      type,
      color,
      year,
      confidence: available ? normalizeConfidence(payload.confidence) : 'unknown',
      notes:
        textOrNull(payload.notes, 500) ??
        (available
          ? 'Sugerencia generada por el proveedor. Revisa los datos antes de aplicarlos.'
          : 'El proveedor no pudo identificar el vehiculo con estas fotos.'),
      providerConfigured: true,
    });
  } catch (error) {
    logger.warn('Fallo el proveedor de identificacion', {
      error: (error as Error).message,
    });
    return persist({
      available: false,
      confidence: 'unknown',
      notes:
        'No se pudo contactar al proveedor de identificacion. Completa los datos manualmente.',
      providerConfigured: true,
    });
  }
};
