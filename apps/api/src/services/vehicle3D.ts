import fs from 'node:fs';
import path from 'node:path';
import {
  VEHICLE_3D_OWNER_DECISIONS,
  VEHICLE_3D_STATUSES,
  type Vehicle3DOwnerDecision,
} from '@skillfinder/shared';
import { env } from '../config/env';
import { Vehicle, Vehicle3DModel } from '../models';
import { ApiError } from '../utils/errors';
import { vehicleMediaPath } from '../utils/signedAssets';
import {
  loadOwnedVehicle,
  requiredViewsComplete,
  vehiclePhotos,
} from './garage';
import { tintGlbWithVehicleColor } from './glbColor';
import { privateDir } from './storage';
import {
  createCustomVehicle3DJob,
  fetchCustomVehicle3DJob,
  generateFreeVehicleModel,
  maxVehicleModelBytes,
  vehicle3DProviderName,
  vehicle3DProviderReady,
  type Vehicle3DJobState,
  type Vehicle3DPhoto,
} from './vehicle3DProvider';

const PROVIDER_NONE = 'not_configured';
const PREVIEW_MAX_BYTES = 15 * 1024 * 1024;

/** Trabajos gratuitos que siguen vivos en memoria, por vehiculo. */
const runningFreeJobs = new Set<string>();

/**
 * URL absoluta y firmada para que un proveedor propio pueda descargar cada
 * foto. `API_BASE_URL` debe ser alcanzable desde el proveedor.
 */
const providerMediaUrl = (mediaId: string): string => {
  const origin = env.API_BASE_URL.replace(/\/api\/?$/, '');
  return `${origin}/api${vehicleMediaPath(mediaId)}`;
};

const notConfiguredMessage =
  'La reconstruccion 3D no esta configurada. Para usar el proveedor gratuito configura VEHICLE_3D_PROVIDER=hunyuan3d y reinicia la API. No se genero ningun modelo simulado.';

const retentionUntil = (): Date =>
  new Date(Date.now() + env.VEHICLE_3D_RETENTION_DAYS * 24 * 60 * 60 * 1000);

const processingMessage = (): string =>
  env.VEHICLE_3D_PROVIDER === 'hunyuan3d'
    ? 'Generando el modelo 3D con el proveedor gratuito. Puede tardar uno o dos minutos; esta vista se actualiza automaticamente.'
    : 'El proveedor 3D esta procesando las fotografias. El modelo aparecera cuando este listo.';

const toProviderPhoto = (photo: {
  _id: unknown;
  storageKey: string;
  view: string;
  mimeType?: string | null;
}): Vehicle3DPhoto => ({
  id: String(photo._id),
  key: photo.storageKey,
  url: providerMediaUrl(String(photo._id)),
  view: photo.view,
  mimeType: photo.mimeType ?? null,
});

const safePrivatePath = (filename: string): string => {
  const resolved = path.resolve(privateDir, filename);
  if (!resolved.startsWith(path.resolve(privateDir))) {
    throw new Error('Ruta de almacenamiento invalida.');
  }
  return resolved;
};

const writeModelFile = async (
  vehicleId: string,
  buffer: Buffer,
  extension: 'glb' | 'gltf',
): Promise<string> => {
  const filename = `vehicle-3d-${vehicleId}.${extension}`;
  await fs.promises.writeFile(safePrivatePath(filename), buffer);
  return filename;
};

const downloadToPrivate = async (
  url: string,
  filename: string,
  maxBytes: number,
  transform?: (buffer: Buffer) => Buffer,
): Promise<string> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) {
    throw new Error(`La descarga del proveedor 3D respondio ${response.status}.`);
  }
  const declaredLength = Number(response.headers.get('content-length') ?? 0);
  if (declaredLength > maxBytes) {
    throw new Error('El archivo del proveedor 3D supera el tamano permitido.');
  }
  const received = Buffer.from(await response.arrayBuffer());
  if (received.length === 0 || received.length > maxBytes) {
    throw new Error('El archivo del proveedor 3D esta vacio o es demasiado grande.');
  }
  const buffer = transform ? transform(received) : received;
  await fs.promises.writeFile(safePrivatePath(filename), buffer);
  return filename;
};

const persistProviderAssets = async (
  vehicleId: string,
  job: Vehicle3DJobState,
  vehicleColor?: string | null,
): Promise<{ modelKey: string | null; previewKey: string | null }> => {
  let modelKey: string | null = null;
  let previewKey: string | null = null;
  if (job.modelUrl) {
    modelKey = await downloadToPrivate(
      job.modelUrl,
      `vehicle-3d-${vehicleId}.${job.format}`,
      maxVehicleModelBytes,
      (buffer) => tintGlbWithVehicleColor(buffer, vehicleColor),
    );
  }
  if (job.previewUrl) {
    try {
      previewKey = await downloadToPrivate(
        job.previewUrl,
        `vehicle-3d-${vehicleId}-preview.png`,
        PREVIEW_MAX_BYTES,
      );
    } catch {
      previewKey = null;
    }
  }
  return { modelKey, previewKey };
};

const runFreeJob = (
  vehicleId: string,
  photos: Vehicle3DPhoto[],
  vehicleColor?: string | null,
): void => {
  runningFreeJobs.add(vehicleId);
  void (async () => {
    const startedAt = Date.now();
    try {
      const buffer = await generateFreeVehicleModel(photos);
      const tinted = tintGlbWithVehicleColor(buffer, vehicleColor);
      const modelKey = await writeModelFile(vehicleId, tinted, 'glb');
      const elapsed = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      await Vehicle3DModel.findOneAndUpdate(
        { vehicleId },
        {
          $set: {
            provider: 'hunyuan3d',
            providerConfigured: true,
            providerJobId: null,
            status: VEHICLE_3D_STATUSES.READY,
            modelStorageKey: modelKey,
            previewStorageKey: null,
            externalModelUrl: null,
            externalPreviewUrl: null,
            format: 'glb',
            message: `Modelo 3D generado por el proveedor gratuito en ${elapsed} s.`,
            retentionUntil: retentionUntil(),
          },
        },
      );
    } catch (error) {
      await Vehicle3DModel.findOneAndUpdate(
        { vehicleId },
        {
          $set: {
            status: VEHICLE_3D_STATUSES.FAILED,
            message: `No se pudo generar el modelo 3D gratuito: ${
              (error as Error).message
            }`.slice(0, 500),
          },
        },
      );
    } finally {
      runningFreeJobs.delete(vehicleId);
    }
  })();
};

export const isFreeVehicleJobRunning = (vehicleId: string): boolean =>
  runningFreeJobs.has(vehicleId);

export const getOrCreateVehicleModel = async (vehicleId: string) => {
  const existing = await Vehicle3DModel.findOne({ vehicleId });
  if (existing) return existing;
  return Vehicle3DModel.create({
    vehicleId,
    provider: PROVIDER_NONE,
    providerConfigured: false,
    status: VEHICLE_3D_STATUSES.PENDING,
    attemptCount: 0,
    message: notConfiguredMessage,
  });
};

export const requestVehicleModel = async (
  ownerId: string,
  vehicleId: string,
  options: { consentAccepted?: boolean } = {},
) => {
  const vehicle = await loadOwnedVehicle(ownerId, vehicleId);
  if (!options.consentAccepted) {
    throw ApiError.unprocessable(
      'Debes confirmar que autorizas el envio de las fotografias a un proveedor externo de reconstruccion 3D antes de solicitar el modelo.',
    );
  }

  const photos = await vehiclePhotos(String(vehicle._id));
  if (!requiredViewsComplete(photos)) {
    throw ApiError.unprocessable(
      'Completa las cuatro vistas obligatorias (frente, derecha, parte trasera e izquierda) antes de solicitar el modelo 3D.',
    );
  }

  const acceptedAt = new Date();

  if (!vehicle3DProviderReady()) {
    return Vehicle3DModel.findOneAndUpdate(
      { vehicleId: vehicle._id },
      {
        $set: {
          provider: PROVIDER_NONE,
          providerConfigured: false,
          providerJobId: null,
          status: VEHICLE_3D_STATUSES.PENDING,
          message: notConfiguredMessage,
          consentAcceptedAt: acceptedAt,
          requestedAt: acceptedAt,
          ownerConfirmedAt: null,
          ownerRejectedAt: null,
          ownerNote: null,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  const existing = await Vehicle3DModel.findOne({ vehicleId: vehicle._id });
  if (existing?.status === VEHICLE_3D_STATUSES.PROCESSING) {
    throw ApiError.conflict(
      'Ya hay una reconstruccion 3D en curso para este vehiculo. Espera a que termine antes de solicitar otra.',
    );
  }
  if ((existing?.attemptCount ?? 0) >= env.VEHICLE_3D_MAX_ATTEMPTS) {
    throw ApiError.unprocessable(
      `Alcanzaste el limite de ${env.VEHICLE_3D_MAX_ATTEMPTS} intentos de reconstruccion 3D para este vehiculo. Contacta a soporte si necesitas otro intento.`,
    );
  }

  const provider = vehicle3DProviderName();
  const providerPhotos = photos.map(toProviderPhoto);

  const processing = await Vehicle3DModel.findOneAndUpdate(
    { vehicleId: vehicle._id },
    {
      $set: {
        provider,
        providerConfigured: true,
        providerJobId: null,
        status: VEHICLE_3D_STATUSES.PROCESSING,
        message: processingMessage(),
        modelStorageKey: null,
        previewStorageKey: null,
        externalModelUrl: null,
        externalPreviewUrl: null,
        format: 'glb',
        consentAcceptedAt: acceptedAt,
        requestedAt: acceptedAt,
        lastAttemptAt: acceptedAt,
        retentionUntil: null,
        ownerConfirmedAt: null,
        ownerRejectedAt: null,
        ownerNote: null,
      },
      $inc: { attemptCount: 1 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  if (provider === 'hunyuan3d') {
    runFreeJob(String(vehicle._id), providerPhotos, vehicle.color);
    return processing;
  }

  try {
    const job = await createCustomVehicle3DJob(providerPhotos);
    processing.providerJobId = job.jobId;
    await processing.save();
    return processing;
  } catch (error) {
    return Vehicle3DModel.findByIdAndUpdate(
      processing._id,
      {
        $set: {
          status: VEHICLE_3D_STATUSES.FAILED,
          message: `No se pudo contactar al proveedor 3D: ${
            (error as Error).message
          }`.slice(0, 500),
        },
      },
      { new: true },
    );
  }
};

/**
 * Sincroniza el estado de un trabajo 3D ya iniciado. Para el proveedor gratuito
 * el trabajo corre en segundo plano; para proveedores propios se consulta el
 * estado del trabajo remoto. Nunca fabrica un modelo local.
 */
export const syncVehicleModel = async (vehicleId: string) => {
  const model = await Vehicle3DModel.findOne({ vehicleId });
  if (!model) return null;
  if (model.status !== VEHICLE_3D_STATUSES.PROCESSING) return model;

  if (env.VEHICLE_3D_PROVIDER === 'hunyuan3d') {
    if (runningFreeJobs.has(vehicleId)) return model;
    const startedAt = model.lastAttemptAt
      ? new Date(model.lastAttemptAt).getTime()
      : 0;
    if (Date.now() - startedAt > env.VEHICLE_3D_TIMEOUT_MS + 60_000) {
      model.status = VEHICLE_3D_STATUSES.FAILED;
      model.message =
        'La generacion 3D se interrumpio (la API se reinicio o el proveedor no respondio). Vuelve a solicitar el modelo.';
      await model.save();
    }
    return model;
  }

  if (!vehicle3DProviderReady() || !model.providerJobId) return model;

  try {
    const job = await fetchCustomVehicle3DJob(model.providerJobId);

    if (job.status === 'ready' && job.modelUrl) {
      let modelKey: string | null = null;
      let previewKey: string | null = null;
      try {
        const vehicle = await Vehicle.findById(vehicleId)
          .select('color')
          .lean();
        const stored = await persistProviderAssets(
          vehicleId,
          job,
          vehicle?.color ?? null,
        );
        modelKey = stored.modelKey;
        previewKey = stored.previewKey;
      } catch {
        // Si la descarga falla, conservamos el enlace temporal del proveedor.
      }
      model.status = VEHICLE_3D_STATUSES.READY;
      model.modelStorageKey = modelKey;
      model.previewStorageKey = previewKey;
      model.externalModelUrl = job.modelUrl;
      model.externalPreviewUrl = job.previewUrl ?? null;
      model.format = job.format;
      model.message = modelKey
        ? 'Modelo 3D generado por el proveedor externo.'
        : 'Modelo 3D generado por el proveedor externo. No se pudo guardar una copia local: el enlace puede expirar.';
      model.retentionUntil = retentionUntil();
    } else if (job.status === 'failed') {
      model.status = VEHICLE_3D_STATUSES.FAILED;
      model.message =
        job.message ?? 'El proveedor no pudo generar el modelo.';
    } else if (job.message) {
      model.message = job.message;
    }
    await model.save();
    return model;
  } catch {
    return model;
  }
};

/**
 * El propietario confirma o rechaza el resultado 3D. Esto no borra el modelo:
 * deja registro de que la persona reviso el resultado antes de usarlo.
 */
export const confirmVehicleModelResult = async (input: {
  ownerId: string;
  vehicleId: string;
  decision: Vehicle3DOwnerDecision;
  note?: string;
}) => {
  const vehicle = await loadOwnedVehicle(input.ownerId, input.vehicleId);
  const model = await Vehicle3DModel.findOne({ vehicleId: vehicle._id });
  if (!model) throw ApiError.notFound('El modelo 3D no existe.');
  if (model.status !== VEHICLE_3D_STATUSES.READY) {
    throw ApiError.unprocessable(
      'Solo puedes revisar un modelo 3D cuando el proveedor ya lo genero.',
    );
  }

  const confirmed = input.decision === VEHICLE_3D_OWNER_DECISIONS.CONFIRMED;
  model.ownerConfirmedAt = confirmed ? new Date() : null;
  model.ownerRejectedAt = confirmed ? null : new Date();
  model.ownerNote = input.note?.trim().slice(0, 500) ?? null;
  await model.save();
  return model;
};

export const vehicleModelStorageKey = (model: {
  modelStorageKey?: string | null;
  externalModelUrl?: string | null;
}): string | null => model.modelStorageKey ?? null;

export const vehiclePreviewStorageKey = (model: {
  previewStorageKey?: string | null;
  externalPreviewUrl?: string | null;
}): string | null => model.previewStorageKey ?? null;
