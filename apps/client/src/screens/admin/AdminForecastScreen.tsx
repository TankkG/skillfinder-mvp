import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { adminApi } from '../../api/services';
import type {
  DemandBasis,
  DemandCategoryCode,
  DemandForecastResponse,
  DemandModel,
  DemandModelCode,
  DemandObservation,
  DemandSource,
  DemandTrend,
} from '../../api/types';
import {
  CHART_LEGEND,
  LinearRegressionChart,
} from '../../components/LinearRegressionChart';
import { ResidualChart } from '../../components/ResidualChart';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorNotice,
  Input,
  LoadingView,
  Muted,
  Row,
  Screen,
  SectionTitle,
  Title,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { colors, radius, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';

const CATEGORY_COLORS: Record<DemandModelCode, string> = {
  TOTAL: colors.primary,
  MEC: '#B7F36B',
  CHA: '#78B9EF',
  GOM: '#F3C36B',
  ELA: '#D8A0F0',
};

const CATEGORY_OPTIONS: Array<{
  code: DemandCategoryCode;
  label: string;
}> = [
  { code: 'MEC', label: 'Mecanicos' },
  { code: 'CHA', label: 'Chaperos' },
  { code: 'GOM', label: 'Gomeros' },
  { code: 'ELA', label: 'Electricistas' },
];

const trendTone = (
  trend: DemandTrend,
): 'success' | 'danger' | 'neutral' => {
  if (trend === 'creciente') return 'success';
  if (trend === 'decreciente') return 'danger';
  return 'neutral';
};

const qualityTone = (
  level: 'good' | 'limited' | 'insufficient',
): 'success' | 'warning' | 'danger' => {
  if (level === 'good') return 'success';
  if (level === 'limited') return 'warning';
  return 'danger';
};

const confidenceTone = (
  confidence: 'alta' | 'media' | 'baja',
): 'success' | 'warning' | 'danger' => {
  if (confidence === 'alta') return 'success';
  if (confidence === 'media') return 'warning';
  return 'danger';
};

const significanceTone = (
  significance: 'alta' | 'media' | 'baja' | 'no significativa',
): 'success' | 'warning' | 'danger' | 'neutral' => {
  if (significance === 'alta') return 'success';
  if (significance === 'media') return 'warning';
  if (significance === 'baja') return 'warning';
  return 'neutral';
};

const number = (value: number): string =>
  value.toLocaleString('es-BO', { maximumFractionDigits: 0 });

const decimal = (value: number, digits = 2): string =>
  value.toLocaleString('es-BO', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const signed = (value: number, digits = 1): string =>
  `${value >= 0 ? '+' : ''}${decimal(value, digits)}`;

const optionalDecimal = (
  value: number | null | undefined,
  digits = 2,
  suffix = '',
): string =>
  value === null || value === undefined
    ? 'sin dato'
    : `${decimal(value, digits)}${suffix}`;

const colorFor = (code: DemandModelCode): string =>
  CATEGORY_COLORS[code] ?? colors.primary;

const csvEscape = (value: unknown): string => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const csvLine = (cells: unknown[]): string => cells.map(csvEscape).join(',');

const buildForecastCsv = (data: DemandForecastResponse): string => {
  const models = data.total
    ? [...data.categories, data.total]
    : [...data.categories];
  const lines: string[] = [];

  lines.push(csvLine(['Reporte de regresion lineal de demanda']));
  lines.push(csvLine(['Generado', data.generatedAt]));
  lines.push(csvLine(['Fuente', data.source]));
  lines.push(csvLine(['Desde', data.window.from, 'Hasta', data.window.to]));
  lines.push('');

  lines.push(
    csvLine([
      'Modelo',
      'Pendiente',
      'Intercepto',
      'R2',
      'R2 ajustado',
      'MAE',
      'RMSE',
      'MAPE %',
      'Error estandar',
      'Durbin-Watson',
      'p-valor',
      'IC95 inferior',
      'IC95 superior',
    ]),
  );
  for (const model of models) {
    lines.push(
      csvLine([
        model.label,
        model.slope,
        model.intercept,
        model.r2,
        model.adjustedR2,
        model.statistics.mae,
        model.statistics.rmse,
        model.statistics.mape,
        model.statistics.residualStdError,
        model.statistics.durbinWatson,
        model.statistics.slopePValue,
        model.statistics.slopeConfidence?.lower,
        model.statistics.slopeConfidence?.upper,
      ]),
    );
  }
  lines.push('');

  lines.push(
    csvLine([
      'Historico',
      'Mes',
      'Total',
      ...CATEGORY_OPTIONS.map((option) => option.label),
    ]),
  );
  for (const point of data.series) {
    lines.push(
      csvLine([
        'Historico',
        point.label,
        point.total,
        ...CATEGORY_OPTIONS.map((option) => point.values[option.code]),
      ]),
    );
  }
  lines.push('');

  lines.push(
    csvLine([
      'Proyeccion',
      'Modelo',
      'Mes',
      'Estimado',
      'Inferior',
      'Superior',
    ]),
  );
  for (const model of models) {
    for (const point of model.forecast) {
      lines.push(
        csvLine([
          'Proyeccion',
          model.label,
          point.label,
          point.requests,
          point.lower,
          point.upper,
        ]),
      );
    }
  }
  lines.push('');

  lines.push(
    csvLine([
      'Residuos',
      'Modelo',
      'Mes',
      'Real',
      'Ajustado',
      'Residuo',
      'Atipico',
    ]),
  );
  for (const model of models) {
    for (const point of model.residuals) {
      lines.push(
        csvLine([
          'Residuos',
          model.label,
          point.label,
          point.actual,
          point.fitted,
          point.residual,
          point.outlier ? 'si' : 'no',
        ]),
      );
    }
  }

  return `\uFEFF${lines.join('\n')}`;
};

const nowMonth = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

interface MetricProps {
  label: string;
  value: string;
}

const Metric: React.FC<MetricProps> = ({ label, value }) => (
  <View style={styles.metric}>
    <Text style={styles.metricValue}>{value}</Text>
    <Text style={styles.metricLabel}>{label}</Text>
  </View>
);

export const AdminForecastScreen: React.FC = () => {
  const [source, setSource] = useState<DemandSource>('auto');
  const [basis, setBasis] = useState<DemandBasis>('service');
  const [months, setMonths] = useState(12);
  const [horizon, setHorizon] = useState(3);
  const [selected, setSelected] = useState<DemandModelCode>('TOTAL');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formMonth, setFormMonth] = useState(nowMonth());
  const [formCategory, setFormCategory] = useState<DemandCategoryCode>('MEC');
  const [formRequests, setFormRequests] = useState('0');
  const [formSource, setFormSource] = useState<'MANUAL' | 'IMPORTED' | 'DEMO'>(
    'MANUAL',
  );

  const forecast = useAsync(
    () =>
      adminApi.demandForecast({
        source,
        basis,
        months,
        horizon,
      }),
    [source, basis, months, horizon],
  );

  const observations = useAsync(() => adminApi.demandObservations(36), []);

  const data = forecast.data;

  const selectedModel = useMemo<DemandModel | null>(() => {
    if (!data) return null;
    if (selected === 'TOTAL') return data.total;
    return data.categories.find((item) => item.code === selected) ?? data.total;
  }, [data, selected]);

  const resetEditor = () => {
    setEditingId(null);
    setFormMonth(nowMonth());
    setFormCategory('MEC');
    setFormRequests('0');
    setFormSource('MANUAL');
  };

  const runAction = async (action: () => Promise<string>) => {
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const message = await action();
      setNotice(message);
      await Promise.all([forecast.reload(), observations.reload()]);
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const loadDemo = () => {
    setSource('manual');
    return runAction(async () => {
      const result = await adminApi.loadDemoDemand(12);
      return `${result.message} Rango: ${result.from} a ${result.to}.`;
    });
  };

  const clearSeries = () =>
    runAction(async () => {
      const result = await adminApi.clearDemandSeries();
      resetEditor();
      return result.message;
    });

  const startCreate = () => {
    resetEditor();
    setEditorOpen(true);
  };

  const startEdit = (observation: DemandObservation) => {
    setEditingId(observation.id);
    setFormMonth(observation.month);
    setFormCategory(observation.categoryCode);
    setFormRequests(String(observation.requests));
    setFormSource(observation.source);
    setEditorOpen(true);
  };

  const saveObservation = () =>
    runAction(async () => {
      const requests = Number(formRequests.replace(',', '.'));
      if (!Number.isFinite(requests) || requests < 0) {
        throw new Error('Ingresa una cantidad de solicitudes valida.');
      }
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(formMonth)) {
        throw new Error('El mes debe tener el formato YYYY-MM.');
      }
      const payload = {
        month: formMonth,
        categoryCode: formCategory,
        requests: Math.round(requests),
        source: formSource,
        note: '',
      };
      const result = editingId
        ? await adminApi.updateDemandObservation(editingId, payload)
        : await adminApi.saveDemandObservation(payload);
      resetEditor();
      return result.message;
    });

  const deleteObservation = (observation: DemandObservation) =>
    runAction(async () => {
      const result = await adminApi.deleteDemandObservation(observation.id);
      if (editingId === observation.id) resetEditor();
      return result.message;
    });

  const exportCsv = async () => {
    if (!data) return;
    const csv = buildForecastCsv(data);
    const filename = `pronostico-demanda-${data.window.to}.csv`;
    if (Platform.OS === 'web') {
      const web = globalThis as unknown as {
        Blob?: new (
          parts: string[],
          options: { type: string },
        ) => unknown;
        URL?: {
          createObjectURL: (blob: unknown) => string;
          revokeObjectURL: (url: string) => void;
        };
        document?: {
          createElement: (tag: string) => {
            href: string;
            download: string;
            click: () => void;
          };
        };
      };
      if (web.Blob && web.URL && web.document) {
        const blob = new web.Blob([csv], {
          type: 'text/csv;charset=utf-8;',
        });
        const url = web.URL.createObjectURL(blob);
        const link = web.document.createElement('a');
        link.href = url;
        link.download = filename;
        link.click();
        web.URL.revokeObjectURL(url);
        setNotice('Archivo CSV generado.');
        return;
      }
    }
    try {
      await Share.share({ message: csv, title: filename });
      setNotice('Archivo CSV compartido.');
    } catch (caught) {
      setActionError(errorMessage(caught));
    }
  };

  if (forecast.loading && !data) {
    return (
      <Screen>
        <LoadingView message="Calculando regresion lineal..." />
      </Screen>
    );
  }

  const hasData = Boolean(data && data.series.length > 0 && data.total);
  const nextLabel = data?.total?.nextMonth.label ?? 'siguiente mes';
  const observationItems = observations.data?.items ?? [];
  const stats = selectedModel?.statistics;

  return (
    <Screen
      scroll
      refreshControl={
        <RefreshControl
          refreshing={forecast.loading || busy}
          onRefresh={() => {
            void forecast.reload();
            void observations.reload();
          }}
          tintColor={colors.primary}
        />
      }
    >
      <Card style={{ gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Title>Prediccion de demanda</Title>
            <Muted>
              Regresion lineal por tipo de servicio para anticipar cuantas
              solicitudes tendra el proximo mes y hacia donde crece la demanda.
            </Muted>
          </View>
          <Ionicons
            name="trending-up-outline"
            size={32}
            color={colors.primary}
          />
        </Row>

        <Text style={styles.controlLabel}>Fuente de datos</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <Chip
            label="Automatico"
            selected={source === 'auto'}
            onPress={() => setSource('auto')}
          />
          <Chip
            label="Serie historica"
            selected={source === 'manual'}
            onPress={() => setSource('manual')}
          />
          <Chip
            label="Reservas reales"
            selected={source === 'bookings'}
            onPress={() => setSource('bookings')}
          />
        </ScrollView>
        <Muted>
          {source === 'auto'
            ? 'Usa reservas reales si hay al menos 3 meses; si no, la serie historica cargada.'
            : source === 'manual'
              ? 'Usa exclusivamente la serie historica administrada en esta pantalla.'
              : 'Usa las reservas reales registradas en la plataforma.'}
        </Muted>

        {source !== 'manual' ? (
          <>
            <Text style={styles.controlLabel}>Fecha de la demanda</Text>
            <Row style={styles.chipRow}>
              <Chip
                label="Fecha del servicio"
                selected={basis === 'service'}
                onPress={() => setBasis('service')}
              />
              <Chip
                label="Fecha de la solicitud"
                selected={basis === 'request'}
                onPress={() => setBasis('request')}
              />
            </Row>
          </>
        ) : null}

        <Text style={styles.controlLabel}>Periodo analizado</Text>
        <Row style={styles.chipRow}>
          {[6, 12, 24].map((value) => (
            <Chip
              key={value}
              label={`${value} meses`}
              selected={months === value}
              onPress={() => setMonths(value)}
            />
          ))}
        </Row>

        <Text style={styles.controlLabel}>Proyeccion</Text>
        <Row style={styles.chipRow}>
          {[1, 3, 6].map((value) => (
            <Chip
              key={value}
              label={`${value} mes${value > 1 ? 'es' : ''}`}
              selected={horizon === value}
              onPress={() => setHorizon(value)}
            />
          ))}
          <Button
            title="Actualizar"
            icon="refresh-outline"
            small
            variant="secondary"
            onPress={() => void forecast.reload()}
          />
          <Button
            title="Exportar CSV"
            icon="download-outline"
            small
            variant="secondary"
            onPress={() => void exportCsv()}
          />
        </Row>
      </Card>

      {forecast.error ? (
        <ErrorNotice
          message={forecast.error}
          onRetry={() => void forecast.reload()}
        />
      ) : null}
      {actionError ? <ErrorNotice message={actionError} /> : null}
      {notice ? (
        <Card style={[styles.noticeCard]}>
          <Row style={{ gap: spacing.sm, alignItems: 'center' }}>
            <Ionicons
              name="checkmark-circle-outline"
              size={18}
              color={colors.success}
            />
            <Text style={styles.noticeText}>{notice}</Text>
          </Row>
        </Card>
      ) : null}

      {data ? (
        <Card style={{ gap: spacing.sm }}>
          <Row
            style={{
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: spacing.sm,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.bold}>Serie historica administrada</Text>
              <Text style={styles.small}>
                {data.manualSeries.total > 0
                  ? `${data.manualSeries.total} observaciones en ${data.manualSeries.months} meses (${number(
                      data.manualSeries.requests,
                    )} solicitudes). Origen: ${data.manualSeries.sources.join(', ') || 'sin dato'}.`
                  : 'No hay serie historica cargada.'}
              </Text>
            </View>
            <Badge
              tone={data.demo.loaded ? 'warning' : 'neutral'}
              label={data.demo.loaded ? 'Datos de ejemplo' : 'Sin ejemplo'}
            />
          </Row>
          <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
            <Button
              title="Cargar serie de ejemplo"
              icon="cloud-download-outline"
              small
              variant="secondary"
              loading={busy}
              onPress={() => void loadDemo()}
            />
            <Button
              title={editorOpen ? 'Cerrar editor' : 'Editar serie'}
              icon={editorOpen ? 'chevron-up-outline' : 'create-outline'}
              small
              variant="secondary"
              onPress={() => setEditorOpen((value) => !value)}
            />
            {data.manualSeries.total > 0 ? (
              <Button
                title="Limpiar serie"
                icon="trash-outline"
                small
                variant="danger"
                loading={busy}
                onPress={() => void clearSeries()}
              />
            ) : null}
          </Row>
          {data.demo.loaded ? (
            <Muted>
              La serie de ejemplo reproduce los datos del prototipo y se marca
              como DEMO. No representa reservas reales; puedes limpiarla en
              cualquier momento.
            </Muted>
          ) : null}
        </Card>
      ) : null}

      {editorOpen ? (
        <Card style={{ gap: spacing.sm }}>
          <Row
            style={{
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: spacing.sm,
            }}
          >
            <Text style={styles.bold}>
              {editingId ? 'Editar observacion' : 'Nueva observacion'}
            </Text>
            <Button
              title="Nueva"
              icon="add-outline"
              small
              variant="ghost"
              onPress={startCreate}
            />
          </Row>
          <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
            <Input
              label="Mes (YYYY-MM)"
              value={formMonth}
              onChangeText={setFormMonth}
              placeholder="2026-01"
              autoCapitalize="none"
              style={{ width: 130 }}
            />
            <Input
              label="Solicitudes"
              value={formRequests}
              onChangeText={setFormRequests}
              keyboardType="numeric"
              placeholder="0"
              style={{ width: 120 }}
            />
          </Row>
          <Text style={styles.controlLabel}>Categoria</Text>
          <Row style={styles.chipRow}>
            {CATEGORY_OPTIONS.map((option) => (
              <Chip
                key={option.code}
                label={option.label}
                selected={formCategory === option.code}
                onPress={() => setFormCategory(option.code)}
              />
            ))}
          </Row>
          <Text style={styles.controlLabel}>Origen del dato</Text>
          <Row style={styles.chipRow}>
            {(['MANUAL', 'IMPORTED', 'DEMO'] as const).map((value) => (
              <Chip
                key={value}
                label={
                  value === 'MANUAL'
                    ? 'Manual'
                    : value === 'IMPORTED'
                      ? 'Importado'
                      : 'Demo'
                }
                selected={formSource === value}
                onPress={() => setFormSource(value)}
              />
            ))}
          </Row>
          <Row style={{ gap: spacing.sm, flexWrap: 'wrap' }}>
            <Button
              title={editingId ? 'Guardar cambios' : 'Agregar observacion'}
              icon="save-outline"
              small
              loading={busy}
              onPress={() => void saveObservation()}
            />
            <Button
              title="Limpiar formulario"
              small
              variant="secondary"
              onPress={resetEditor}
            />
          </Row>

          <Muted>
            Edita o elimina observaciones una por una. Cada combinacion de mes y
            categoria es unica; al guardar se reemplaza el valor existente.
          </Muted>

          {observationItems.length === 0 ? (
            <Muted>No hay observaciones en los ultimos 36 meses.</Muted>
          ) : (
            <View style={{ gap: 2 }}>
              {observationItems.map((observation) => (
                <Row key={observation.id} style={styles.observationRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.observationTitle}>
                      {observation.label} ·{' '}
                      {
                        CATEGORY_OPTIONS.find(
                          (option) => option.code === observation.categoryCode,
                        )?.label
                      }
                    </Text>
                    <Text style={styles.micro}>
                      {number(observation.requests)} solicitudes ·{' '}
                      {observation.source}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => startEdit(observation)}
                    style={styles.iconButton}
                    accessibilityRole="button"
                  >
                    <Ionicons
                      name="create-outline"
                      size={16}
                      color={colors.info}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => void deleteObservation(observation)}
                    style={styles.iconButton}
                    accessibilityRole="button"
                  >
                    <Ionicons
                      name="trash-outline"
                      size={16}
                      color={colors.danger}
                    />
                  </Pressable>
                </Row>
              ))}
            </View>
          )}
        </Card>
      ) : null}

      {!hasData ? (
        <Card style={{ gap: spacing.md }}>
          <EmptyState
            icon="analytics-outline"
            title="Sin datos para calcular"
            message={
              data?.source === 'manual'
                ? 'La serie historica esta vacia. Carga la serie de ejemplo, agrega observaciones o cambia a reservas reales.'
                : 'Todavia no hay reservas suficientes en el periodo. Carga una serie historica para probar la regresion.'
            }
          />
          <Button
            title="Cargar serie de ejemplo"
            icon="cloud-download-outline"
            loading={busy}
            onPress={() => void loadDemo()}
          />
          <Button
            title="Agregar observaciones manualmente"
            variant="secondary"
            onPress={startCreate}
          />
          <Button
            title="Ver reservas reales"
            variant="secondary"
            onPress={() => setSource('bookings')}
          />
        </Card>
      ) : null}

      {data && hasData ? (
        <>
          <Card style={{ gap: spacing.sm }}>
            <Row
              style={{
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: spacing.sm,
              }}
            >
              <Text style={styles.bold}>Calidad del analisis</Text>
              <Badge
                tone={qualityTone(data.dataQuality.level)}
                label={
                  data.dataQuality.level === 'good'
                    ? 'Confiable'
                    : data.dataQuality.level === 'limited'
                      ? 'Limitada'
                      : 'Insuficiente'
                }
              />
            </Row>
            <Muted>{data.dataQuality.message}</Muted>
            <Row style={{ gap: spacing.xs, flexWrap: 'wrap' }}>
              <Badge
                tone="info"
                label={`${data.window.from} a ${data.window.to}`}
              />
              <Badge
                tone="neutral"
                label={`${data.window.months} meses`}
              />
              <Badge tone="primary" label={`${data.window.horizon} meses de proyeccion`} />
              <Badge
                tone="neutral"
                label={
                  data.source === 'bookings'
                    ? 'Reservas reales'
                    : 'Serie historica'
                }
              />
            </Row>
          </Card>

          <SectionTitle>Diagnostico global</SectionTitle>
          <Card style={{ gap: spacing.sm }}>
            <View style={styles.metricGrid}>
              <Metric
                label="Categorias significativas"
                value={`${data.globalDiagnostics.categoriesSignificant}/${data.globalDiagnostics.categoriesEvaluated}`}
              />
              <Metric
                label="R² promedio"
                value={optionalDecimal(data.globalDiagnostics.averageR2, 2)}
              />
              <Metric
                label="MAPE promedio"
                value={optionalDecimal(data.globalDiagnostics.averageMape, 1, '%')}
              />
              <Metric
                label="Meses atipicos"
                value={String(data.globalDiagnostics.totalOutliers)}
              />
              <Metric
                label="MAPE de validacion"
                value={optionalDecimal(data.globalDiagnostics.backtestMape, 1, '%')}
              />
              <Metric
                label="Mejor ajuste"
                value={
                  data.globalDiagnostics.bestFit
                    ? `${data.globalDiagnostics.bestFit.label} (${optionalDecimal(
                        data.globalDiagnostics.bestFit.r2,
                        2,
                      )})`
                    : 'sin dato'
                }
              />
            </View>
            <Muted>
              El MAPE indica el error porcentual medio: cuanto mas bajo, mejor.
              Un p-valor menor a 0,05 sugiere que la tendencia no es producto del
              azar. Los meses atipicos tienen residuo estandarizado mayor a 2.
            </Muted>
          </Card>

          <View style={styles.statGrid}>
            <Card style={styles.statCard}>
              <Ionicons
                name="layers-outline"
                size={17}
                color={colors.primary}
              />
              <Text style={styles.statValue}>
                {number(data.summary.totalRequests)}
              </Text>
              <Text style={styles.statLabel}>Solicitudes en el periodo</Text>
            </Card>
            <Card style={styles.statCard}>
              <Ionicons
                name="calendar-outline"
                size={17}
                color={colors.info}
              />
              <Text style={styles.statValue}>
                {decimal(data.summary.averageMonthly, 1)}
              </Text>
              <Text style={styles.statLabel}>Promedio por mes</Text>
            </Card>
            <Card style={styles.statCard}>
              <Ionicons
                name="trophy-outline"
                size={17}
                color={colors.warning}
              />
              <Text style={styles.statValueSmall}>
                {data.summary.mostDemanded?.label ?? 'Sin datos'}
              </Text>
              <Text style={styles.statLabel}>
                {data.summary.mostDemanded
                  ? `${number(data.summary.mostDemanded.total)} solicitudes (${decimal(data.summary.mostDemanded.sharePct, 1)}%)`
                  : 'Servicio mas solicitado'}
              </Text>
            </Card>
            <Card style={styles.statCard}>
              <Ionicons
                name="analytics-outline"
                size={17}
                color={colors.accent}
              />
              <Text style={styles.statValue}>
                {number(data.summary.nextMonthTotal)}
              </Text>
              <Text style={styles.statLabel}>Proyeccion {nextLabel}</Text>
            </Card>
          </View>

          <SectionTitle>Proyeccion por categoria</SectionTitle>
          <View style={styles.categoryGrid}>
            {data.categories.map((category) => (
              <Pressable
                key={category.code}
                onPress={() => setSelected(category.code)}
                style={[
                  styles.categoryCard,
                  selected === category.code && {
                    borderColor: colorFor(category.code),
                  },
                ]}
              >
                <Row
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Row style={{ gap: 6, alignItems: 'center' }}>
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: colorFor(category.code) },
                      ]}
                    />
                    <Text style={styles.categoryName}>{category.label}</Text>
                  </Row>
                  <Badge
                    tone={trendTone(category.trend)}
                    label={category.trend}
                  />
                </Row>
                <Text style={styles.categoryValue}>
                  {number(category.nextMonth.requests)}
                </Text>
                <Text style={styles.small}>
                  estimadas para {category.nextMonth.label}
                </Text>
                <Row
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text style={styles.micro}>
                    Pendiente: {signed(category.slope)}/mes
                  </Text>
                  <Badge
                    tone={confidenceTone(category.confidence)}
                    label={`Conf. ${category.confidence}`}
                  />
                </Row>
                <Text style={styles.micro}>
                  R² {category.r2 === null ? 'sin dato' : decimal(category.r2, 2)} ·{' '}
                  {category.dataPoints} meses
                </Text>
                <Row style={{ gap: spacing.xs, flexWrap: 'wrap' }}>
                  {category.forecast.map((point) => (
                    <View key={point.month} style={styles.forecastChip}>
                      <Text style={styles.forecastMonth}>{point.label}</Text>
                      <Text style={styles.forecastValue}>{point.requests}</Text>
                    </View>
                  ))}
                </Row>
              </Pressable>
            ))}
          </View>

          <SectionTitle>Grafico de regresion</SectionTitle>
          <Card style={{ gap: spacing.sm }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              <Chip
                label="Todas"
                selected={selected === 'TOTAL'}
                onPress={() => setSelected('TOTAL')}
              />
              {data.categories.map((category) => (
                <Chip
                  key={category.code}
                  label={category.label}
                  selected={selected === category.code}
                  onPress={() => setSelected(category.code)}
                />
              ))}
            </ScrollView>

            {selectedModel ? (
              <>
                <Row
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: spacing.sm,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bold}>{selectedModel.label}</Text>
                    <Text style={styles.small}>
                      Historico con puntos, ajuste lineal y proyeccion.
                    </Text>
                  </View>
                  <Badge
                    tone={trendTone(selectedModel.trend)}
                    label={selectedModel.trend}
                  />
                </Row>
                <LinearRegressionChart
                  history={selectedModel.history}
                  forecast={selectedModel.forecast}
                  color={colorFor(selectedModel.code)}
                />
                <Row
                  style={{
                    flexWrap: 'wrap',
                    gap: spacing.md,
                    alignItems: 'center',
                  }}
                >
                  {CHART_LEGEND.map((item) => (
                    <Row
                      key={item.key}
                      style={{ gap: 5, alignItems: 'center' }}
                    >
                      <View
                        style={[
                          styles.legendLine,
                          {
                            backgroundColor: colorFor(selectedModel.code),
                            opacity: item.opacity,
                          },
                        ]}
                      />
                      <Text style={styles.micro}>{item.label}</Text>
                    </Row>
                  ))}
                </Row>
                <View style={styles.formulaBox}>
                  <Text style={styles.formula}>
                    y = {decimal(selectedModel.slope, 2)}x{' '}
                    {selectedModel.intercept >= 0 ? '+' : '-'}{' '}
                    {decimal(Math.abs(selectedModel.intercept), 2)}
                  </Text>
                  <Text style={styles.micro}>
                    R² ={' '}
                    {selectedModel.r2 === null
                      ? 'sin dato'
                      : decimal(selectedModel.r2, 3)}{' '}
                    · R² ajustado ={' '}
                    {selectedModel.adjustedR2 === null
                      ? 'sin dato'
                      : decimal(selectedModel.adjustedR2, 3)}{' '}
                    · n = {selectedModel.dataPoints} · confianza{' '}
                    {selectedModel.confidence}
                  </Text>
                  <Text style={styles.micro}>
                    Promedio: {decimal(selectedModel.averagePerMonth, 1)}{' '}
                    solicitudes/mes · crecimiento medio:{' '}
                    {selectedModel.growthPct === null
                      ? 'sin dato'
                      : `${signed(selectedModel.growthPct)}%`}{' '}
                    · anualizado:{' '}
                    {selectedModel.annualizedGrowth === null
                      ? 'sin dato'
                      : `${signed(selectedModel.annualizedGrowth)}%`}
                  </Text>
                  <Text style={styles.micro}>
                    {selectedModel.nextMonth.label}:{' '}
                    {number(selectedModel.nextMonth.requests)} solicitudes
                    (rango aprox. {number(selectedModel.nextMonth.lower)} a{' '}
                    {number(selectedModel.nextMonth.upper)}).
                  </Text>
                  <Text style={styles.micro}>
                    Intervalo de confianza de la media para{' '}
                    {selectedModel.nextMonth.label}:{' '}
                    {number(selectedModel.nextMonth.meanLower)} a{' '}
                    {number(selectedModel.nextMonth.meanUpper)} solicitudes.
                  </Text>
                </View>

                <Text style={styles.controlLabel}>Escenarios del proximo mes</Text>
                <View style={styles.scenarioRow}>
                  <View
                    style={[styles.scenarioBox, { borderColor: colors.danger }]}
                  >
                    <Text style={styles.scenarioLabel}>Pesimista</Text>
                    <Text style={styles.scenarioValue}>
                      {number(selectedModel.scenarios.pessimistic)}
                    </Text>
                  </View>
                  <View
                    style={[styles.scenarioBox, { borderColor: colors.primary }]}
                  >
                    <Text style={styles.scenarioLabel}>Base</Text>
                    <Text style={styles.scenarioValue}>
                      {number(selectedModel.scenarios.base)}
                    </Text>
                  </View>
                  <View
                    style={[styles.scenarioBox, { borderColor: colors.success }]}
                  >
                    <Text style={styles.scenarioLabel}>Optimista</Text>
                    <Text style={styles.scenarioValue}>
                      {number(selectedModel.scenarios.optimistic)}
                    </Text>
                  </View>
                </View>
              </>
            ) : null}
          </Card>

          {stats && selectedModel ? (
            <>
              <SectionTitle>Diagnostico estadistico</SectionTitle>
              <Card style={{ gap: spacing.sm }}>
                <Row
                  style={{
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: spacing.sm,
                    flexWrap: 'wrap',
                  }}
                >
                  <Text style={styles.bold}>{selectedModel.label}</Text>
                  <Row style={{ gap: spacing.xs, flexWrap: 'wrap' }}>
                    <Badge
                      tone={significanceTone(stats.significance)}
                      label={`Significancia ${stats.significance}`}
                    />
                    <Badge
                      tone={stats.outliers > 0 ? 'warning' : 'success'}
                      label={`${stats.outliers} atipico(s)`}
                    />
                  </Row>
                </Row>

                <View style={styles.metricGrid}>
                  <Metric
                    label="R²"
                    value={optionalDecimal(selectedModel.r2, 3)}
                  />
                  <Metric
                    label="R² ajustado"
                    value={optionalDecimal(stats.adjustedR2, 3)}
                  />
                  <Metric
                    label="Error estandar residual"
                    value={optionalDecimal(stats.residualStdError, 2)}
                  />
                  <Metric
                    label="MAE (error absoluto medio)"
                    value={optionalDecimal(stats.mae, 2)}
                  />
                  <Metric
                    label="RMSE (error cuadratico medio)"
                    value={optionalDecimal(stats.rmse, 2)}
                  />
                  <Metric
                    label="MAPE (error porcentual medio)"
                    value={optionalDecimal(stats.mape, 1, '%')}
                  />
                  <Metric
                    label="Error estandar de la pendiente"
                    value={optionalDecimal(stats.slopeStdError, 3)}
                  />
                  <Metric
                    label="Error estandar del intercepto"
                    value={optionalDecimal(stats.interceptStdError, 2)}
                  />
                  <Metric
                    label="Estadistico t (pendiente)"
                    value={optionalDecimal(stats.slopeT, 2)}
                  />
                  <Metric
                    label="p-valor (pendiente)"
                    value={optionalDecimal(stats.slopePValue, 4)}
                  />
                  <Metric
                    label="Estadistico F"
                    value={optionalDecimal(stats.fStatistic, 2)}
                  />
                  <Metric
                    label="p-valor del modelo"
                    value={optionalDecimal(stats.fPValue, 4)}
                  />
                  <Metric
                    label="Durbin-Watson"
                    value={optionalDecimal(stats.durbinWatson, 2)}
                  />
                  <Metric
                    label="Suma de residuos"
                    value={optionalDecimal(stats.totalResidual, 2)}
                  />
                  <Metric
                    label="Residuo maximo absoluto"
                    value={optionalDecimal(stats.maxResidual, 2)}
                  />
                  <Metric
                    label="Datos usados"
                    value={`${selectedModel.dataPoints} meses`}
                  />
                </View>

                <View style={styles.formulaBox}>
                  <Text style={styles.micro}>
                    IC 95% de la pendiente:{' '}
                    {stats.slopeConfidence
                      ? `${decimal(stats.slopeConfidence.lower, 3)} a ${decimal(
                          stats.slopeConfidence.upper,
                          3,
                        )} solicitudes/mes`
                      : 'sin dato'}
                  </Text>
                  <Text style={styles.micro}>
                    IC 95% del intercepto:{' '}
                    {stats.interceptConfidence
                      ? `${decimal(stats.interceptConfidence.lower, 2)} a ${decimal(
                          stats.interceptConfidence.upper,
                          2,
                        )}`
                      : 'sin dato'}
                  </Text>
                  <Text style={styles.micro}>
                    Durbin-Watson cercano a 2 indica residuos sin autocorrelacion
                    fuerte; muy por debajo de 2 sugiere dependencia entre meses.
                  </Text>
                </View>
              </Card>

              <SectionTitle>Residuos y valores atipicos</SectionTitle>
              <Card style={{ gap: spacing.sm }}>
                <Muted>
                  Un residuo es la diferencia entre lo real y lo estimado por la
                  recta. Los valores con residuo estandarizado mayor a 2 se
                  marcan como atipicos y conviene revisarlos.
                </Muted>
                <ResidualChart
                  points={selectedModel.residuals}
                  color={colorFor(selectedModel.code)}
                />
                <Row style={{ gap: spacing.md, flexWrap: 'wrap' }}>
                  <Badge
                    tone="success"
                    label={`${selectedModel.residuals.length - stats.outliers} normales`}
                  />
                  <Badge tone="danger" label={`${stats.outliers} atipicos`} />
                </Row>
                {stats.outliers === 0 ? (
                  <Muted>
                    No se detectaron residuos atipicos con el criterio de 2
                    desviaciones.
                  </Muted>
                ) : (
                  <View style={{ gap: 2 }}>
                    {selectedModel.residuals
                      .filter((point) => point.outlier)
                      .map((point) => (
                        <Row key={point.month} style={styles.observationRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.observationTitle}>
                              {point.label}
                            </Text>
                            <Text style={styles.micro}>
                              Real {point.actual} · ajustado {point.fitted} ·
                              residuo {signed(point.residual, 2)} (
                              {optionalDecimal(point.residualPct, 1, '%')})
                            </Text>
                          </View>
                          <Badge tone="danger" label="Atipico" />
                        </Row>
                      ))}
                  </View>
                )}
              </Card>

              <SectionTitle>Validacion retrospectiva (backtesting)</SectionTitle>
              <Card style={{ gap: spacing.sm }}>
                {selectedModel.backtest ? (
                  <>
                    <Muted>
                      Se entrena la recta con los primeros{' '}
                      {selectedModel.backtest.trainPoints} meses y se compara la
                      prediccion contra los ultimos{' '}
                      {selectedModel.backtest.testPoints} meses reales. Sirve para
                      medir si el modelo generaliza.
                    </Muted>
                    <View style={styles.metricGrid}>
                      <Metric
                        label="MAE de validacion"
                        value={optionalDecimal(selectedModel.backtest.mae, 2)}
                      />
                      <Metric
                        label="RMSE de validacion"
                        value={optionalDecimal(selectedModel.backtest.rmse, 2)}
                      />
                      <Metric
                        label="MAPE de validacion"
                        value={optionalDecimal(
                          selectedModel.backtest.mape,
                          1,
                          '%',
                        )}
                      />
                    </View>
                    <View style={{ gap: 2 }}>
                      {selectedModel.backtest.predictions.map((point) => (
                        <Row key={point.month} style={styles.observationRow}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.observationTitle}>
                              {point.label}
                            </Text>
                            <Text style={styles.micro}>
                              Real {point.actual} · predicho {point.predicted} ·
                              error {signed(point.error, 2)} (
                              {optionalDecimal(point.errorPct, 1, '%')})
                            </Text>
                          </View>
                          <Badge
                            tone={
                              Math.abs(point.error) <=
                              Math.max(1, point.actual * 0.15)
                                ? 'success'
                                : 'warning'
                            }
                            label={
                              Math.abs(point.error) <=
                              Math.max(1, point.actual * 0.15)
                                ? 'Aceptable'
                                : 'Revisar'
                            }
                          />
                        </Row>
                      ))}
                    </View>
                  </>
                ) : (
                  <Muted>
                    Se necesitan al menos 4 meses para validar el modelo con
                    datos no usados en el ajuste.
                  </Muted>
                )}
              </Card>
            </>
          ) : null}

          <SectionTitle>Historial mensual</SectionTitle>
          <Card style={{ gap: spacing.sm, paddingHorizontal: 0 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View>
                <Row style={styles.tableHeader}>
                  <Text style={[styles.tableCell, styles.tableHeadText, styles.tableName]}>
                    Categoria
                  </Text>
                  {data.series.map((point) => (
                    <Text
                      key={`head-${point.month}`}
                      style={[styles.tableCell, styles.tableHeadText]}
                    >
                      {point.label}
                    </Text>
                  ))}
                  <Text style={[styles.tableCell, styles.tableHeadText]}>
                    Total
                  </Text>
                </Row>
                {data.categories.map((category) => (
                  <Row key={category.code} style={styles.tableRow}>
                    <Row style={[styles.tableName, styles.tableCell, { gap: 6 }]}>
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: colorFor(category.code) },
                        ]}
                      />
                      <Text style={styles.tableNameText}>{category.label}</Text>
                    </Row>
                    {category.history.map((point) => (
                      <Text
                        key={`${category.code}-${point.month}`}
                        style={styles.tableCell}
                      >
                        {point.actual}
                      </Text>
                    ))}
                    <Text style={[styles.tableCell, styles.tableTotal]}>
                      {number(category.totalRequests)}
                    </Text>
                  </Row>
                ))}
                <Row style={[styles.tableRow, styles.tableRowTotal]}>
                  <Text
                    style={[
                      styles.tableName,
                      styles.tableCell,
                      styles.tableNameText,
                    ]}
                  >
                    Total
                  </Text>
                  {data.series.map((point) => (
                    <Text
                      key={`total-${point.month}`}
                      style={[styles.tableCell, styles.tableTotal]}
                    >
                      {point.total}
                    </Text>
                  ))}
                  <Text style={[styles.tableCell, styles.tableTotal]}>
                    {number(data.summary.totalRequests)}
                  </Text>
                </Row>
              </View>
            </ScrollView>
          </Card>

          <SectionTitle>Recomendaciones</SectionTitle>
          <Card style={{ gap: spacing.sm }}>
            {data.recommendations.map((recommendation, index) => (
              <Row key={`rec-${index}`} style={styles.recommendation}>
                <Ionicons
                  name="bulb-outline"
                  size={17}
                  color={colors.warning}
                />
                <Text style={styles.recommendationText}>{recommendation}</Text>
              </Row>
            ))}
          </Card>

          <SectionTitle>Metodologia</SectionTitle>
          <Card style={{ gap: spacing.xs }}>
            <Muted>
              Se aplica minimos cuadrados sobre la serie mensual: x es el indice
              del mes (1, 2, 3...) e y son las solicitudes. La recta resultante
              es y = mx + b, donde m es la pendiente mensual y b el intercepto.
            </Muted>
            <Muted>
              El R² indica que tan bien explica la recta los datos (1 es ajuste
              perfecto); el R² ajustado penaliza agregar variables. MAE, RMSE y
              MAPE resumen el tamano del error, y el p-valor contrasta si la
              pendiente es distinta de cero. El intervalo del 95% usa la
              distribucion t de Student.
            </Muted>
            <Muted>
              El backtesting entrena con una parte del historial y valida con los
              meses mas recientes. Durbin-Watson revisa autocorrelacion de los
              residuos y los valores atipicos se detectan con residuo
              estandarizado mayor a 2.
            </Muted>
            <Muted>
              Las proyecciones son estimaciones estadisticas, no certezas. Si hay
              pocos meses, el R² es bajo o el MAPE es alto, interpreta los
              resultados con cautela y complementalos con el contexto del
              negocio.
            </Muted>
          </Card>
        </>
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
  },
  controlLabel: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  bold: {
    fontWeight: '700',
    color: colors.text,
    fontSize: 15,
  },
  small: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  micro: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
  },
  noticeCard: {
    backgroundColor: colors.successSoft,
    borderColor: colors.success,
  },
  noticeText: {
    flex: 1,
    color: colors.success,
    fontSize: 12,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statCard: {
    width: '47%',
    flexGrow: 1,
    padding: spacing.md,
    gap: 3,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.text,
  },
  statValueSmall: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
  },
  statLabel: {
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15,
  },
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metric: {
    width: '47%',
    flexGrow: 1,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  metricValue: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  metricLabel: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  categoryCard: {
    width: '47%',
    flexGrow: 1,
    gap: 4,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  categoryName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  categoryValue: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '800',
    marginTop: 2,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  forecastChip: {
    flexDirection: 'row',
    gap: 5,
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  forecastMonth: {
    color: colors.textMuted,
    fontSize: 9,
  },
  forecastValue: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  legendLine: {
    width: 16,
    height: 3,
    borderRadius: 2,
  },
  formulaBox: {
    gap: 3,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  formula: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  scenarioRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  scenarioBox: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    gap: 2,
  },
  scenarioLabel: {
    color: colors.textMuted,
    fontSize: 10,
  },
  scenarioValue: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  observationRow: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  observationTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  iconButton: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tableHeader: {
    backgroundColor: colors.surfaceAlt,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tableRow: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    alignItems: 'center',
  },
  tableRowTotal: {
    backgroundColor: colors.surfaceAlt,
  },
  tableName: {
    width: 112,
    paddingHorizontal: spacing.sm,
  },
  tableNameText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  tableCell: {
    width: 68,
    paddingVertical: spacing.sm,
    textAlign: 'center',
    color: colors.text,
    fontSize: 11,
  },
  tableHeadText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
  },
  tableTotal: {
    fontWeight: '800',
    color: colors.primary,
  },
  recommendation: {
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  recommendationText: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
  },
});
