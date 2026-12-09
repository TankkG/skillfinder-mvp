import { describe, expect, it } from 'vitest';
import {
  buildBacktest,
  buildDemandForecastCsv,
  linearRegression,
  monthLabel,
  predictValue,
  studentTPValue,
  tCritical95,
  type DemandForecastResult,
} from './demandForecast';

describe('regresion lineal de demanda', () => {
  it('calcula pendiente, intercepto y R2 de una serie perfecta', () => {
    const result = linearRegression([1, 2, 3, 4, 5]);

    expect(result.slope).toBeCloseTo(1, 6);
    expect(result.intercept).toBeCloseTo(0, 6);
    expect(result.r2).toBeCloseTo(1, 6);
    expect(result.adjustedR2).toBeCloseTo(1, 6);
    expect(result.n).toBe(5);
  });

  it('calcula los errores y el contraste de la pendiente', () => {
    const result = linearRegression([10, 14, 12, 20, 21, 25, 24, 30]);

    expect(result.slope).toBeGreaterThan(2);
    expect(result.mae).not.toBeNull();
    expect(result.rmse).not.toBeNull();
    expect(result.mape).not.toBeNull();
    expect(result.slopeStdError).not.toBeNull();
    expect(result.slopeConfidence).not.toBeNull();
    expect(result.slopeConfidence!.lower).toBeLessThan(result.slope);
    expect(result.slopeConfidence!.upper).toBeGreaterThan(result.slope);
    expect(result.slopePValue).not.toBeNull();
    expect(result.slopePValue!).toBeGreaterThanOrEqual(0);
    expect(result.slopePValue!).toBeLessThanOrEqual(1);
    expect(result.durbinWatson).not.toBeNull();
    expect(result.tCritical).toBe(tCritical95(result.n - 2));
  });

  it('detecta una tendencia plana sin dividir por cero', () => {
    const result = linearRegression([7, 7, 7, 7]);

    expect(result.slope).toBe(0);
    expect(result.r2).toBeNull();
    expect(result.adjustedR2).toBeNull();
    expect(result.mae).toBe(0);
    expect(predictValue(result, 5).value).toBe(7);
  });

  it('nunca devuelve predicciones negativas', () => {
    const result = linearRegression([10, 8, 6, 4, 2, 0]);
    const prediction = predictValue(result, 8);

    expect(prediction.value).toBeGreaterThanOrEqual(0);
    expect(prediction.lower).toBeGreaterThanOrEqual(0);
    expect(prediction.meanLower).toBeGreaterThanOrEqual(0);
  });

  it('etiqueta los meses en espanol', () => {
    expect(monthLabel('2026-01')).toBe('ene 2026');
    expect(monthLabel('2026-12')).toBe('dic 2026');
  });

  it('valida los meses con una regresion de respaldo (backtesting)', () => {
    const months = [
      '2025-01',
      '2025-02',
      '2025-03',
      '2025-04',
      '2025-05',
      '2025-06',
      '2025-07',
      '2025-08',
    ];
    const values = [10, 12, 14, 16, 18, 20, 22, 24];
    const backtest = buildBacktest(months, values);

    expect(backtest).not.toBeNull();
    expect(backtest!.trainPoints).toBe(6);
    expect(backtest!.testPoints).toBe(2);
    expect(backtest!.mae).toBeCloseTo(0, 6);
    expect(backtest!.predictions).toHaveLength(2);
  });

  it('calcula p-valores de t de Student conocidos', () => {
    // t=2.228 con 10 grados de libertad equivale, aprox., a p=0.05.
    expect(studentTPValue(2.228, 10)).toBeCloseTo(0.05, 2);
    expect(studentTPValue(0, 10)).toBeCloseTo(1, 6);
  });

  it('genera un CSV con las secciones del pronostico', () => {
    const result = {
      generatedAt: '2026-01-01T00:00:00.000Z',
      source: 'manual',
      basis: 'service',
      window: { from: '2025-01', to: '2025-12', months: 12 },
      series: [
        {
          month: '2025-01',
          label: 'ene 2025',
          total: 10,
          values: { MEC: 10, CHA: 0, GOM: 0, ELA: 0 },
        },
      ],
      categories: [],
      total: null,
    } as unknown as DemandForecastResult;

    const csv = buildDemandForecastCsv(result);

    expect(csv).toContain('Reporte de regresion lineal de demanda');
    expect(csv).toContain('Historico,Mes,Total');
    expect(csv).toContain('ene 2025');
  });
});
