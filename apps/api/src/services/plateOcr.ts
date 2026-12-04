import fs from 'node:fs/promises';
import type { PlateOcrResult } from '@skillfinder/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';

const PROVIDER_TIMEOUT_MS = 20_000;

const confidenceValues = ['high', 'medium', 'low', 'unknown'] as const;

type Confidence = (typeof confidenceValues)[number];

const normalizeConfidence = (value: unknown): Confidence =>
  typeof value === 'string' &&
  confidenceValues.includes(value as Confidence)
    ? (value as Confidence)
    : 'unknown';

export const normalizePlate = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const normalized = value
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 20);
  if (normalized.length < 3) return null;
  return normalized;
};

export const plateOcrConfigured = (): boolean =>
  env.VEHICLE_PLATE_OCR_PROVIDER !== 'none' &&
  Boolean(env.VEHICLE_PLATE_OCR_API_KEY) &&
  Boolean(env.VEHICLE_PLATE_OCR_API_URL);

export const notConfiguredPlateMessage =
  'La lectura automatica de placa no esta configurada. Puedes escribir la placa manualmente o pedir a un profesional que la verifique.';

/**
 * Envia la fotografia al proveedor OCR configurado. Sin proveedor devuelve un
 * estado explicito "no disponible" para que la interfaz nunca invente una
 * placa a partir de una imagen.
 */
export const readPlateFromImage = async (file: {
  path: string;
  mimetype: string;
}): Promise<PlateOcrResult> => {
  if (!plateOcrConfigured()) {
    return {
      available: false,
      plate: null,
      rawText: null,
      confidence: 'unknown',
      notes: notConfiguredPlateMessage,
      providerConfigured: false,
      photo: null,
    };
  }

  try {
    const image = await fs.readFile(file.path);
    const response = await fetch(
      `${env.VEHICLE_PLATE_OCR_API_URL.replace(/\/$/, '')}/ocr/plate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.VEHICLE_PLATE_OCR_API_KEY}`,
        },
        body: JSON.stringify({
          image: {
            data: image.toString('base64'),
            mimeType: file.mimetype,
          },
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      logger.warn('Proveedor OCR de placa respondio con error', {
        status: response.status,
      });
      return {
        available: false,
        plate: null,
        rawText: null,
        confidence: 'unknown',
        notes: `El proveedor OCR respondio con estado ${response.status}. Puedes escribir la placa manualmente.`,
        providerConfigured: true,
        photo: null,
      };
    }

    const payload = (await response.json()) as {
      plate?: unknown;
      text?: unknown;
      rawText?: unknown;
      confidence?: unknown;
      notes?: unknown;
    };
    const plate = normalizePlate(payload.plate);
    const rawText =
      typeof (payload.rawText ?? payload.text) === 'string'
        ? String(payload.rawText ?? payload.text).slice(0, 200)
        : null;
    const notes =
      typeof payload.notes === 'string' && payload.notes.trim()
        ? payload.notes.trim().slice(0, 500)
        : plate
          ? 'Placa detectada por el proveedor OCR. Revisa y confirma antes de guardarla.'
          : 'El proveedor no pudo detectar una placa legible. Intenta con otra foto o escribela manualmente.';

    return {
      available: Boolean(plate),
      plate,
      rawText,
      confidence: normalizeConfidence(payload.confidence),
      notes,
      providerConfigured: true,
      photo: null,
    };
  } catch (error) {
    logger.warn('Fallo el proveedor OCR de placa', {
      error: (error as Error).message,
    });
    return {
      available: false,
      plate: null,
      rawText: null,
      confidence: 'unknown',
      notes:
        'No se pudo contactar al proveedor OCR. La foto quedo guardada y puedes escribir la placa manualmente.',
      providerConfigured: true,
      photo: null,
    };
  }
};
