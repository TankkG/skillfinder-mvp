import type { MaintenanceReminder } from '@skillfinder/shared';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import {
  STATUS_LEVEL_LABELS,
  statusLevelColor,
  statusLevelFromRemaining,
  type StatusLevel,
} from './StatusLight';

/**
 * Ventanas usadas solo para dibujar la barra. El nivel y el estado reales
 * salen de los kilometros/dias restantes que calcula la API; estos valores
 * unicamente convierten el margen restante en un porcentaje visual.
 */
const KM_WINDOW = 5000;
const DAY_WINDOW = 180;

const clampPercent = (value: number): number =>
  Math.max(0, Math.min(100, value));

const percentFor = (remaining: number, window: number): number =>
  clampPercent((remaining / window) * 100);

export interface MaintenanceHealth {
  level: StatusLevel;
  percent: number;
  known: boolean;
}

export const maintenanceHealth = (
  reminder?: MaintenanceReminder | null,
): MaintenanceHealth => {
  if (!reminder) return { level: 'unknown', percent: 0, known: false };

  const { remainingKm, remainingDays, status } = reminder;
  const parts: number[] = [];
  if (remainingKm != null && Number.isFinite(remainingKm)) {
    parts.push(percentFor(remainingKm, KM_WINDOW));
  }
  if (remainingDays != null && Number.isFinite(remainingDays)) {
    parts.push(percentFor(remainingDays, DAY_WINDOW));
  }
  if (parts.length === 0) {
    return { level: 'unknown', percent: 0, known: false };
  }

  const level = statusLevelFromRemaining(remainingKm, remainingDays, status);
  let percent = Math.min(...parts);
  if (status === 'overdue') percent = 0;
  if (status === 'due') percent = Math.min(percent, 15);

  return { level, percent, known: true };
};

const remainingText = (reminder: MaintenanceReminder): string => {
  const parts: string[] = [];
  if (reminder.remainingKm != null && Number.isFinite(reminder.remainingKm)) {
    parts.push(
      reminder.remainingKm <= 0
        ? `Vencido por ${Math.abs(reminder.remainingKm).toLocaleString()} km`
        : `Faltan ${reminder.remainingKm.toLocaleString()} km`,
    );
  }
  if (
    reminder.remainingDays != null &&
    Number.isFinite(reminder.remainingDays)
  ) {
    parts.push(
      reminder.remainingDays <= 0
        ? `Vencido por ${Math.abs(reminder.remainingDays)} dias`
        : `${reminder.remainingDays} dias`,
    );
  }
  return parts.join(' · ');
};

/**
 * Barra de salud del mantenimiento. Verde cuando el servicio esta al dia,
 * amarilla/naranja cuando se acerca y roja cuando ya vencio. El ancho baja a
 * medida que pasan los kilometros o los dias.
 */
export const MaintenanceHealthBar: React.FC<{
  reminder?: MaintenanceReminder | null;
  compact?: boolean;
  showHint?: boolean;
}> = ({ reminder, compact = false, showHint = false }) => {
  const health = maintenanceHealth(reminder);
  const color = health.known
    ? statusLevelColor(health.level)
    : colors.textSoft;

  return (
    <View style={[styles.wrap, compact ? styles.compactWrap : null]}>
      <View style={styles.header}>
        <Text style={styles.heading} numberOfLines={1}>
          {compact ? 'Mantenimiento' : 'Salud del mantenimiento'}
        </Text>
        <Text style={[styles.percent, { color }]}>
          {health.known ? `${Math.round(health.percent)}%` : 'Sin datos'}
        </Text>
      </View>

      <View style={styles.track}>
        {health.known ? (
          <View
            style={[
              styles.fill,
              {
                width: `${Math.max(health.percent, 2)}%`,
                backgroundColor: color,
              },
            ]}
          />
        ) : null}
      </View>

      <View style={styles.footer}>
        <Text
          style={[styles.status, { color }]}
          numberOfLines={compact ? 1 : 2}
        >
          {health.known
            ? STATUS_LEVEL_LABELS[health.level]
            : 'Sin recordatorio programado'}
        </Text>
        {health.known ? (
          <Text style={styles.remaining} numberOfLines={1}>
            {remainingText(reminder!)}
          </Text>
        ) : null}
      </View>

      {!compact && reminder?.label ? (
        <Text style={styles.service} numberOfLines={1}>
          Proximo servicio: {reminder.label}
        </Text>
      ) : null}

      {!compact && !health.known && showHint ? (
        <Text style={styles.hint}>
          Registra un mantenimiento con proximo intervalo para activar la
          barra. Cuando lo completes, la barra vuelve a verde.
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  compactWrap: {
    padding: spacing.sm,
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heading: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  percent: {
    fontSize: 13,
    fontWeight: '800',
  },
  track: {
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryDark,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  status: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  remaining: {
    color: colors.textSoft,
    fontSize: 11,
    flexShrink: 0,
  },
  service: {
    color: colors.textMuted,
    fontSize: 12,
  },
  hint: {
    color: colors.textSoft,
    fontSize: 11,
    lineHeight: 16,
  },
});
