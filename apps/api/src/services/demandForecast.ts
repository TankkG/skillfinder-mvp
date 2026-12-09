import { DateTime } from 'luxon';
import { env } from '../config/env';
import { Booking, DemandObservation } from '../models';
import type { DemandObservationSource } from '../models/analytics';
import { ApiError } from '../utils/errors';

export const DEMAND_CATEGORY_CODES = ['MEC', 'CHA', 'GOM', 'ELA'] as const;
export type DemandCategoryCode = (typeof DEMAND_CATEGORY_CODES)[number];

export const DEMAND_CATEGORY_LABELS: Record<DemandCategoryCode, string> = {
  MEC: 'Mecanicos',
  CHA: 'Chaperos',
  GOM: 'Gomeros',
  ELA: 'Electricistas',
};

export const DEMAND_TREND_LABELS = [
  'creciente',
  'decreciente',
  'estable',
] as const;
export type DemandTrend = (typeof DEMAND_TREND_LABELS)[number];

export const DEMAND_SOURCES = ['auto', 'bookings', 'manual'] as const;
export type DemandSource = (typeof DEMAND_SOURCES)[number];
export const DEMAND_BASES = ['service', 'request'] as const;
export type DemandBasis = (typeof DEMAND_BASES)[number];

export interface DemandForecastOptions {
  source?: DemandSource;
  basis?: DemandBasis;
  months?: number;
  horizon?: number;
  timezone?: string;
}

export interface ConfidenceInterval {
  lower: number;
  upper: number;
}

export interface RegressionResult {
  n: number;
  slope: number;
  intercept: number;
  r2: number | null;
  adjustedR2: number | null;
  fitted: number[];
  residuals: number[];
  sse: number;
  sst: number;
  ssr: number;
  meanX: number;
  meanY: number;
  standardError: number | null;
  sxx: number;
  slopeStdError: number | null;
  interceptStdError: number | null;
  slopeT: number | null;
  interceptT: number | null;
  slopePValue: number | null;
  interceptPValue: number | null;
  slopeConfidence: ConfidenceInterval | null;
  interceptConfidence: ConfidenceInterval | null;
  mae: number | null;
  mse: number | null;
  rmse: number | null;
  mape: number | null;
  durbinWatson: number | null;
  fStatistic: number | null;
  fPValue: number | null;
  tCritical: number | null;
}

export interface PredictionResult {
  value: number;
  lower: number;
  upper: number;
  meanLower: number;
  meanUpper: number;
}

export interface ForecastValue {
  month: string;
  label: string;
  requests: number;
  lower: number;
  upper: number;
  meanLower: number;
  meanUpper: number;
}

export interface DemandHistoryPoint {
  month: string;
  label: string;
  actual: number;
  fitted: number;
}

export interface DemandResidualPoint {
  month: string;
  label: string;
  actual: number;
  fitted: number;
  residual: number;
  residualPct: number | null;
  standardized: number | null;
  outlier: boolean;
}

export interface DemandBacktestPoint {
  month: string;
  label: string;
  actual: number;
  predicted: number;
  error: number;
  errorPct: number | null;
}

export interface DemandBacktest {
  trainPoints: number;
  testPoints: number;
  mae: number;
  rmse: number;
  mape: number | null;
  predictions: DemandBacktestPoint[];
}

export interface DemandStatistics {
  adjustedR2: number | null;
  residualStdError: number | null;
  slopeStdError: number | null;
  interceptStdError: number | null;
  slopeT: number | null;
  slopePValue: number | null;
  slopeConfidence: ConfidenceInterval | null;
  interceptConfidence: ConfidenceInterval | null;
  fStatistic: number | null;
  fPValue: number | null;
  mae: number | null;
  mse: number | null;
  rmse: number | null;
  mape: number | null;
  durbinWatson: number | null;
  significant: boolean;
  significance: 'alta' | 'media' | 'baja' | 'no significativa';
  totalResidual: number;
  maxResidual: number;
  outliers: number;
}

export interface DemandModel {
  code: DemandCategoryCode | 'TOTAL';
  label: string;
  totalRequests: number;
  averagePerMonth: number;
  slope: number;
  intercept: number;
  r2: number | null;
  adjustedR2: number | null;
  trend: DemandTrend;
  growthPct: number | null;
  annualizedGrowth: number | null;
  dataPoints: number;
  confidence: 'alta' | 'media' | 'baja';
  statistics: DemandStatistics;
  history: DemandHistoryPoint[];
  residuals: DemandResidualPoint[];
  backtest: DemandBacktest | null;
  nextMonth: ForecastValue & { changePct: number | null };
  forecast: ForecastValue[];
  forecastTotal: number;
  peakForecast: ForecastValue | null;
  lowestForecast: ForecastValue | null;
  scenarios: {
    pessimistic: number;
    base: number;
    optimistic: number;
  };
}

export interface DemandSeriesPoint {
  month: string;
  label: string;
  total: number;
  values: Record<DemandCategoryCode, number>;
}

export interface DemandForecastResult {
  requestedSource: DemandSource;
  source: 'bookings' | 'manual';
  basis: DemandBasis;
  generatedAt: string;
  timezone: string;
  window: {
    requestedMonths: number;
    windowStart: string;
    windowEnd: string;
    from: string;
    to: string;
    months: number;
    horizon: number;
  };
  series: DemandSeriesPoint[];
  totalsByCategory: Record<DemandCategoryCode, number>;
  categories: DemandModel[];
  total: DemandModel | null;
  summary: {
    totalRequests: number;
    averageMonthly: number;
    activeMonths: number;
    mostDemanded: {
      code: DemandCategoryCode;
      label: string;
      total: number;
      sharePct: number;
    } | null;
    nextMonthTotal: number;
    nextMonthTop: {
      code: DemandCategoryCode;
      label: string;
      requests: number;
    } | null;
    trendOverall: DemandTrend;
    forecastTotal: number;
    scenarioRange: { pessimistic: number; base: number; optimistic: number };
  };
  dataQuality: {
    level: 'good' | 'limited' | 'insufficient';
    message: string;
    monthsWithData: number;
    minimumRecommended: number;
  };
  globalDiagnostics: {
    categoriesSignificant: number;
    categoriesEvaluated: number;
    averageR2: number | null;
    averageMape: number | null;
    worstFit: { code: DemandCategoryCode; label: string; r2: number | null } | null;
    bestFit: { code: DemandCategoryCode; label: string; r2: number | null } | null;
    totalOutliers: number;
    backtestMape: number | null;
  };
  recommendations: string[];
  manualSeries: {
    total: number;
    months: number;
    requests: number;
    sources: DemandObservationSource[];
    latestMonth: string | null;
  };
  demo: {
    available: boolean;
    loaded: boolean;
  };
}

const MONTH_LABELS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const clampInt = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round(value)));

export const monthLabel = (month: string): string => {
  const [year, index] = month.split('-');
  const name = MONTH_LABELS[Number(index) - 1] ?? month;
  return `${name} ${year}`;
};

const sum = (values: number[]): number =>
  values.reduce((total, value) => total + value, 0);

const mean = (values: number[]): number =>
  values.length ? sum(values) / values.length : 0;

/* ------------------------------------------------------------------------- */
/* Distribuciones estadisticas (t de Student y F)                            */
/* ------------------------------------------------------------------------- */

const logGamma = (value: number): number => {
  const coefficients = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (value < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * value)) - logGamma(1 - value);
  }
  let x = 0.99999999999980993;
  const z = value - 1;
  for (let index = 0; index < coefficients.length; index += 1) {
    x += coefficients[index] / (z + index + 1);
  }
  const t = z + coefficients.length - 0.5;
  return (
    0.5 * Math.log(2 * Math.PI) +
    (z + 0.5) * Math.log(t) -
    t +
    Math.log(x)
  );
};

const betaContinuedFraction = (a: number, b: number, x: number): number => {
  const maxIterations = 240;
  const epsilon = 3e-12;
  const tiny = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;

  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    const m2 = 2 * iteration;
    let aa =
      (iteration * (b - iteration) * x) /
      ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;

    aa =
      (-(a + iteration) * (qab + iteration) * x) /
      ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < epsilon) break;
  }

  return h;
};

const regularizedIncompleteBeta = (
  x: number,
  a: number,
  b: number,
): number => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const logTerm =
    logGamma(a + b) -
    logGamma(a) -
    logGamma(b) +
    a * Math.log(x) +
    b * Math.log(1 - x);
  const front = Math.exp(logTerm);
  if (x < (a + 1) / (a + b + 2)) {
    return (front * betaContinuedFraction(a, b, x)) / a;
  }
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
};

/** Valor p de dos colas para una t de Student. */
export const studentTPValue = (t: number, degreesOfFreedom: number): number => {
  if (degreesOfFreedom <= 0) return 1;
  const x = degreesOfFreedom / (degreesOfFreedom + t * t);
  return Math.min(1, Math.max(0, regularizedIncompleteBeta(x, degreesOfFreedom / 2, 0.5)));
};

/** Valor critico t para un intervalo de confianza del 95%. */
export const tCritical95 = (degreesOfFreedom: number): number | null => {
  if (degreesOfFreedom <= 0) return null;
  const table: Record<number, number> = {
    1: 12.706,
    2: 4.303,
    3: 3.182,
    4: 2.776,
    5: 2.571,
    6: 2.447,
    7: 2.365,
    8: 2.306,
    9: 2.262,
    10: 2.228,
    11: 2.201,
    12: 2.179,
    13: 2.16,
    14: 2.145,
    15: 2.131,
    16: 2.12,
    17: 2.11,
    18: 2.101,
    19: 2.093,
    20: 2.086,
    21: 2.08,
    22: 2.074,
    23: 2.069,
    24: 2.064,
    25: 2.06,
    26: 2.056,
    27: 2.052,
    28: 2.048,
    29: 2.045,
    30: 2.042,
    40: 2.021,
    60: 2.0,
    120: 1.98,
  };
  if (table[degreesOfFreedom]) return table[degreesOfFreedom];
  if (degreesOfFreedom <= 30) return 2.042;
  if (degreesOfFreedom <= 40) return 2.021;
  if (degreesOfFreedom <= 60) return 2.0;
  if (degreesOfFreedom <= 120) return 1.98;
  return 1.96;
};

/** Valor p de una F de Snedecor (cola superior). */
export const fPValue = (
  statistic: number,
  df1: number,
  df2: number,
): number | null => {
  if (!Number.isFinite(statistic) || statistic <= 0 || df1 <= 0 || df2 <= 0) {
    return null;
  }
  const x = df2 / (df2 + df1 * statistic);
  return Math.min(1, Math.max(0, regularizedIncompleteBeta(x, df2 / 2, df1 / 2)));
};

/* ------------------------------------------------------------------------- */
/* Regresion lineal simple                                                    */
/* ------------------------------------------------------------------------- */

export const linearRegression = (values: number[]): RegressionResult => {
  const n = values.length;
  const xs = values.map((_, index) => index + 1);
  const meanX = n ? sum(xs) / n : 0;
  const meanY = n ? sum(values) / n : 0;

  let sxx = 0;
  let sxy = 0;
  for (let index = 0; index < n; index += 1) {
    const dx = xs[index] - meanX;
    sxx += dx * dx;
    sxy += dx * (values[index] - meanY);
  }

  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;
  const fitted = xs.map((x) => intercept + slope * x);
  const residuals = values.map((value, index) => value - fitted[index]);
  const sse = sum(residuals.map((value) => value * value));
  const sst = sum(values.map((value) => (value - meanY) ** 2));
  const ssr = Math.max(0, sst - sse);
  const r2 = n >= 2 && sst > 0 ? 1 - sse / sst : null;
  const residualDf = n - 2;
  const mse = residualDf > 0 ? sse / residualDf : null;
  const standardError = mse !== null ? Math.sqrt(mse) : null;
  const adjustedR2 =
    r2 !== null && residualDf > 0
      ? 1 - ((1 - r2) * (n - 1)) / residualDf
      : null;

  const slopeStdError =
    standardError !== null && sxx > 0
      ? standardError / Math.sqrt(sxx)
      : null;
  const interceptStdError =
    standardError !== null && sxx > 0
      ? standardError * Math.sqrt(1 / n + (meanX * meanX) / sxx)
      : null;

  const slopeT =
    slopeStdError !== null && slopeStdError > 0
      ? slope / slopeStdError
      : null;
  const interceptT =
    interceptStdError !== null && interceptStdError > 0
      ? intercept / interceptStdError
      : null;
  const slopePValue =
    slopeT !== null && residualDf > 0
      ? studentTPValue(slopeT, residualDf)
      : null;
  const interceptPValue =
    interceptT !== null && residualDf > 0
      ? studentTPValue(interceptT, residualDf)
      : null;
  const tCritical = tCritical95(residualDf);

  const slopeConfidence =
    slopeStdError !== null && tCritical !== null
      ? {
          lower: slope - tCritical * slopeStdError,
          upper: slope + tCritical * slopeStdError,
        }
      : null;
  const interceptConfidence =
    interceptStdError !== null && tCritical !== null
      ? {
          lower: intercept - tCritical * interceptStdError,
          upper: intercept + tCritical * interceptStdError,
        }
      : null;

  const absoluteResiduals = residuals.map((value) => Math.abs(value));
  const mae = n ? mean(absoluteResiduals) : null;
  const rmse = n ? Math.sqrt(sse / n) : null;
  const mapePairs = values
    .map((actual, index) => ({ actual, residual: residuals[index] }))
    .filter((item) => item.actual > 0);
  const mape = mapePairs.length
    ? mean(mapePairs.map((item) => Math.abs(item.residual / item.actual) * 100))
    : null;

  let durbinWatson: number | null = null;
  if (n >= 2 && sse > 0) {
    let numerator = 0;
    for (let index = 1; index < n; index += 1) {
      numerator += (residuals[index] - residuals[index - 1]) ** 2;
    }
    durbinWatson = numerator / sse;
  }

  const fStatistic =
    residualDf > 0 && sse > 0 ? ssr / (sse / residualDf) : null;
  const fP =
    fStatistic !== null ? fPValue(fStatistic, 1, residualDf) : sse === 0 && ssr > 0 ? 0 : null;

  return {
    n,
    slope,
    intercept,
    r2,
    adjustedR2,
    fitted,
    residuals,
    sse,
    sst,
    ssr,
    meanX,
    meanY,
    standardError,
    sxx,
    slopeStdError,
    interceptStdError,
    slopeT,
    interceptT,
    slopePValue,
    interceptPValue,
    slopeConfidence,
    interceptConfidence,
    mae,
    mse,
    rmse,
    mape,
    durbinWatson,
    fStatistic,
    fPValue: fP,
    tCritical,
  };
};

const trendFromSlope = (slope: number): DemandTrend => {
  if (Math.abs(slope) < 0.05) return 'estable';
  return slope > 0 ? 'creciente' : 'decreciente';
};

const confidenceFrom = (
  n: number,
  r2: number | null,
): 'alta' | 'media' | 'baja' => {
  if (n < 3) return 'baja';
  if (n >= 6 && r2 !== null && r2 >= 0.6) return 'alta';
  if (r2 !== null && r2 >= 0.35) return 'media';
  return 'baja';
};

const significanceFrom = (
  pValue: number | null,
  n: number,
): DemandStatistics['significance'] => {
  if (n < 3 || pValue === null) return 'no significativa';
  if (pValue <= 0.05) return 'alta';
  if (pValue <= 0.1) return 'media';
  if (pValue <= 0.2) return 'baja';
  return 'no significativa';
};

const roundPrediction = (value: number): number => Math.max(0, Math.round(value));

export const predictValue = (
  regression: RegressionResult,
  x: number,
): PredictionResult => {
  const value = regression.intercept + regression.slope * x;
  if (
    regression.standardError === null ||
    regression.n < 3 ||
    regression.sxx <= 0
  ) {
    const rounded = roundPrediction(value);
    return {
      value: rounded,
      lower: rounded,
      upper: rounded,
      meanLower: rounded,
      meanUpper: rounded,
    };
  }

  const distance = (x - regression.meanX) ** 2 / regression.sxx;
  const tCritical = regression.tCritical ?? 1.96;
  const meanError =
    regression.standardError * Math.sqrt(1 / regression.n + distance);
  const predictionError =
    regression.standardError * Math.sqrt(1 + 1 / regression.n + distance);
  const predictionMargin = tCritical * predictionError;
  const meanMargin = tCritical * meanError;

  return {
    value: roundPrediction(value),
    lower: roundPrediction(value - predictionMargin),
    upper: roundPrediction(value + predictionMargin),
    meanLower: roundPrediction(value - meanMargin),
    meanUpper: roundPrediction(value + meanMargin),
  };
};

/* ------------------------------------------------------------------------- */
/* Diagnosticos por modelo                                                    */
/* ------------------------------------------------------------------------- */

const buildResiduals = (
  months: string[],
  values: number[],
  regression: RegressionResult,
): DemandResidualPoint[] =>
  months.map((month, index) => {
    const actual = values[index];
    const fitted = regression.fitted[index];
    const residual = values[index] - fitted;
    const standardized =
      regression.standardError !== null && regression.standardError > 0
        ? residual / regression.standardError
        : null;
    return {
      month,
      label: monthLabel(month),
      actual,
      fitted: roundPrediction(fitted),
      residual,
      residualPct: actual > 0 ? (residual / actual) * 100 : null,
      standardized,
      outlier:
        standardized !== null && Math.abs(standardized) > 2,
    };
  });

/**
 * Validacion retrospectiva (holdout): entrena la recta con los primeros meses
 * y comprueba su error contra los ultimos meses reales. Es la forma mas honesta
 * de saber si la regresion generaliza fuera de los datos usados para ajustarla.
 */
export const buildBacktest = (
  months: string[],
  values: number[],
): DemandBacktest | null => {
  const n = values.length;
  if (n < 4) return null;
  const testPoints = Math.min(3, Math.max(1, Math.floor(n / 4)));
  const trainPoints = n - testPoints;
  if (trainPoints < 3) return null;

  const regression = linearRegression(values.slice(0, trainPoints));
  const rawPredictions = months
    .slice(trainPoints)
    .map((_, index) => {
      const actualIndex = trainPoints + index;
      const predicted =
        regression.intercept + regression.slope * (actualIndex + 1);
      return {
        month: months[actualIndex],
        label: monthLabel(months[actualIndex]),
        actual: values[actualIndex],
        predictedRaw: predicted,
      };
    });

  const errors = rawPredictions.map((item) => item.actual - item.predictedRaw);
  const absoluteErrors = errors.map((value) => Math.abs(value));
  const mapePairs = rawPredictions
    .map((item, index) => ({ actual: item.actual, error: errors[index] }))
    .filter((item) => item.actual > 0);

  return {
    trainPoints,
    testPoints,
    mae: mean(absoluteErrors),
    rmse: Math.sqrt(mean(errors.map((value) => value * value))),
    mape: mapePairs.length
      ? mean(mapePairs.map((item) => Math.abs(item.error / item.actual) * 100))
      : null,
    predictions: rawPredictions.map((item, index) => ({
      month: item.month,
      label: item.label,
      actual: item.actual,
      predicted: roundPrediction(item.predictedRaw),
      error: errors[index],
      errorPct: item.actual > 0 ? (errors[index] / item.actual) * 100 : null,
    })),
  };
};

const buildStatistics = (
  regression: RegressionResult,
  residuals: DemandResidualPoint[],
): DemandStatistics => {
  const outliers = residuals.filter((item) => item.outlier).length;
  const significance = significanceFrom(regression.slopePValue, regression.n);
  return {
    adjustedR2: regression.adjustedR2,
    residualStdError: regression.standardError,
    slopeStdError: regression.slopeStdError,
    interceptStdError: regression.interceptStdError,
    slopeT: regression.slopeT,
    slopePValue: regression.slopePValue,
    slopeConfidence: regression.slopeConfidence,
    interceptConfidence: regression.interceptConfidence,
    fStatistic: regression.fStatistic,
    fPValue: regression.fPValue,
    mae: regression.mae,
    mse: regression.mse,
    rmse: regression.rmse,
    mape: regression.mape,
    durbinWatson: regression.durbinWatson,
    significant: regression.slopePValue !== null && regression.slopePValue <= 0.05,
    significance,
    totalResidual: sum(residuals.map((item) => item.residual)),
    maxResidual: residuals.length
      ? Math.max(...residuals.map((item) => Math.abs(item.residual)))
      : 0,
    outliers,
  };
};

const buildModel = (
  code: DemandCategoryCode | 'TOTAL',
  label: string,
  months: string[],
  values: number[],
  horizon: number,
): DemandModel => {
  const regression = linearRegression(values);
  const lastIndex = values.length;
  const lastMonth = months[months.length - 1];
  const forecast: ForecastValue[] = [];

  for (let step = 1; step <= horizon; step += 1) {
    const prediction = predictValue(regression, lastIndex + step);
    const month = DateTime.fromFormat(lastMonth, 'yyyy-MM', {
      zone: env.DEFAULT_TIMEZONE,
    })
      .plus({ months: step })
      .toFormat('yyyy-MM');
    forecast.push({
      month,
      label: monthLabel(month),
      requests: prediction.value,
      lower: prediction.lower,
      upper: prediction.upper,
      meanLower: prediction.meanLower,
      meanUpper: prediction.meanUpper,
    });
  }

  const history: DemandHistoryPoint[] = months.map((month, index) => ({
    month,
    label: monthLabel(month),
    actual: values[index],
    fitted: roundPrediction(regression.fitted[index]),
  }));

  const residuals = buildResiduals(months, values, regression);
  const statistics = buildStatistics(regression, residuals);
  const backtest = buildBacktest(months, values);

  const totalRequests = sum(values);
  const averagePerMonth = values.length ? totalRequests / values.length : 0;
  const growthPct =
    averagePerMonth > 0 ? (regression.slope / averagePerMonth) * 100 : null;
  const lastActual = values[values.length - 1] ?? 0;
  const nextMonth = forecast[0] ?? {
    month: lastMonth ?? '',
    label: lastMonth ? monthLabel(lastMonth) : '',
    requests: 0,
    lower: 0,
    upper: 0,
    meanLower: 0,
    meanUpper: 0,
  };
  const forecastTotal = sum(forecast.map((point) => point.requests));
  const sortedForecast = [...forecast].sort((a, b) => b.requests - a.requests);
  const peakForecast = sortedForecast[0] ?? null;
  const lowestForecast = sortedForecast[sortedForecast.length - 1] ?? null;

  return {
    code,
    label,
    totalRequests,
    averagePerMonth,
    slope: regression.slope,
    intercept: regression.intercept,
    r2: regression.r2,
    adjustedR2: regression.adjustedR2,
    trend: trendFromSlope(regression.slope),
    growthPct,
    annualizedGrowth:
      averagePerMonth > 0
        ? ((regression.slope * 12) / averagePerMonth) * 100
        : null,
    dataPoints: regression.n,
    confidence: confidenceFrom(regression.n, regression.r2),
    statistics,
    history,
    residuals,
    backtest,
    nextMonth: {
      ...nextMonth,
      changePct:
        lastActual > 0
          ? ((nextMonth.requests - lastActual) / lastActual) * 100
          : null,
    },
    forecast,
    forecastTotal,
    peakForecast,
    lowestForecast,
    scenarios: {
      pessimistic: nextMonth.lower,
      base: nextMonth.requests,
      optimistic: nextMonth.upper,
    },
  };
};

const emptyValues = (): Record<DemandCategoryCode, number> => ({
  MEC: 0,
  CHA: 0,
  GOM: 0,
  ELA: 0,
});

/* ------------------------------------------------------------------------- */
/* Carga de datos                                                             */
/* ------------------------------------------------------------------------- */

interface DemandRows {
  source: 'bookings' | 'manual';
  valuesByMonth: Map<string, Record<DemandCategoryCode, number>>;
}

const loadBookingRows = async (
  basis: DemandBasis,
  windowStart: string,
  windowEnd: string,
): Promise<DemandRows> => {
  const timezone = env.DEFAULT_TIMEZONE;
  const startDate = DateTime.fromFormat(windowStart, 'yyyy-MM', {
    zone: timezone,
  })
    .startOf('month')
    .toUTC()
    .toJSDate();
  const endDate = DateTime.fromFormat(windowEnd, 'yyyy-MM', {
    zone: timezone,
  })
    .endOf('month')
    .toUTC()
    .toJSDate();
  const dateField = basis === 'service' ? '$startAt' : '$createdAt';

  const rows = await Booking.aggregate<{
    _id: { month: string; category: string };
    count: number;
  }>([
    {
      $match: {
        [basis === 'service' ? 'startAt' : 'createdAt']: {
          $gte: startDate,
          $lte: endDate,
        },
        // Las solicitudes que expiraron sin respuesta no representan demanda
        // efectiva. El resto de estados si cuenta como solicitud registrada.
        status: { $ne: 'EXPIRED' },
      },
    },
    {
      $lookup: {
        from: 'services',
        localField: 'serviceId',
        foreignField: '_id',
        as: 'serviceDoc',
      },
    },
    { $unwind: '$serviceDoc' },
    {
      $match: {
        'serviceDoc.categoryCode': { $in: [...DEMAND_CATEGORY_CODES] },
      },
    },
    {
      $group: {
        _id: {
          month: {
            $dateToString: {
              format: '%Y-%m',
              date: dateField,
              timezone,
            },
          },
          category: '$serviceDoc.categoryCode',
        },
        count: { $sum: 1 },
      },
    },
  ]);

  const valuesByMonth = new Map<string, Record<DemandCategoryCode, number>>();
  for (const row of rows) {
    const month = row._id.month;
    const category = row._id.category as DemandCategoryCode;
    if (!DEMAND_CATEGORY_CODES.includes(category)) continue;
    const current = valuesByMonth.get(month) ?? emptyValues();
    current[category] += row.count;
    valuesByMonth.set(month, current);
  }
  return { source: 'bookings', valuesByMonth };
};

const loadManualRows = async (
  windowStart: string,
  windowEnd: string,
): Promise<DemandRows> => {
  const observations = await DemandObservation.find({
    month: { $gte: windowStart, $lte: windowEnd },
  })
    .select('month categoryCode requests')
    .lean();

  const valuesByMonth = new Map<string, Record<DemandCategoryCode, number>>();
  for (const observation of observations) {
    const category = observation.categoryCode as DemandCategoryCode;
    if (!DEMAND_CATEGORY_CODES.includes(category)) continue;
    const current = valuesByMonth.get(observation.month) ?? emptyValues();
    current[category] += observation.requests;
    valuesByMonth.set(observation.month, current);
  }
  return { source: 'manual', valuesByMonth };
};

const manualMetadata = async (windowStart: string, windowEnd: string) => {
  const observations = await DemandObservation.find({
    month: { $gte: windowStart, $lte: windowEnd },
  })
    .select('month source requests')
    .lean();
  const months = new Set(observations.map((item) => item.month));
  const sources = [
    ...new Set(observations.map((item) => item.source as DemandObservationSource)),
  ];
  const sortedMonths = [...months].sort();
  return {
    total: observations.length,
    months: months.size,
    requests: sum(observations.map((item) => item.requests)),
    sources,
    latestMonth: sortedMonths.length
      ? sortedMonths[sortedMonths.length - 1]
      : null,
  };
};

const monthsBetween = (
  from: string,
  to: string,
  timezone: string,
): string[] => {
  const months: string[] = [];
  let cursor = DateTime.fromFormat(from, 'yyyy-MM', { zone: timezone })
    .startOf('month');
  const end = DateTime.fromFormat(to, 'yyyy-MM', { zone: timezone })
    .startOf('month');
  while (cursor.toMillis() <= end.toMillis()) {
    months.push(cursor.toFormat('yyyy-MM'));
    cursor = cursor.plus({ months: 1 });
  }
  return months;
};

/* ------------------------------------------------------------------------- */
/* Recomendaciones y diagnosticos globales                                    */
/* ------------------------------------------------------------------------- */

const buildRecommendations = (
  result: {
    categories: DemandModel[];
    total: DemandModel | null;
    mostDemanded: DemandForecastResult['summary']['mostDemanded'];
    nextTop: DemandForecastResult['summary']['nextMonthTop'];
    monthsWithData: number;
    minimumRecommended: number;
  },
): string[] => {
  const recommendations: string[] = [];

  if (result.monthsWithData < result.minimumRecommended) {
    recommendations.push(
      `Solo hay ${result.monthsWithData} mes(es) con datos. Para una regresion confiable registra al menos ${result.minimumRecommended} meses de solicitudes.`,
    );
  }

  if (result.mostDemanded) {
    recommendations.push(
      `${result.mostDemanded.label} concentra el ${result.mostDemanded.sharePct.toFixed(
        1,
      )}% de las solicitudes del periodo (${result.mostDemanded.total} en total). Prioriza profesionales y horarios de esa categoria.`,
    );
  }

  const growing = result.categories
    .filter(
      (item) =>
        item.trend === 'creciente' && item.dataPoints >= 3 && item.slope > 0,
    )
    .sort((a, b) => b.slope - a.slope)[0];
  if (growing) {
    recommendations.push(
      `${growing.label} es la categoria con mayor crecimiento: +${growing.slope.toFixed(
        2,
      )} solicitudes por mes en promedio. Refuerza su disponibilidad y promocion.`,
    );
  }

  const declining = result.categories
    .filter(
      (item) =>
        item.trend === 'decreciente' && item.dataPoints >= 3 && item.slope < 0,
    )
    .sort((a, b) => a.slope - b.slope)[0];
  if (declining) {
    recommendations.push(
      `${declining.label} muestra una tendencia decreciente (${declining.slope.toFixed(
        2,
      )} solicitudes por mes). Revisa precios, tiempos de respuesta o demanda real antes de asignar mas recursos.`,
    );
  }

  if (result.nextTop) {
    recommendations.push(
      `Para ${result.total?.nextMonth.label ?? 'el siguiente mes'} se estima que la mayor demanda sera de ${result.nextTop.label}, con aproximadamente ${result.nextTop.requests} solicitudes.`,
    );
  }

  const weakFit = result.categories.find(
    (item) => item.r2 !== null && item.r2 < 0.3 && item.dataPoints >= 3,
  );
  if (weakFit) {
    recommendations.push(
      `El ajuste lineal de ${weakFit.label} es debil (R² = ${
        weakFit.r2 !== null ? weakFit.r2.toFixed(2) : 'sin datos'
      }). Usa la proyeccion como referencia, no como certeza.`,
    );
  }

  const notSignificant = result.categories.find(
    (item) =>
      item.dataPoints >= 4 &&
      item.statistics.slopePValue !== null &&
      item.statistics.slopePValue > 0.2,
  );
  if (notSignificant && recommendations.length < 5) {
    recommendations.push(
      `La pendiente de ${notSignificant.label} no es estadisticamente concluyente (p = ${notSignificant.statistics.slopePValue?.toFixed(
        2,
      )}). La serie podria estar influida por variaciones puntuales y no por una tendencia real.`,
    );
  }

  const withOutliers = result.categories
    .filter((item) => item.statistics.outliers > 0)
    .sort(
      (a, b) => b.statistics.outliers - a.statistics.outliers,
    )[0];
  if (withOutliers && recommendations.length < 5) {
    recommendations.push(
      `${withOutliers.label} tiene ${withOutliers.statistics.outliers} mes(es) atipico(s) (residuo estandarizado mayor a 2). Revisa esos meses antes de confiar en la tendencia.`,
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      'Aun no hay suficientes datos para generar recomendaciones. Registra reservas o carga una serie historica desde esta pantalla.',
    );
  }

  return recommendations.slice(0, 5);
};

const buildGlobalDiagnostics = (
  categories: DemandModel[],
  total: DemandModel | null,
): DemandForecastResult['globalDiagnostics'] => {
  const withR2 = categories.filter(
    (item): item is DemandModel & { r2: number } => item.r2 !== null,
  );
  const withMape = categories.filter(
    (item): item is DemandModel & { statistics: { mape: number } } =>
      item.statistics.mape !== null,
  );
  const bestFit = [...withR2].sort((a, b) => b.r2 - a.r2)[0];
  const worstFit = [...withR2].sort((a, b) => a.r2 - b.r2)[0];
  return {
    categoriesSignificant: categories.filter((item) => item.statistics.significant)
      .length,
    categoriesEvaluated: categories.length,
    averageR2: withR2.length
      ? mean(withR2.map((item) => item.r2))
      : null,
    averageMape: withMape.length
      ? mean(withMape.map((item) => item.statistics.mape))
      : null,
    worstFit: worstFit
      ? { code: worstFit.code as DemandCategoryCode, label: worstFit.label, r2: worstFit.r2 }
      : null,
    bestFit: bestFit
      ? { code: bestFit.code as DemandCategoryCode, label: bestFit.label, r2: bestFit.r2 }
      : null,
    totalOutliers: categories.reduce(
      (acc, item) => acc + item.statistics.outliers,
      0,
    ),
    backtestMape: total?.backtest?.mape ?? null,
  };
};

/* ------------------------------------------------------------------------- */
/* Construccion del pronostico                                                */
/* ------------------------------------------------------------------------- */

export const buildDemandForecast = async (
  options: DemandForecastOptions = {},
): Promise<DemandForecastResult> => {
  const timezone = options.timezone ?? env.DEFAULT_TIMEZONE;
  const requestedMonths = clampInt(options.months ?? 12, 3, 36);
  const horizon = clampInt(options.horizon ?? 3, 1, 12);
  const requestedSource = options.source ?? 'auto';
  const basis = options.basis ?? 'service';

  const now = DateTime.now().setZone(timezone);
  const windowEnd = now.toFormat('yyyy-MM');
  const windowStart = now
    .minus({ months: requestedMonths - 1 })
    .toFormat('yyyy-MM');

  const manual = await manualMetadata(windowStart, windowEnd);

  let rows: DemandRows;
  if (requestedSource === 'manual') {
    rows = await loadManualRows(windowStart, windowEnd);
  } else if (requestedSource === 'bookings') {
    rows = await loadBookingRows(basis, windowStart, windowEnd);
  } else {
    const bookingRows = await loadBookingRows(basis, windowStart, windowEnd);
    if (bookingRows.valuesByMonth.size >= 3 || manual.months === 0) {
      rows = bookingRows;
    } else {
      rows = await loadManualRows(windowStart, windowEnd);
    }
  }

  const dataMonths = [...rows.valuesByMonth.keys()].sort();
  const from =
    dataMonths.length && dataMonths[0] > windowStart
      ? dataMonths[0]
      : windowStart;
  const to =
    dataMonths.length && dataMonths[dataMonths.length - 1] < windowEnd
      ? dataMonths[dataMonths.length - 1]
      : windowEnd;
  const months = dataMonths.length ? monthsBetween(from, to, timezone) : [];

  const series: DemandSeriesPoint[] = months.map((month) => {
    const values = rows.valuesByMonth.get(month) ?? emptyValues();
    return {
      month,
      label: monthLabel(month),
      total: DEMAND_CATEGORY_CODES.reduce(
        (acc, code) => acc + values[code],
        0,
      ),
      values,
    };
  });

  const monthsWithData = series.filter((point) => point.total > 0).length;
  const minimumRecommended = 3;

  const totalsByCategory = emptyValues();
  for (const point of series) {
    for (const code of DEMAND_CATEGORY_CODES) {
      totalsByCategory[code] += point.values[code];
    }
  }

  const monthKeys = series.map((point) => point.month);
  const categories = monthKeys.length
    ? DEMAND_CATEGORY_CODES.map((code) =>
        buildModel(
          code,
          DEMAND_CATEGORY_LABELS[code],
          monthKeys,
          series.map((point) => point.values[code]),
          horizon,
        ),
      )
    : [];

  const totals = series.map((point) => point.total);
  const totalModel = monthKeys.length
    ? buildModel('TOTAL', 'Todas las categorias', monthKeys, totals, horizon)
    : null;

  const totalRequests = sum(totals);
  const averageMonthly = series.length ? totalRequests / series.length : 0;
  const mostDemandedCode = [...DEMAND_CATEGORY_CODES].sort(
    (a, b) => totalsByCategory[b] - totalsByCategory[a],
  )[0];
  const mostDemanded =
    totalRequests > 0 && mostDemandedCode
      ? {
          code: mostDemandedCode,
          label: DEMAND_CATEGORY_LABELS[mostDemandedCode],
          total: totalsByCategory[mostDemandedCode],
          sharePct: (totalsByCategory[mostDemandedCode] / totalRequests) * 100,
        }
      : null;

  const nextTopCategory = [...categories]
    .filter((item) => item.nextMonth.requests > 0)
    .sort((a, b) => b.nextMonth.requests - a.nextMonth.requests)[0];
  const nextMonthTop = nextTopCategory
    ? {
        code: nextTopCategory.code as DemandCategoryCode,
        label: nextTopCategory.label,
        requests: nextTopCategory.nextMonth.requests,
      }
    : null;

  let level: 'good' | 'limited' | 'insufficient' = 'insufficient';
  let qualityMessage =
    'No hay datos en el periodo seleccionado. Registra reservas o carga una serie historica.';
  if (monthsWithData >= 6) {
    level = 'good';
    qualityMessage = `Hay ${monthsWithData} meses con datos: el ajuste lineal es razonablemente estable.`;
  } else if (monthsWithData >= minimumRecommended) {
    level = 'limited';
    qualityMessage = `Hay ${monthsWithData} meses con datos: la proyeccion es util pero conviene ampliar el historial.`;
  } else if (monthsWithData > 0) {
    level = 'insufficient';
    qualityMessage = `Solo hay ${monthsWithData} mes(es) con datos. La regresion necesita al menos ${minimumRecommended} meses para ser confiable.`;
  }

  const recommendations = buildRecommendations({
    categories,
    total: totalModel,
    mostDemanded,
    nextTop: nextMonthTop,
    monthsWithData,
    minimumRecommended,
  });

  const scenarioRange = {
    pessimistic: totalModel?.scenarios.pessimistic ?? 0,
    base: totalModel?.scenarios.base ?? 0,
    optimistic: totalModel?.scenarios.optimistic ?? 0,
  };

  return {
    requestedSource,
    source: rows.source,
    basis,
    generatedAt: new Date().toISOString(),
    timezone,
    window: {
      requestedMonths,
      windowStart,
      windowEnd,
      from,
      to,
      months: months.length,
      horizon,
    },
    series,
    totalsByCategory,
    categories,
    total: totalModel,
    summary: {
      totalRequests,
      averageMonthly,
      activeMonths: monthsWithData,
      mostDemanded,
      nextMonthTotal: totalModel?.nextMonth.requests ?? 0,
      nextMonthTop,
      trendOverall: totalModel?.trend ?? 'estable',
      forecastTotal: totalModel?.forecastTotal ?? 0,
      scenarioRange,
    },
    dataQuality: {
      level,
      message: qualityMessage,
      monthsWithData,
      minimumRecommended,
    },
    globalDiagnostics: buildGlobalDiagnostics(categories, totalModel),
    recommendations,
    manualSeries: manual,
    demo: {
      available: true,
      loaded: manual.sources.includes('DEMO'),
    },
  };
};

/* ------------------------------------------------------------------------- */
/* Exportacion CSV                                                            */
/* ------------------------------------------------------------------------- */

const csvCell = (value: unknown): string => {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n;]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

const csvRow = (cells: unknown[]): string => cells.map(csvCell).join(',');

export const buildDemandForecastCsv = (
  result: DemandForecastResult,
): string => {
  const models: DemandModel[] = result.total
    ? [...result.categories, result.total]
    : [...result.categories];
  const lines: string[] = [];

  lines.push(csvRow(['Reporte de regresion lineal de demanda']));
  lines.push(csvRow(['Generado', result.generatedAt]));
  lines.push(csvRow(['Fuente', result.source]));
  lines.push(csvRow(['Base', result.basis]));
  lines.push(csvRow(['Desde', result.window.from]));
  lines.push(csvRow(['Hasta', result.window.to]));
  lines.push(csvRow(['Meses', result.window.months]));
  lines.push('');

  lines.push(
    csvRow([
      'Modelo',
      'Pendiente',
      'Intercepto',
      'R2',
      'R2 ajustado',
      'Error estandar',
      'MAE',
      'RMSE',
      'MAPE %',
      'Durbin-Watson',
      'p-valor pendiente',
      'IC95 pendiente inferior',
      'IC95 pendiente superior',
      'Proyeccion proximo mes',
      'Escenario pesimista',
      'Escenario base',
      'Escenario optimista',
    ]),
  );
  for (const model of models) {
    lines.push(
      csvRow([
        model.label,
        model.slope,
        model.intercept,
        model.r2,
        model.adjustedR2,
        model.statistics.residualStdError,
        model.statistics.mae,
        model.statistics.rmse,
        model.statistics.mape,
        model.statistics.durbinWatson,
        model.statistics.slopePValue,
        model.statistics.slopeConfidence?.lower,
        model.statistics.slopeConfidence?.upper,
        model.nextMonth.requests,
        model.scenarios.pessimistic,
        model.scenarios.base,
        model.scenarios.optimistic,
      ]),
    );
  }
  lines.push('');

  lines.push(
    csvRow([
      'Historico',
      'Mes',
      'Total',
      ...DEMAND_CATEGORY_CODES.map((code) => DEMAND_CATEGORY_LABELS[code]),
    ]),
  );
  for (const point of result.series) {
    lines.push(
      csvRow([
        'Historico',
        point.label,
        point.total,
        ...DEMAND_CATEGORY_CODES.map((code) => point.values[code]),
      ]),
    );
  }
  lines.push('');

  lines.push(
    csvRow([
      'Proyeccion',
      'Modelo',
      'Mes',
      'Estimado',
      'Inferior',
      'Superior',
      'Media inferior',
      'Media superior',
    ]),
  );
  for (const model of models) {
    for (const point of model.forecast) {
      lines.push(
        csvRow([
          'Proyeccion',
          model.label,
          point.label,
          point.requests,
          point.lower,
          point.upper,
          point.meanLower,
          point.meanUpper,
        ]),
      );
    }
  }
  lines.push('');

  lines.push(
    csvRow([
      'Residuos',
      'Modelo',
      'Mes',
      'Real',
      'Ajustado',
      'Residuo',
      'Residuo %',
      'Estandarizado',
      'Atipico',
    ]),
  );
  for (const model of models) {
    for (const point of model.residuals) {
      lines.push(
        csvRow([
          'Residuos',
          model.label,
          point.label,
          point.actual,
          point.fitted,
          point.residual,
          point.residualPct,
          point.standardized,
          point.outlier ? 'si' : 'no',
        ]),
      );
    }
  }
  lines.push('');

  lines.push(
    csvRow([
      'Validacion',
      'Modelo',
      'Mes',
      'Real',
      'Predicho',
      'Error',
      'Error %',
    ]),
  );
  for (const model of models) {
    if (!model.backtest) continue;
    for (const point of model.backtest.predictions) {
      lines.push(
        csvRow([
          'Validacion',
          model.label,
          point.label,
          point.actual,
          point.predicted,
          point.error,
          point.errorPct,
        ]),
      );
    }
  }

  return `\uFEFF${lines.join('\n')}`;
};

/* ------------------------------------------------------------------------- */
/* Serie de demostracion                                                      */
/* ------------------------------------------------------------------------- */

/**
 * Serie de demostracion basada en el prototipo de ciencia de datos.
 * Se guarda con source=DEMO para que quede claro que no son reservas reales.
 */
const DEMO_PATTERN: Record<DemandCategoryCode, number[]> = {
  MEC: [35, 38, 42, 40, 44, 47, 45, 50, 53, 51, 56, 60],
  GOM: [28, 30, 34, 32, 36, 38, 37, 41, 43, 45, 47, 50],
  CHA: [18, 20, 22, 21, 23, 25, 24, 27, 29, 28, 31, 33],
  ELA: [22, 24, 25, 24, 27, 29, 28, 31, 33, 34, 36, 38],
};

const demoValue = (
  code: DemandCategoryCode,
  index: number,
  totalMonths: number,
): number => {
  const pattern = DEMO_PATTERN[code];
  if (totalMonths <= pattern.length) {
    return pattern[pattern.length - totalMonths + index];
  }
  const cycle = Math.floor(index / pattern.length);
  const offset = pattern[pattern.length - 1] - pattern[0];
  return pattern[index % pattern.length] + cycle * offset;
};

export const loadDemoDemandSeries = async (
  months = 12,
): Promise<{ months: number; from: string; to: string }> => {
  const timezone = env.DEFAULT_TIMEZONE;
  const totalMonths = clampInt(months, 3, 36);
  const end = DateTime.now().setZone(timezone).startOf('month');
  const start = end.minus({ months: totalMonths - 1 });

  const operations: Array<{
    updateOne: {
      filter: Record<string, unknown>;
      update: { $set: Record<string, unknown> };
      upsert: boolean;
    };
  }> = [];
  for (let index = 0; index < totalMonths; index += 1) {
    const month = start.plus({ months: index }).toFormat('yyyy-MM');
    for (const code of DEMAND_CATEGORY_CODES) {
      operations.push({
        updateOne: {
          filter: { month, categoryCode: code },
          update: {
            $set: {
              month,
              categoryCode: code,
              requests: demoValue(code, index, totalMonths),
              source: 'DEMO',
              note: 'Serie de ejemplo cargada desde el panel de administracion.',
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (operations.length) {
    await DemandObservation.bulkWrite(operations as never);
  }

  return {
    months: totalMonths,
    from: start.toFormat('yyyy-MM'),
    to: end.toFormat('yyyy-MM'),
  };
};

export const clearDemandObservations = async (): Promise<number> => {
  const result = await DemandObservation.deleteMany({});
  return result.deletedCount ?? 0;
};

/* ------------------------------------------------------------------------- */
/* CRUD de observaciones historicas                                           */
/* ------------------------------------------------------------------------- */

export interface DemandObservationInput {
  month: string;
  categoryCode: DemandCategoryCode;
  requests: number;
  source?: 'MANUAL' | 'IMPORTED' | 'DEMO';
  note?: string;
}

export interface DemandObservationDto {
  id: string;
  month: string;
  label: string;
  categoryCode: DemandCategoryCode;
  requests: number;
  source: DemandObservationSource;
  note: string;
  updatedAt: string | null;
}

const toObservationDto = (doc: {
  _id: unknown;
  month: string;
  categoryCode: string;
  requests: number;
  source?: string;
  note?: string;
  updatedAt?: Date | null;
}): DemandObservationDto => ({
  id: String(doc._id),
  month: doc.month,
  label: monthLabel(doc.month),
  categoryCode: doc.categoryCode as DemandCategoryCode,
  requests: doc.requests,
  source: (doc.source ?? 'MANUAL') as DemandObservationSource,
  note: doc.note ?? '',
  updatedAt: doc.updatedAt ? doc.updatedAt.toISOString() : null,
});

export const listDemandObservations = async (
  months = 36,
): Promise<DemandObservationDto[]> => {
  const timezone = env.DEFAULT_TIMEZONE;
  const totalMonths = clampInt(months, 1, 120);
  const now = DateTime.now().setZone(timezone);
  const from = now.minus({ months: totalMonths - 1 }).toFormat('yyyy-MM');
  const to = now.toFormat('yyyy-MM');
  const docs = await DemandObservation.find({
    month: { $gte: from, $lte: to },
  })
    .sort({ month: -1, categoryCode: 1 })
    .lean();
  return docs.map((doc) =>
    toObservationDto(doc as Parameters<typeof toObservationDto>[0]),
  );
};

export const upsertDemandObservation = async (
  input: DemandObservationInput,
): Promise<DemandObservationDto> => {
  const doc = await DemandObservation.findOneAndUpdate(
    { month: input.month, categoryCode: input.categoryCode },
    {
      $set: {
        requests: input.requests,
        source: input.source ?? 'MANUAL',
        note: input.note ?? '',
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  if (!doc) {
    throw ApiError.internal('No se pudo guardar la observacion de demanda.');
  }
  return toObservationDto(doc as Parameters<typeof toObservationDto>[0]);
};

export const updateDemandObservation = async (
  id: string,
  input: DemandObservationInput,
): Promise<DemandObservationDto> => {
  const conflict = await DemandObservation.findOne({
    _id: { $ne: id },
    month: input.month,
    categoryCode: input.categoryCode,
  }).lean();
  if (conflict) {
    throw ApiError.conflict(
      'Ya existe una observacion para ese mes y categoria.',
    );
  }
  const doc = await DemandObservation.findByIdAndUpdate(
    id,
    {
      $set: {
        month: input.month,
        categoryCode: input.categoryCode,
        requests: input.requests,
        source: input.source ?? 'MANUAL',
        note: input.note ?? '',
      },
    },
    { new: true },
  ).lean();
  if (!doc) {
    throw ApiError.notFound('Observacion de demanda no encontrada.');
  }
  return toObservationDto(doc as Parameters<typeof toObservationDto>[0]);
};

export const deleteDemandObservation = async (id: string): Promise<void> => {
  const doc = await DemandObservation.findByIdAndDelete(id).lean();
  if (!doc) {
    throw ApiError.notFound('Observacion de demanda no encontrada.');
  }
};
