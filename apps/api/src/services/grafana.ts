import { env } from '../config/env';
import { logger } from '../config/logger';

/**
 * Dashboards que se provisionan desde infra/grafana/dashboards. El orden es el
 * mismo que se muestra en el panel del administrador.
 */
const DASHBOARD_ORDER = [
  'skillfinder-resumen',
  'skillfinder-usuarios',
  'skillfinder-reservas',
  'skillfinder-mantenimientos',
  'skillfinder-calidad',
  'skillfinder-categorias',
  'skillfinder-rankings',
  'skillfinder-tecnico',
];

interface GrafanaSearchItem {
  uid: string;
  title: string;
  description?: string;
  tags?: string[];
  type?: string;
}

interface GrafanaPublicDashboard {
  uid: string;
  dashboardUid: string;
  accessToken: string;
  isEnabled: boolean;
}

export interface GrafanaDashboardSummary {
  uid: string;
  title: string;
  description: string;
  publicUid: string | null;
  embedUrl: string | null;
  viewUrl: string;
  enabled: boolean;
}

export interface GrafanaMetricsResponse {
  available: boolean;
  internalUrl: string;
  publicUrl: string;
  error: string | null;
  dashboards: GrafanaDashboardSummary[];
}

const trimUrl = (value: string): string => value.replace(/\/+$/, '');

const authHeader = (): string => {
  const raw = `${env.GRAFANA_EMBED_ADMIN_USER}:${env.GRAFANA_EMBED_ADMIN_PASSWORD}`;
  return `Basic ${Buffer.from(raw).toString('base64')}`;
};

const grafanaFetch = async <T>(
  path: string,
  init: RequestInit = {},
): Promise<T> => {
  const url = `${trimUrl(env.GRAFANA_INTERNAL_URL)}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: authHeader(),
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Grafana respondio ${response.status} en ${path}${body ? `: ${body.slice(0, 200)}` : ''}`,
    );
  }
  return (await response.json()) as T;
};

const listDashboards = async (): Promise<GrafanaSearchItem[]> => {
  const items = await grafanaFetch<GrafanaSearchItem[]>(
    '/api/search?type=dash-db&limit=200',
  );
  const rank = (uid: string): number => {
    const index = DASHBOARD_ORDER.indexOf(uid);
    return index >= 0 ? index : DASHBOARD_ORDER.length;
  };
  return [...items].sort((a, b) => rank(a.uid) - rank(b.uid));
};

/**
 * Obtiene o crea el public dashboard de un tablero para poder embeberlo sin
 * login. Reutiliza el token existente cuando ya esta habilitado.
 */
const ensurePublicDashboard = async (
  uid: string,
): Promise<GrafanaPublicDashboard | null> => {
  const existing = await grafanaFetch<GrafanaPublicDashboard | null>(
    `/api/dashboards/uid/${encodeURIComponent(uid)}/public-dashboards`,
  ).catch((error: unknown) => {
    // Un 404 significa que el tablero aun no tiene public dashboard.
    if (error instanceof Error && error.message.includes('404')) return null;
    throw error;
  });

  if (existing?.isEnabled && existing.accessToken) return existing;

  if (existing && existing.uid && !existing.isEnabled) {
    return grafanaFetch<GrafanaPublicDashboard>(
      `/api/dashboards/uid/${encodeURIComponent(uid)}/public-dashboards/${encodeURIComponent(existing.uid)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          isEnabled: true,
          timeSelectionEnabled: true,
          annotationsEnabled: false,
        }),
      },
    );
  }

  try {
    const created = await grafanaFetch<GrafanaPublicDashboard>(
      `/api/dashboards/uid/${encodeURIComponent(uid)}/public-dashboards`,
      {
        method: 'POST',
        body: JSON.stringify({
          isEnabled: true,
          timeSelectionEnabled: true,
          annotationsEnabled: false,
        }),
      },
    );
    return created;
  } catch (error) {
    // Otra peticion pudo crear el public dashboard al mismo tiempo.
    if (error instanceof Error && error.message.includes('409')) {
      const again = await grafanaFetch<GrafanaPublicDashboard | null>(
        `/api/dashboards/uid/${encodeURIComponent(uid)}/public-dashboards`,
      ).catch(() => null);
      if (again?.accessToken) return again;
    }
    throw error;
  }
};

const publicEmbedUrl = (token: string, uid: string): string => {
  const base = trimUrl(env.GRAFANA_PUBLIC_URL);
  return `${base}/public-dashboards/${token}?orgId=1&theme=dark&from=now-90d&to=now&refresh=30s&kiosk`;
};

const internalViewUrl = (uid: string): string =>
  `${trimUrl(env.GRAFANA_PUBLIC_URL)}/d/${uid}?orgId=1&theme=dark&from=now-90d&to=now&refresh=30s&kiosk`;

/**
 * Devuelve los dashboards reales de Grafana con su URL publica embebible. Si
 * Grafana no responde, retorna disponible=false y el error real en lugar de
 * simular datos.
 */
export const getGrafanaMetrics = async (): Promise<GrafanaMetricsResponse> => {
  try {
    const items = await listDashboards();
    const dashboards = await Promise.all(
      items.map(async (item): Promise<GrafanaDashboardSummary> => {
        try {
          const publicDashboard = await ensurePublicDashboard(item.uid);
          return {
            uid: item.uid,
            title: item.title,
            description: item.description ?? '',
            publicUid: publicDashboard?.uid ?? null,
            embedUrl: publicDashboard?.accessToken
              ? publicEmbedUrl(publicDashboard.accessToken, item.uid)
              : null,
            viewUrl: internalViewUrl(item.uid),
            enabled: Boolean(publicDashboard?.isEnabled),
          };
        } catch (error) {
          logger.warn(
            'No se pudo preparar el public dashboard de Grafana',
            { err: error, uid: item.uid },
          );
          return {
            uid: item.uid,
            title: item.title,
            description: item.description ?? '',
            publicUid: null,
            embedUrl: null,
            viewUrl: internalViewUrl(item.uid),
            enabled: false,
          };
        }
      }),
    );

    return {
      available: true,
      internalUrl: trimUrl(env.GRAFANA_INTERNAL_URL),
      publicUrl: trimUrl(env.GRAFANA_PUBLIC_URL),
      error: null,
      dashboards,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Error desconocido de Grafana.';
    logger.warn('Grafana no disponible para el panel admin', { err: error });
    return {
      available: false,
      internalUrl: trimUrl(env.GRAFANA_INTERNAL_URL),
      publicUrl: trimUrl(env.GRAFANA_PUBLIC_URL),
      error: `No se pudo conectar con Grafana en ${trimUrl(
        env.GRAFANA_INTERNAL_URL,
      )}. Verifica que este iniciado. Detalle: ${message}`,
      dashboards: [],
    };
  }
};


