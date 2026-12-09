import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type { DemandResidualPoint } from '../api/types';
import { colors } from '../theme';

const PADDING_LEFT = 34;
const PADDING_RIGHT = 10;
const PADDING_TOP = 10;
const PADDING_BOTTOM = 26;

interface ResidualChartProps {
  points: DemandResidualPoint[];
  height?: number;
  color?: string;
}

/**
 * Grafico de residuos hecho solo con Views (sin librerias nuevas).
 * Cada barra representa la diferencia entre el valor real y la recta ajustada;
 * la linea central es el cero. Las barras rojas son valores atipicos.
 */
export const ResidualChart: React.FC<ResidualChartProps> = ({
  points,
  height = 180,
  color = colors.info,
}) => {
  const [width, setWidth] = useState(0);

  const onLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  };

  const maxAbs = Math.max(
    1,
    ...points.map((point) => Math.abs(point.residual)),
  );
  const innerWidth = Math.max(0, width - PADDING_LEFT - PADDING_RIGHT);
  const innerHeight = Math.max(0, height - PADDING_TOP - PADDING_BOTTOM);
  const zeroY = PADDING_TOP + innerHeight / 2;
  const slot = points.length ? innerWidth / points.length : innerWidth;
  const barWidth = Math.max(4, Math.min(22, slot * 0.55));
  const labelStep = Math.max(1, Math.ceil(points.length / 6));

  return (
    <View style={{ width: '100%' }} onLayout={onLayout}>
      <View style={{ height, width: '100%' }}>
        {width > 0 ? (
          <>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: PADDING_LEFT,
                right: PADDING_RIGHT,
                top: zeroY,
                height: 1,
                backgroundColor: colors.borderStrong,
              }}
            />
            <Text
              style={[
                styles.axisLabel,
                {
                  position: 'absolute',
                  left: 0,
                  width: PADDING_LEFT - 6,
                  top: zeroY - 7,
                  textAlign: 'right',
                },
              ]}
            >
              0
            </Text>
            <Text
              style={[
                styles.axisLabel,
                {
                  position: 'absolute',
                  left: 0,
                  width: PADDING_LEFT - 6,
                  top: PADDING_TOP - 2,
                  textAlign: 'right',
                },
              ]}
            >
              +{Math.round(maxAbs)}
            </Text>
            <Text
              style={[
                styles.axisLabel,
                {
                  position: 'absolute',
                  left: 0,
                  width: PADDING_LEFT - 6,
                  top: PADDING_TOP + innerHeight - 10,
                  textAlign: 'right',
                },
              ]}
            >
              -{Math.round(maxAbs)}
            </Text>

            {points.map((point, index) => {
              const magnitude =
                (Math.abs(point.residual) / maxAbs) * (innerHeight / 2);
              const top =
                point.residual >= 0 ? zeroY - magnitude : zeroY;
              return (
                <View
                  key={`bar-${point.month}`}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left:
                      PADDING_LEFT +
                      slot * index +
                      (slot - barWidth) / 2,
                    top,
                    width: barWidth,
                    height: Math.max(1, magnitude),
                    borderRadius: 3,
                    backgroundColor: point.outlier ? colors.danger : color,
                    opacity: point.outlier ? 1 : 0.8,
                  }}
                />
              );
            })}

            {points.map((point, index) =>
              index % labelStep === 0 || index === points.length - 1 ? (
                <Text
                  key={`label-${point.month}`}
                  numberOfLines={1}
                  style={[
                    styles.axisLabel,
                    {
                      position: 'absolute',
                      left: PADDING_LEFT + slot * index - 24,
                      width: 48,
                      top: height - PADDING_BOTTOM + 6,
                      textAlign: 'center',
                    },
                  ]}
                >
                  {point.label}
                </Text>
              ) : null,
            )}
          </>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  axisLabel: {
    color: colors.textMuted,
    fontSize: 9,
  },
});
