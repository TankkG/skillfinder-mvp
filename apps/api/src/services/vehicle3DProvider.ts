import fs from 'node:fs';
import { env } from '../config/env';
import { resolvePrivateFile } from './storage';

/**
 * Proveedores de reconstruccion 3D.
 *
 * - `hunyuan3d`: gratuito, sin tarjeta ni API key. Usa un Space publico de
 *   Hugging Face (Tencent Hunyuan3D 2mv) que recibe de 1 a 4 vistas y devuelve
 *   un GLB. Requiere que las fotos se suban al Space.
 * - `custom`: contrato propio (`POST {URL}/reconstruct` + `GET {URL}/jobs/:id`).
 *
 * Ninguno de los dos simula resultados: si el proveedor falla, el modelo queda
 * en estado `failed` con el mensaje real del error.
 */

export const HUNYUAN3D_DEFAULT_URL = 'https://tencent-hunyuan3d-2mv.hf.space';
const HUNYUAN_ENDPOINT = 'shape_generation';
const GRADIO_CONFIG_TTL_MS = 10 * 60 * 1000;
const MAX_MODEL_BYTES = 120 * 1024 * 1024;

export interface Vehicle3DPhoto {
  id: string;
  key: string;
  url: string;
  view: string;
  mimeType?: string | null;
}

export interface Vehicle3DJobState {
  status: 'processing' | 'ready' | 'failed';
  jobId: string | null;
  modelUrl: string | null;
  previewUrl: string | null;
  format: 'glb' | 'gltf';
  message: string | null;
  progress: number | null;
}

interface GradioFileData {
  path: string;
  url?: string;
  meta?: { _type: string };
}

interface GradioEvent {
  event: string;
  data: string;
}

const trimmedBaseUrl = (): string => {
  const configured = env.VEHICLE_3D_API_URL.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (env.VEHICLE_3D_PROVIDER === 'hunyuan3d') return HUNYUAN3D_DEFAULT_URL;
  return '';
};

export const vehicle3DProviderName = (): string => env.VEHICLE_3D_PROVIDER;

export const vehicle3DProviderReady = (): boolean => {
  if (env.VEHICLE_3D_PROVIDER === 'none') return false;
  if (!trimmedBaseUrl()) return false;
  if (env.VEHICLE_3D_PROVIDER === 'custom') {
    return Boolean(env.VEHICLE_3D_API_KEY);
  }
  // Hunyuan3D es gratuito y publico: la API key es opcional (token de HF).
  return true;
};

const authHeaders = (): Record<string, string> =>
  env.VEHICLE_3D_API_KEY
    ? { Authorization: `Bearer ${env.VEHICLE_3D_API_KEY}` }
    : {};

const providerError = async (response: Response): Promise<Error> => {
  let detail = '';
  try {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as { message?: unknown; error?: unknown };
      const candidate =
        typeof parsed.message === 'string'
          ? parsed.message
          : typeof parsed.error === 'string'
            ? parsed.error
            : '';
      detail = candidate;
    } catch {
      detail = text;
    }
  } catch {
    detail = '';
  }
  if (response.status === 401 || response.status === 403) {
    return new Error(
      'El proveedor 3D rechazo la credencial. Revisa VEHICLE_3D_API_KEY o deja el proveedor gratuito sin key.',
    );
  }
  if (response.status === 402) {
    return new Error(
      'El proveedor 3D no tiene creditos disponibles. Usa VEHICLE_3D_PROVIDER=hunyuan3d para el proveedor gratuito.',
    );
  }
  if (response.status === 429) {
    return new Error(
      'El proveedor 3D alcanzo su limite de solicitudes. Intenta de nuevo en unos minutos.',
    );
  }
  if (response.status >= 500) {
    return new Error(
      'El proveedor 3D no esta disponible en este momento. Intenta de nuevo mas tarde.',
    );
  }
  return new Error(
    `El proveedor 3D respondio con estado ${response.status}${
      detail ? `: ${detail.slice(0, 300)}` : '.'
    }`,
  );
};

const friendlyGradioError = (message: string): Error => {
  const lower = message.toLowerCase();
  if (lower.includes('quota')) {
    return new Error(
      'El proveedor gratuito alcanzo su cuota temporal de GPU. Espera unos minutos y vuelve a intentarlo.',
    );
  }
  if (lower.includes('session not found') || lower.includes('session')) {
    return new Error(
      'La sesion con el proveedor gratuito expiro. Vuelve a solicitar el modelo.',
    );
  }
  if (lower.includes('text to 3d is disable')) {
    return new Error(
      'El Space configurado no admite reconstruccion por imagenes. Usa https://tencent-hunyuan3d-2mv.hf.space en VEHICLE_3D_API_URL.',
    );
  }
  if (lower.includes('provide at least one view')) {
    return new Error(
      'El proveedor 3D necesita al menos una vista del vehiculo. Agrega las fotos y vuelve a intentarlo.',
    );
  }
  return new Error(`El proveedor gratuito no pudo generar el modelo: ${message}`);
};

const readSseEvents = async (
  url: string,
  signal: AbortSignal,
): Promise<GradioEvent[]> => {
  const response = await fetch(url, {
    headers: { Accept: 'text/event-stream', ...authHeaders() },
    signal,
  });
  if (!response.ok) throw await providerError(response);
  if (!response.body) throw new Error('El proveedor 3D no devolvio un flujo de progreso.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const events: GradioEvent[] = [];
  let buffer = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');

      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const raw = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const parsed = parseSseEvent(raw);
        if (parsed) events.push(parsed);
        if (
          parsed &&
          (parsed.data.includes('process_completed') ||
            parsed.data.includes('close_stream'))
        ) {
          await reader.cancel().catch(() => undefined);
          return events;
        }
        boundary = buffer.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
  return events;
};

const parseSseEvent = (raw: string): GradioEvent | null => {
  if (!raw.trim()) return null;
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of raw.split('\n')) {
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
};

interface GradioConfigCacheEntry {
  fnIndex: number;
  expiresAt: number;
}

const gradioConfigCache = new Map<string, GradioConfigCacheEntry>();

const resolveGradioFnIndex = async (baseUrl: string): Promise<number> => {
  const cached = gradioConfigCache.get(baseUrl);
  if (cached && cached.expiresAt > Date.now()) return cached.fnIndex;

  const response = await fetch(`${baseUrl}/config`, {
    headers: authHeaders(),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw await providerError(response);

  const config = (await response.json()) as {
    dependencies?: Array<{ id?: number; api_name?: string | null }>;
  };
  const dependency = (config.dependencies ?? []).find(
    (item) => item.api_name === HUNYUAN_ENDPOINT,
  );
  if (!dependency || typeof dependency.id !== 'number') {
    throw new Error(
      `El proveedor gratuito no expone la funcion "${HUNYUAN_ENDPOINT}". Verifica VEHICLE_3D_API_URL.`,
    );
  }

  gradioConfigCache.set(baseUrl, {
    fnIndex: dependency.id,
    expiresAt: Date.now() + GRADIO_CONFIG_TTL_MS,
  });
  return dependency.id;
};

const uploadPhotoToGradio = async (
  baseUrl: string,
  photo: Vehicle3DPhoto,
): Promise<GradioFileData> => {
  const buffer = await fs.promises.readFile(resolvePrivateFile(photo.key));
  const mimeType = photo.mimeType || 'image/jpeg';
  const extension = mimeType.includes('png')
    ? '.png'
    : mimeType.includes('webp')
      ? '.webp'
      : '.jpg';

  const form = new FormData();
  form.append(
    'files',
    new Blob([new Uint8Array(buffer)], { type: mimeType }),
    `${photo.view}${extension}`,
  );

  const response = await fetch(`${baseUrl}/upload`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw await providerError(response);

  const payload = (await response.json()) as unknown;
  const first = Array.isArray(payload) ? payload[0] : payload;
  const path =
    typeof first === 'string'
      ? first
      : first && typeof first === 'object' && 'path' in first
        ? String((first as { path: unknown }).path)
        : '';
  if (!path) {
    throw new Error('El proveedor gratuito no confirmo la subida de las fotos.');
  }
  return { path, meta: { _type: 'gradio.FileData' } };
};

const photoForView = (
  photos: Vehicle3DPhoto[],
  ...views: string[]
): Vehicle3DPhoto | null => {
  for (const view of views) {
    const match = photos.find((photo) => photo.view === view);
    if (match) return match;
  }
  return null;
};

const isGradioFileData = (value: unknown): value is GradioFileData => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { url?: unknown; path?: unknown };
  return (
    typeof candidate.url === 'string' || typeof candidate.path === 'string'
  );
};

const extractModelUrl = (
  payload: {
    success?: boolean;
    output?: { error?: unknown; data?: unknown[] };
  },
  baseUrl: string,
): string => {
  if (payload.success === false || payload.output?.error) {
    const raw = payload.output?.error;
    const message =
      typeof raw === 'string'
        ? raw
        : raw && typeof raw === 'object' && 'message' in raw
          ? String((raw as { message: unknown }).message)
          : 'La generacion no devolvio un modelo.';
    throw friendlyGradioError(message);
  }

  const rawFile = payload.output?.data?.[0];
  const file = isGradioFileData(rawFile)
    ? rawFile
    : rawFile && typeof rawFile === 'object' && 'value' in rawFile
      ? (rawFile as { value?: unknown }).value
      : undefined;
  const validFile = isGradioFileData(file) ? file : null;
  if (!validFile?.url && !validFile?.path) {
    throw new Error('El proveedor gratuito termino sin devolver un archivo GLB.');
  }
  if (validFile.url) return validFile.url;
  return `${baseUrl}/file=${validFile.path}`;
};

/**
 * Ejecuta una reconstruccion completa en el Space gratuito y devuelve el GLB.
 * El proceso sube las fotos, espera el resultado y valida la firma del archivo.
 */
export const generateFreeVehicleModel = async (
  photos: Vehicle3DPhoto[],
): Promise<Buffer> => {
  const baseUrl = trimmedBaseUrl();
  if (!baseUrl) {
    throw new Error(
      'Configura VEHICLE_3D_API_URL (o usa VEHICLE_3D_PROVIDER=hunyuan3d) para la reconstruccion 3D.',
    );
  }

  const front = photoForView(photos, 'front');
  const back = photoForView(photos, 'rear', 'back');
  const left = photoForView(photos, 'left');
  const right = photoForView(photos, 'right');
  if (!front && !back && !left && !right) {
    throw new Error(
      'El proveedor 3D necesita al menos una vista del vehiculo. Agrega las fotos y vuelve a intentarlo.',
    );
  }

  const [frontFile, backFile, leftFile, rightFile] = await Promise.all([
    front ? uploadPhotoToGradio(baseUrl, front) : Promise.resolve(null),
    back ? uploadPhotoToGradio(baseUrl, back) : Promise.resolve(null),
    left ? uploadPhotoToGradio(baseUrl, left) : Promise.resolve(null),
    right ? uploadPhotoToGradio(baseUrl, right) : Promise.resolve(null),
  ]);

  const fnIndex = await resolveGradioFnIndex(baseUrl);
  const sessionHash = `skillfinder${Date.now()}${Math.random()
    .toString(36)
    .slice(2, 10)}`;

  const data = [
    '',
    null,
    frontFile,
    backFile,
    leftFile,
    rightFile,
    env.VEHICLE_3D_STEPS,
    5,
    1234,
    env.VEHICLE_3D_OCTREE_RESOLUTION,
    true,
    8000,
    true,
  ];

  const join = await fetch(`${baseUrl}/queue/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({
      data,
      event_data: null,
      fn_index: fnIndex,
      trigger_id: null,
      session_hash: sessionHash,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!join.ok) throw await providerError(join);

  const timeout = AbortSignal.timeout(env.VEHICLE_3D_TIMEOUT_MS);
  let events: GradioEvent[];
  try {
    events = await readSseEvents(
      `${baseUrl}/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,
      timeout,
    );
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error(
        'El proveedor gratuito tardo demasiado. Puede haber cola de espera; intenta de nuevo en unos minutos.',
      );
    }
    throw error;
  }

  const completed = [...events]
    .reverse()
    .find((event) => event.data.includes('process_completed'));
  if (!completed) {
    throw new Error(
      'El proveedor gratuito cerro la conexion antes de terminar. Intenta de nuevo.',
    );
  }

  let payload: {
    success?: boolean;
    output?: { error?: unknown; data?: unknown[] };
  };
  try {
    payload = JSON.parse(completed.data) as typeof payload;
  } catch {
    throw new Error('El proveedor gratuito devolvio una respuesta ilegible.');
  }

  const modelUrl = extractModelUrl(payload, baseUrl);
  if (!modelUrl) {
    throw new Error('El proveedor gratuito no devolvio una URL de descarga.');
  }

  const download = await fetch(modelUrl, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!download.ok) throw await providerError(download);

  const buffer = Buffer.from(await download.arrayBuffer());
  if (buffer.length === 0 || buffer.length > MAX_MODEL_BYTES) {
    throw new Error('El modelo 3D devuelto esta vacio o supera el tamano permitido.');
  }
  if (buffer.subarray(0, 4).toString('ascii') !== 'glTF') {
    throw new Error('El proveedor devolvio un archivo que no es un GLB valido.');
  }
  return buffer;
};

/**
 * Contrato para proveedores propios (`VEHICLE_3D_PROVIDER=custom`).
 */
export const createCustomVehicle3DJob = async (
  photos: Vehicle3DPhoto[],
): Promise<{ jobId: string; message: string | null }> => {
  const baseUrl = trimmedBaseUrl();
  const response = await fetch(`${baseUrl}/reconstruct`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.VEHICLE_3D_API_KEY}`,
    },
    body: JSON.stringify({
      images: photos.map((photo) => ({
        id: photo.id,
        key: photo.key,
        url: photo.url,
        view: photo.view,
        mimeType: photo.mimeType ?? null,
      })),
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw await providerError(response);

  const payload = (await response.json()) as { jobId?: string };
  if (!payload.jobId) {
    throw new Error('El proveedor 3D no devolvio un identificador de trabajo.');
  }
  return { jobId: payload.jobId, message: null };
};

export const fetchCustomVehicle3DJob = async (
  jobId: string,
): Promise<Vehicle3DJobState> => {
  const baseUrl = trimmedBaseUrl();
  const response = await fetch(`${baseUrl}/jobs/${encodeURIComponent(jobId)}`, {
    headers: { Authorization: `Bearer ${env.VEHICLE_3D_API_KEY}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw await providerError(response);

  const payload = (await response.json()) as {
    status?: string;
    modelUrl?: string;
    previewUrl?: string;
    format?: 'glb' | 'gltf';
    message?: string;
    progress?: number;
  };

  if (payload.status === 'ready' && payload.modelUrl) {
    return {
      status: 'ready',
      jobId,
      modelUrl: payload.modelUrl,
      previewUrl: payload.previewUrl ?? null,
      format: payload.format ?? 'glb',
      message: null,
      progress: 100,
    };
  }
  if (payload.status === 'failed') {
    return {
      status: 'failed',
      jobId,
      modelUrl: null,
      previewUrl: null,
      format: 'glb',
      message: payload.message ?? 'El proveedor no pudo generar el modelo.',
      progress: null,
    };
  }
  return {
    status: 'processing',
    jobId,
    modelUrl: null,
    previewUrl: null,
    format: 'glb',
    message: payload.message ?? null,
    progress:
      typeof payload.progress === 'number' ? Math.round(payload.progress) : null,
  };
};

export const maxVehicleModelBytes = MAX_MODEL_BYTES;
