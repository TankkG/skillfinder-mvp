import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '../theme';

export type StatusLightTone =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'primary'
  | 'neutral';

/**
 * Niveles del semaforo de mantenimiento.
 * excellent = verde oscuro (queda mucho margen)
 * good = verde
 * caution = amarillo
 * soon = naranja (ya esta por tocar)
 * overdue = rojo (ya debe cambiarse)
 */
export type StatusLevel =
  | 'excellent'
  | 'good'
  | 'caution'
  | 'soon'
  | 'overdue'
  | 'unknown';

export const STATUS_LEVELS: Array<{
  key: Exclude<StatusLevel, 'unknown'>;
  color: string;
}> = [
  { key: 'overdue', color: colors.danger },
  { key: 'soon', color: '#F39A3D' },
  { key: 'caution', color: colors.warning },
  { key: 'good', color: colors.success },
  { key: 'excellent', color: '#1F9D5A' },
];

export const STATUS_LEVEL_LABELS: Record<StatusLevel, string> = {
  excellent: 'Excelente: queda mucho margen',
  good: 'Bien: aun queda margen',
  caution: 'Precaucion: empieza a planificar',
  soon: 'Proximo: conviene cambiarlo pronto',
  overdue: 'Vencido: ya debe cambiarse',
  unknown: 'Sin datos suficientes',
};

const severity: Record<StatusLevel, number> = {
  excellent: 0,
  good: 1,
  caution: 2,
  soon: 3,
  overdue: 4,
  unknown: -1,
};

const levelFromKm = (remainingKm: number): StatusLevel => {
  if (remainingKm <= 0) return 'overdue';
  if (remainingKm <= 500) return 'soon';
  if (remainingKm <= 1500) return 'caution';
  if (remainingKm <= 3000) return 'good';
  return 'excellent';
};

const levelFromDays = (remainingDays: number): StatusLevel => {
  if (remainingDays <= 0) return 'overdue';
  if (remainingDays <= 14) return 'soon';
  if (remainingDays <= 30) return 'caution';
  if (remainingDays <= 60) return 'good';
  return 'excellent';
};

const worstLevel = (a: StatusLevel, b: StatusLevel): StatusLevel => {
  if (a === 'unknown') return b;
  if (b === 'unknown') return a;
  return severity[a] >= severity[b] ? a : b;
};

/**
 * Calcula el nivel combinando kilometros y dias restantes. Se queda con el
 * criterio mas urgente de los dos para no ocultar un vencimiento.
 */
export const statusLevelFromRemaining = (
  remainingKm?: number | null,
  remainingDays?: number | null,
  status?: string | null,
): StatusLevel => {
  let level: StatusLevel =
    status === 'overdue'
      ? 'overdue'
      : status === 'due'
        ? 'soon'
        : status === 'upcoming'
          ? 'good'
          : 'unknown';
  if (remainingKm != null && Number.isFinite(remainingKm)) {
    level = worstLevel(level, levelFromKm(remainingKm));
  }
  if (remainingDays != null && Number.isFinite(remainingDays)) {
    level = worstLevel(level, levelFromDays(remainingDays));
  }
  return level;
};

export const statusLevelFromTone = (tone?: StatusLightTone): StatusLevel => {
  if (tone === 'success' || tone === 'primary') return 'good';
  if (tone === 'warning') return 'caution';
  if (tone === 'danger') return 'overdue';
  if (tone === 'info') return 'good';
  return 'unknown';
};

export const statusLevelColor = (level: StatusLevel): string => {
  const found = STATUS_LEVELS.find((item) => item.key === level);
  return found ? found.color : colors.textSoft;
};

/**
 * Semaforo visual de cinco niveles. Acepta `tone` por compatibilidad con las
 * pantallas anteriores y `level` para mostrar los estados intermedios.
 */
export const StatusLight: React.FC<{
  tone?: StatusLightTone;
  level?: StatusLevel;
  label?: string;
  showLabel?: boolean;
}> = ({ tone = 'neutral', level, label, showLabel = false }) => {
  const active = level ?? statusLevelFromTone(tone);
  const shown = label ?? (showLabel ? STATUS_LEVEL_LABELS[active] : undefined);
  return (
    <View style={styles.wrap}>
      <View style={styles.lamps}>
        {STATUS_LEVELS.map((lamp) => {
          const isActive = lamp.key === active;
          return (
            <View
              key={lamp.key}
              style={[
                styles.dot,
                {
                  backgroundColor: isActive ? lamp.color : colors.surfaceAlt,
                  borderColor: isActive ? lamp.color : colors.border,
                  opacity: isActive ? 1 : 0.35,
                  transform: [{ scale: isActive ? 1.18 : 1 }],
                },
              ]}
            />
          );
        })}
      </View>
      {shown ? (
        <Text style={[styles.label, { color: statusLevelColor(active) }]}>{shown}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
  },
  lamps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.primaryDark,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
  },
});
