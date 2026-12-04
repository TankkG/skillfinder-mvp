import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Request } from 'express';
import multer from 'multer';
import { env } from '../config/env';
import { ApiError } from '../utils/errors';

export const publicDir = path.join(env.uploadDir, 'public');
export const privateDir = path.join(env.uploadDir, 'private');

export const ensureUploadDirs = (): void => {
  fs.mkdirSync(publicDir, { recursive: true });
  fs.mkdirSync(privateDir, { recursive: true });
};

ensureUploadDirs();

const extensionFor = (mimetype: string): string => {
  switch (mimetype) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'application/pdf':
      return '.pdf';
    default:
      return '';
  }
};

const allowedImageMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];

const sniffImageMime = (buffer: Buffer): string | null => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
};

/**
 * Verifica la firma real del archivo y no solo el MIME declarado por el
 * navegador. Borra el archivo si no es una imagen permitida.
 */
export const assertUploadedImage = async (file: {
  path: string;
  filename: string;
  mimetype: string;
}): Promise<void> => {
  let buffer: Buffer;
  try {
    const handle = await fs.promises.open(file.path, 'r');
    try {
      const stat = await handle.stat();
      const length = Math.min(stat.size, 64);
      buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, 0);
    } finally {
      await handle.close();
    }
  } catch {
    throw ApiError.badRequest('No se pudo leer la imagen recibida.');
  }
  const detected = sniffImageMime(buffer);
  if (!detected) {
    await removePrivateFile(file.filename);
    throw ApiError.badRequest(
      'El archivo no es una imagen JPEG, PNG o WebP valida.',
    );
  }
  if (!allowedImageMimeTypes.includes(file.mimetype)) {
    await removePrivateFile(file.filename);
    throw ApiError.badRequest(
      'Formato no permitido. Utiliza imagenes JPEG, PNG o WebP.',
    );
  }
  if (detected !== file.mimetype) {
    await removePrivateFile(file.filename);
    throw ApiError.badRequest(
      'El contenido de la imagen no coincide con el formato declarado.',
    );
  }
};

export const removePrivateFile = async (filename: string): Promise<void> => {
  if (!filename) return;
  const resolved = path.resolve(privateDir, filename);
  if (!resolved.startsWith(path.resolve(privateDir))) return;
  await fs.promises.rm(resolved, { force: true }).catch(() => undefined);
};


const buildStorage = (destination: string) =>
  multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destination),
    filename: (_req, file, cb) => {
      const ext = extensionFor(file.mimetype);
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

const imageFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  if (!allowedImageMimeTypes.includes(file.mimetype)) {
    cb(
      ApiError.badRequest(
        'Formato no permitido. Utiliza imagenes JPEG, PNG o WebP.',
      ),
    );
    return;
  }
  cb(null, true);
};

const documentFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  if (
    ![
      'image/jpeg',
      'image/png',
      'application/pdf',
    ].includes(file.mimetype)
  ) {
    cb(
      ApiError.badRequest(
        'Formato no permitido. Utiliza JPEG, PNG o PDF para documentos.',
      ),
    );
    return;
  }
  cb(null, true);
};

export const uploadPublicImage = multer({
  storage: buildStorage(publicDir),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFilter,
});

export const uploadPrivateDocument = multer({
  storage: buildStorage(privateDir),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: documentFilter,
});

export const uploadPrivateImage = multer({
  storage: buildStorage(privateDir),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: imageFilter,
});

export const publicUrlFor = (filename: string): string =>
  `/uploads/public/${filename}`;

export const resolvePrivateFile = (storageReference: string): string => {
  const resolved = path.resolve(privateDir, storageReference);
  if (!resolved.startsWith(path.resolve(privateDir))) {
    throw ApiError.forbidden('Referencia de archivo invalida.');
  }
  if (!fs.existsSync(resolved)) {
    throw ApiError.notFound('El archivo no existe.');
  }
  return resolved;
};

export const clientIp = (req: Request): string | undefined => req.ip;
