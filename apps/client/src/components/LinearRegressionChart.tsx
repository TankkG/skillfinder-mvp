import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type {
  DemandForecastValue,
  DemandHistoryPoint,
} from '../api/types';
import { colors } from '../theme';

const PADDING_LEFT = 34;
const PADDING_RIGHT = 10;
const PADDING_TOP = 12;
const PADDING_BOTTOM = 26;

interface SegmentProps {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  thickness?: number;
  opacity?: number;
}

const Segment: React.FC<SegmentProps> = ({
  x1,
  y1,
  x2,
  y2,
  color,
  thickness = 2,
  opacity = 1,
}) => {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (x1 + x2) / 2 - length / 2,
        top: (y1 + y2) / 2 - thickness / 2,
        width: length,
        height: thickness,
        borderRadius: thickness / 2,
        backgroundColor: color,
        opacity,
        transform: [{ rotate: `${angle}deg` }],
      }}
    />
  );
};

interface LinearRegressionChartProps {
  history: DemandHistoryPoint[];
  forecast: DemandForecastValue[];
  color: string;
  height?: number;
}

export const LinearRegressionChart: React.FC<
  LinearRegressionChartProps
> = ({ history, forecast, color, height = 220 }) => {
  const [width, setWidth] = useState(0);

  const onLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  };

  const points = history.length + forecast.length;
  const values = [
    ...history.map((point) => point.actual),
    ...history.map((point) => point.fitted),
    ...forecast.map((point) => point.requests),
    ...forecast.map((point) => point.upper),
  ];
  const rawMax = Math.max(1, ...values);
  const maxValue = Math.max(5, Math.ceil(rawMax / 5) * 5);

  const innerWidth = Math.max(0, width - PADDING_LEFT - PADDING_RIGHT);
  const innerHeight = Math.max(0, height - PADDING_TOP - PADDING_BOTTOM);

  const xAt = (index: number) =>
    PADDING_LEFT +
    (points <= 1 ? 0 : (index / (points - 1)) * innerWidth);

  const yAt = (value: number) =>
    PADDING_TOP + innerHeight - (Math.max(0, value) / maxValue) * innerHeight;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) =>
    Math.round(maxValue * ratio),
  );

  const labelStep = Math.max(1, Math.ceil(points / 6));

  return (
    <View style={{ width: '100%' }} onLayout={onLayout}>
      <View style={{ height, width: '100%' }}>
        {width > 0 ? (
          <>
            {ticks.map((tick, index) => (
              <React.Fragment key={`tick-${index}`}>
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: PADDING_LEFT,
                    right: PADDING_RIGHT,
                    top: yAt(tick),
                    height: 1,
                    backgroundColor: colors.border,
                    opacity: index === 0 ? 0.9 : 0.45,
                  }}
                />
                <Text
                  style={[
                    styles.axisLabel,
                    {
                      position: 'absolute',
                      left: 0,
                      width: PADDING_LEFT - 6,
                      top: yAt(tick) - 7,
                      textAlign: 'right',
                    },
                  ]}
                >
                  {tick}
                </Text>
              </React.Fragment>
            ))}

            {history.slice(0, -1).map((point, index) => (
              <Segment
                key={`actual-${point.month}`}
                x1={xAt(index)}
                y1={yAt(point.actual)}
                x2={xAt(index + 1)}
                y2={yAt(history[index + 1].actual)}
                color={color}
                thickness={2.5}
              />
            ))}
            {history.slice(0, -1).map((point, index) => (
              <Segment
                key={`fit-${point.month}`}
                x1={xAt(index)}
                y1={yAt(point.fitted)}
                x2={xAt(index + 1)}
                y2={yAt(history[index + 1].fitted)}
                color={color}
                thickness={2}
                opacity={0.42}
              />
            ))}

            {history.map((point, index) => (
              <View
                key={`dot-${point.month}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: xAt(index) - 3.5,
                  top: yAt(point.actual) - 3.5,
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: color,
                  borderWidth: 1,
                  borderColor: colors.surface,
                }}
              />
            ))}

            {history.length > 0 && forecast.length > 0 ? (
              <Segment
                x1={xAt(history.length - 1)}
                y1={yAt(history[history.length - 1].actual)}
                x2={xAt(history.length)}
                y2={yAt(forecast[0].requests)}
                color={color}
                thickness={2}
                opacity={0.7}
              />
            ) : null}
            {forecast.slice(0, -1).map((point, index) => (
              <Segment
                key={`forecast-${point.month}`}
                x1={xAt(history.length + index)}
                y1={yAt(point.requests)}
                x2={xAt(history.length + index + 1)}
                y2={yAt(forecast[index + 1].requests)}
                color={color}
                thickness={2}
                opacity={0.7}
              />
            ))}
            {forecast.map((point, index) => {
              const bandTop = yAt(point.upper);
              const bandBottom = yAt(point.lower);
              const bandWidth = Math.max(
                6,
                Math.min(26, innerWidth / Math.max(1, points * 2)),
              );
              return (
                <View
                  key={`band-${point.month}`}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: xAt(history.length + index) - bandWidth / 2,
                    top: bandTop,
                    width: bandWidth,
                    height: Math.max(1, bandBottom - bandTop),
                    backgroundColor: color,
                    opacity: 0.14,
                    borderRadius: 3,
                  }}
                />
              );
            })}
            {forecast.map((point, index) => (
              <View
                key={`forecast-dot-${point.month}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: xAt(history.length + index) - 4,
                  top: yAt(point.requests) - 4,
                  width: 8,
                  height: 8,
                  backgroundColor: colors.surface,
                  borderWidth: 2,
                  borderColor: color,
                  transform: [{ rotate: '45deg' }],
                }}
              />
            ))}

            {[...history.map((point) => point.label), ...forecast.map((point) => point.label)].map(
              (label, index) =>
                index % labelStep === 0 || index === points - 1 ? (
                  <Text
                    key={`xlabel-${label}-${index}`}
                    numberOfLines={1}
                    style={[
                      styles.axisLabel,
                      {
                        position: 'absolute',
                        left: xAt(index) - 28,
                        width: 56,
                        top: height - PADDING_BOTTOM + 6,
                        textAlign: 'center',
                      },
                    ]}
                  >
                    {label}
                  </Text>
                ) : null,
            )}
          </>
        ) : null}
      </View>
    </View>
  );
};

export const CHART_LEGEND = [
  { key: 'actual', label: 'Historico', opacity: 1, dashed: false },
  { key: 'fit', label: 'Regresion', opacity: 0.42, dashed: true },
  { key: 'forecast', label: 'Proyeccion', opacity: 0.7, dashed: true },
  { key: 'band', label: 'Banda 95%', opacity: 0.18, dashed: false },
] as const;

const styles = StyleSheet.create({
  axisLabel: {
    color: colors.textMuted,
    fontSize: 9,
  },
});
