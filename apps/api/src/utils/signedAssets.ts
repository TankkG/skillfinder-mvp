import crypto from 'node:crypto';
import type { Request } from 'express';
import { env } from '../config/env';
import { ApiError } from './errors';

type AssetKind = 'vehicle_media' | 'vehicle_model' | 'vehicle_preview' | 'verification_proof' | 'verification_photo';

interface AssetPayload {
  k: AssetKind;
  id: string;
  exp: number;
}

const secret = (): string => `${env.JWT_ACCESS_SECRET}:signed-assets`;

const encode = (value: string): string =>
  Buffer.from(value, 'utf8').toString('base64url');

const decode = (value: string): string =>
  Buffer.from(value, 'base64url').toString('utf8');

const sign = (payload: string): string =>
  crypto.createHmac('sha256', secret()).update(payload).digest('base64url');

export const createAssetToken = (
  kind: AssetKind,
  id: string,
  ttlSeconds = env.ASSET_URL_TTL_SECONDS,
): string => {
  const payload: AssetPayload = {
    k: kind,
    id,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = encode(JSON.stringify(payload));
  return `${encoded}.${sign(encoded)}`;
};

export const verifyAssetToken = (
  kind: AssetKind,
  id: string,
  token?: string,
): void => {
  if (!token) throw ApiError.forbidden('Falta el token del archivo.');
  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) {
    throw ApiError.forbidden('Token de archivo invalido.');
  }
  const expected = sign(encoded);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw ApiError.forbidden('Token de archivo invalido.');
  }
  let payload: AssetPayload;
  try {
    payload = JSON.parse(decode(encoded)) as AssetPayload;
  } catch {
    throw ApiError.forbidden('Token de archivo invalido.');
  }
  if (payload.k !== kind || payload.id !== id) {
    throw ApiError.forbidden('El token no corresponde al archivo solicitado.');
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw ApiError.forbidden('El enlace del archivo expiro. Recarga la pagina.');
  }
};

export const apiBaseFromRequest = (req: Request): string => {
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
  const protocol = forwardedProto || req.protocol || 'http';
  const host = forwardedHost || req.get('host') || 'localhost:3000';
  return `${protocol}://${host}/api`;
};

export const absoluteAssetUrl = (req: Request, path: string): string =>
  `${apiBaseFromRequest(req)}${path.startsWith('/') ? path : `/${path}`}`;

export const vehicleMediaPath = (mediaId: string): string => {
  const token = createAssetToken('vehicle_media', mediaId);
  return `/vehicles/media/${mediaId}?token=${encodeURIComponent(token)}`;
};

export const vehicleModelPath = (vehicleId: string): string => {
  const token = createAssetToken('vehicle_model', vehicleId);
  return `/vehicles/${vehicleId}/3d-model/file?token=${encodeURIComponent(token)}`;
};

export const vehiclePreviewPath = (vehicleId: string): string => {
  const token = createAssetToken('vehicle_preview', vehicleId);
  return `/vehicles/${vehicleId}/3d-model/preview?token=${encodeURIComponent(token)}`;
};

export const verificationProofPath = (verificationId: string): string => {
  const token = createAssetToken('verification_proof', verificationId);
  return `/professional-verifications/${verificationId}/proof?token=${encodeURIComponent(token)}`;
};

export const verificationPhotoPath = (
  verificationId: string,
  index: number,
): string => {
  const token = createAssetToken('verification_photo', `${verificationId}:${index}`);
  return `/professional-verifications/${verificationId}/photos/${index}?token=${encodeURIComponent(token)}`;
};
