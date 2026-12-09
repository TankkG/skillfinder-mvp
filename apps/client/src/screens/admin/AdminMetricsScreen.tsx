import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { adminApi } from '../../api/services';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNotice,
  LoadingView,
  Muted,
  Row,
  Screen,
  SectionTitle,
  Title,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { RootStackParamList } from '../../navigation/types';
import { colors, radius, spacing } from '../../theme';

/**
 * Grafana se ejecuta en local. La API entrega las URLs publicas embebibles de
 * cada dashboard; EXPO_PUBLIC_GRAFANA_URL solo se usa para abrir en el
 * navegador cuando el administrador lo pide.
 */
export const GRAFANA_URL = (
  process.env.EXPO_PUBLIC_GRAFANA_URL ?? 'http://localhost:3002'
).replace(/\/+$/, '');

const DashboardIcon = 'analytics-outline' as const;

const Iframe = 'iframe' as unknown as React.ComponentType<{
  id?: string;
  src?: string;
  style?: object;
  title?: string;
  allowFullScreen?: boolean;
}>;

export const AdminMetricsScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const metrics = useAsync(() => adminApi.metrics(), []);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const dashboards = metrics.data?.dashboards ?? [];

  useEffect(() => {
    if (!selectedUid && dashboards.length > 0) {
      const preferred =
        dashboards.find(
          (dashboard) =>
            dashboard.uid === 'skillfinder-usuarios' && dashboard.embedUrl,
        ) ??
        dashboards.find((dashboard) => dashboard.embedUrl) ??
        dashboards[0];
      setSelectedUid(preferred.uid);
    }
  }, [dashboards, selectedUid]);

  const selected = useMemo(
    () =>
      dashboards.find((dashboard) => dashboard.uid === selectedUid) ??
      dashboards[0] ??
      null,
    [dashboards, selectedUid],
  );

  const openExternal = async (url?: string | null) => {
    const target = url ?? selected?.viewUrl ?? GRAFANA_URL;
    try {
      await Linking.openURL(target);
    } catch {
      // Si el navegador no puede abrir la URL no se simulan datos: la vista
      // embebida permanece y el mensaje de error real se muestra abajo.
    }
  };

  const fullscreen = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const target = document.getElementById('skillfinder-grafana-frame');
    if (target?.requestFullscreen) void target.requestFullscreen();
  };

  if (metrics.loading && !metrics.data) {
    return (
      <Screen>
        <LoadingView />
      </Screen>
    );
  }

  return (
    <Screen scroll>
      <Card style={{ gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Title>Metricas y Grafana</Title>
            <Muted>
              Los graficos se muestran directamente desde Grafana. Los tableros
              usan datos reales de la API y pueden refrescarse sin salir del
              sistema.
            </Muted>
          </View>
          <Ionicons name="analytics-outline" size={32} color={colors.primary} />
        </Row>
        <Row style={{ gap: spacing.xs, flexWrap: 'wrap' }}>
          <Badge
            tone={metrics.data?.available ? 'success' : 'danger'}
            label={`${dashboards.length} dashboards`}
          />
          <Badge tone="info" label="Tema oscuro" />
          <Badge tone="neutral" label="Refresco 30 s" />
        </Row>
        <Text style={styles.url}>
          {metrics.data?.publicUrl ?? GRAFANA_URL}
        </Text>
        <Button
          title="Actualizar lista"
          icon="refresh-outline"
          small
          variant="secondary"
          onPress={() => void metrics.reload()}
        />
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bold}>Prediccion de demanda</Text>
            <Muted>
              Calculo propio de SkillFinder con regresion lineal por categoria,
              independiente de los paneles de Grafana.
            </Muted>
          </View>
          <Ionicons name="trending-up-outline" size={26} color={colors.primary} />
        </Row>
        <Button
          title="Abrir regresion lineal"
          icon="analytics-outline"
          onPress={() => navigation.navigate('AdminForecast')}
        />
      </Card>

      {metrics.error ? (
        <ErrorNotice message={metrics.error} onRetry={() => void metrics.reload()} />
      ) : null}

      {!metrics.error && metrics.data && !metrics.data.available ? (
        <Card style={{ gap: spacing.xs }}>
          <Text style={styles.bold}>Grafana no esta disponible</Text>
          <Muted>
            {metrics.data.error ??
              'Inicia Grafana y Prometheus con el script local para ver los graficos.'}
          </Muted>
          <Muted>
            Prometheus debe escuchar en http://localhost:9090 y Grafana en{' '}
            {metrics.data.publicUrl}.
          </Muted>
        </Card>
      ) : null}

      {metrics.data?.available && dashboards.length === 0 ? (
        <EmptyState
          icon={DashboardIcon}
          title="Sin dashboards"
          message="Grafana no devolvio tableros. Revisa el provisioning de infra/grafana/dashboards."
        />
      ) : null}

      {dashboards.length > 0 ? (
        <>
          <SectionTitle>Dashboards disponibles</SectionTitle>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {dashboards.map((dashboard) => {
              const active = dashboard.uid === selected?.uid;
              return (
                <Pressable
                  key={dashboard.uid}
                  onPress={() => setSelectedUid(dashboard.uid)}
                  style={[
                    styles.chip,
                    active && {
                      borderColor: colors.primary,
                      backgroundColor: colors.surfaceAlt,
                    },
                  ]}
                >
                  <Ionicons
                    name={dashboard.embedUrl ? 'bar-chart-outline' : 'lock-closed-outline'}
                    size={16}
                    color={active ? colors.primary : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      active && { color: colors.text, fontWeight: '700' },
                    ]}
                  >
                    {dashboard.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {selected ? (
            <Card style={{ gap: spacing.xs }}>
              <Row
                style={{ justifyContent: 'space-between', alignItems: 'center' }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.bold}>{selected.title}</Text>
                  <Text style={styles.small}>
                    {selected.description || 'Dashboard de Grafana'}
                  </Text>
                </View>
                <Badge
                  tone={selected.embedUrl ? 'info' : 'warning'}
                  label={selected.embedUrl ? 'Embebido' : 'Abrir externo'}
                />
              </Row>
            </Card>
          ) : null}

          {selected && Platform.OS === 'web' && selected.embedUrl ? (
            <Card style={styles.frameCard}>
              <Row style={styles.toolbar}>
                <Button
                  title="Actualizar"
                  icon="refresh-outline"
                  small
                  variant="secondary"
                  onPress={() => setReloadKey((value) => value + 1)}
                />
                <Button
                  title="Pantalla completa"
                  icon="expand-outline"
                  small
                  variant="secondary"
                  onPress={fullscreen}
                />
                <Button
                  title="Abrir en Grafana"
                  icon="open-outline"
                  small
                  onPress={() => void openExternal(selected.viewUrl)}
                />
              </Row>
              <Iframe
                key={`${selected.uid}-${reloadKey}`}
                id="skillfinder-grafana-frame"
                title={`Dashboard ${selected.title}`}
                src={selected.embedUrl}
                allowFullScreen
                style={styles.iframe}
              />
            </Card>
          ) : null}

          {selected && (!selected.embedUrl || Platform.OS !== 'web') ? (
            <Card style={{ gap: spacing.sm }}>
              <Text style={styles.bold}>
                {selected.embedUrl
                  ? 'Vista embebida no disponible'
                  : 'Este dashboard necesita URL publica'}
              </Text>
              <Muted>
                {selected.embedUrl
                  ? 'La vista embebida esta disponible en la version web. Aqui puedes abrir el tablero en el navegador.'
                  : 'La API no pudo crear el public dashboard de este tablero. Abrelo en Grafana para revisarlo mientras se corrige el acceso publico.'}
              </Muted>
              <Button
                title="Abrir dashboard en el navegador"
                icon="open-outline"
                onPress={() => void openExternal(selected.viewUrl)}
              />
            </Card>
          ) : null}
        </>
      ) : null}

      <Card style={{ gap: spacing.xs }}>
        <Text style={styles.bold}>Como leer los graficos</Text>
        <Muted>
          Cada tablero conserva su rango de tiempo y refresco. Usa el selector
          superior para cambiar de dashboard, actualiza si acabas de registrar
          datos y abre en Grafana cuando necesites exportar o comparar paneles.
        </Muted>
        <Muted>
          Si un panel aparece vacio, revisa que Prometheus este en
          http://localhost:9090 y que la API exponga metricas en
          http://127.0.0.1:9100/metrics. No se generan datos simulados.
        </Muted>
      </Card>
    </Screen>
  );
};

const styles = StyleSheet.create({
  chips: {
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipText: {
    color: colors.textMuted,
    fontSize: 12,
  },
  frameCard: {
    padding: 0,
    overflow: 'hidden',
    gap: 0,
  },
  toolbar: {
    flexWrap: 'wrap',
    gap: spacing.sm,
    padding: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  iframe: {
    width: '100%',
    height: 820,
    minHeight: 640,
    borderWidth: 0,
    backgroundColor: '#090D0B',
  },
  bold: {
    fontWeight: '700',
    color: colors.text,
    fontSize: 15,
  },
  small: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  url: {
    color: colors.textSoft,
    fontSize: 11,
    fontFamily: 'monospace',
  },
});
