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

const toneColor = (tone: StatusLightTone): string => {
  if (tone === 'success' || tone === 'primary') return colors.success;
  if (tone === 'warning') return colors.warning;
  if (tone === 'danger') return colors.danger;
  if (tone === 'info') return colors.info;
  return colors.textSoft;
};

const activeKey = (tone: StatusLightTone): 'success' | 'warning' | 'danger' | null => {
  if (tone === 'success' || tone === 'info' || tone === 'primary') return 'success';
  if (tone === 'warning') return 'warning';
  if (tone === 'danger') return 'danger';
  return null;
};

/**
 * Semaforo visual de tres luces:
 * verde = aun usable, amarillo = precaucion, rojo = requiere atencion ya.
 */
export const StatusLight: React.FC<{
  tone: StatusLightTone;
  label?: string;
}> = ({ tone, label }) => {
  const active = activeKey(tone);
  const lamps: Array<{ key: 'danger' | 'warning' | 'success'; color: string }> = [
    { key: 'danger', color: colors.danger },
    { key: 'warning', color: colors.warning },
    { key: 'success', color: colors.success },
  ];
  return (
    <View style={styles.wrap}>
      <View style={styles.lamps}>
        {lamps.map((lamp) => {
          const isActive = lamp.key === active;
          return (
            <View
              key={lamp.key}
              style={[
                styles.dot,
                {
                  backgroundColor: isActive ? lamp.color : colors.surfaceAlt,
                  borderColor: isActive ? lamp.color : colors.border,
                  opacity: isActive ? 1 : 0.4,
                },
              ]}
            />
          );
        })}
      </View>
      {label ? (
        <Text style={[styles.label, { color: toneColor(tone) }]}>{label}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  lamps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 3,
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
  },
});
