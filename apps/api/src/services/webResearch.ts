import type { SourceReference } from '@skillfinder/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';

const PROVIDER_TIMEOUT_MS = 15_000;

export const webResearchConfigured = (): boolean =>
  env.WEB_SEARCH_PROVIDER !== 'none' &&
  Boolean(env.WEB_SEARCH_API_KEY) &&
  Boolean(env.WEB_SEARCH_BASE_URL);

const textOrNull = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const safeUrl = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().slice(0, 1000);
  } catch {
    return null;
  }
};

const organizationFromUrl = (url: string | null): string | null => {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '').slice(0, 200);
  } catch {
    return null;
  }
};

const normalizeSource = (raw: unknown): SourceReference | null => {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const title = textOrNull(value.title ?? value.name, 300);
  const url = safeUrl(value.url ?? value.link);
  if (!title) return null;
  const organization =
    textOrNull(value.organization ?? value.source ?? value.publisher, 200) ??
    organizationFromUrl(url);
  return {
    name: textOrNull(value.name, 200) ?? organization ?? title,
    organization,
    title,
    url,
    date: textOrNull(value.date ?? value.publishedAt, 40),
    dataUsed: textOrNull(value.dataUsed ?? value.snippet ?? value.description, 1000),
    appliesToVehicle: Boolean(value.appliesToVehicle),
  };
};

/**
 * Consulta un proveedor de busqueda configurado y devuelve solo fuentes con
 * titulo y URL http(s) validos. Sin proveedor devuelve una lista vacia para
 * que el asistente nunca cite fuentes inventadas.
 */
export const findVerifiedSources = async (input: {
  query: string;
  make: string;
  model: string;
  year?: number | null;
  type?: string | null;
}): Promise<SourceReference[]> => {
  if (!webResearchConfigured()) return [];

  try {
    const response = await fetch(
      `${env.WEB_SEARCH_BASE_URL.replace(/\/$/, '')}/search`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.WEB_SEARCH_API_KEY}`,
        },
        body: JSON.stringify({
          query: input.query,
          maxResults: env.WEB_SEARCH_MAX_RESULTS,
          context: {
            make: input.make,
            model: input.model,
            year: input.year ?? null,
            type: input.type ?? null,
            locale: 'es',
          },
        }),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      logger.warn('Proveedor de busqueda web respondio con error', {
        status: response.status,
      });
      return [];
    }

    const payload = (await response.json()) as {
      results?: unknown;
      items?: unknown;
      sources?: unknown;
    };
    const candidates = Array.isArray(payload.results)
      ? payload.results
      : Array.isArray(payload.items)
        ? payload.items
        : Array.isArray(payload.sources)
          ? payload.sources
          : [];

    return candidates
      .map(normalizeSource)
      .filter((source): source is SourceReference => Boolean(source))
      .slice(0, env.WEB_SEARCH_MAX_RESULTS);
  } catch (error) {
    logger.warn('Fallo el proveedor de busqueda web', {
      error: (error as Error).message,
    });
    return [];
  }
};

export const shouldResearch = (text: string): boolean => {
  const value = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /cada cuant|cuando (debo|cambiar|cambia|hacer|toca)|intervalo|frecuencia|periodicidad|cuantos km|fuente|de donde|informacion|manual|garantia|especific|recomend|aceite|filtro|bujia|freno|neumatic|llanta|bateria|refrigerante/.test(
    value,
  );
};
