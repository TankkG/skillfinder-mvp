import {
  buildDemandForecast,
  buildDemandForecastCsv,
  clearDemandObservations,
  deleteDemandObservation,
  listDemandObservations,
  loadDemoDemandSeries,
  updateDemandObservation,
  upsertDemandObservation,
  type DemandBasis,
  type DemandObservationInput,
  type DemandSource,
} from '../services/demandForecast';
import { asyncHandler } from '../utils/asyncHandler';
import { writeAuditLog } from '../utils/audit';

interface ForecastQuery {
  source?: DemandSource;
  basis?: DemandBasis;
  months?: number;
  horizon?: number;
}

export const getDemandForecast = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ForecastQuery;
  const result = await buildDemandForecast({
    source: query.source,
    basis: query.basis,
    months: query.months,
    horizon: query.horizon,
  });
  res.json(result);
});

export const exportDemandForecast = asyncHandler(async (req, res) => {
  const query = req.query as unknown as ForecastQuery;
  const result = await buildDemandForecast({
    source: query.source,
    basis: query.basis,
    months: query.months,
    horizon: query.horizon,
  });
  const csv = buildDemandForecastCsv(result);
  const filename = `pronostico-demanda-${result.window.to}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${filename}"`,
  );
  res.send(csv);
});

export const loadDemoDemand = asyncHandler(async (req, res) => {
  const body = req.body as { months?: number };
  const result = await loadDemoDemandSeries(body.months ?? 12);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'DEMAND_DEMO_SERIES_LOADED',
      entityType: 'DEMAND_OBSERVATION',
      metadata: result,
    },
    req,
  );
  res.status(201).json({
    message: `Serie de ejemplo cargada para ${result.months} meses.`,
    ...result,
  });
});

export const clearDemandSeries = asyncHandler(async (req, res) => {
  const deleted = await clearDemandObservations();
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'DEMAND_OBSERVATIONS_CLEARED',
      entityType: 'DEMAND_OBSERVATION',
      metadata: { deleted },
    },
    req,
  );
  res.json({
    message:
      deleted > 0
        ? `Se eliminaron ${deleted} observaciones de demanda.`
        : 'No habia observaciones de demanda para eliminar.',
    deleted,
  });
});

export const listDemandObservationsHandler = asyncHandler(async (req, res) => {
  const query = req.query as unknown as { months?: number };
  const items = await listDemandObservations(query.months ?? 36);
  res.json({ items });
});

export const saveDemandObservation = asyncHandler(async (req, res) => {
  const body = req.body as DemandObservationInput;
  const observation = await upsertDemandObservation(body);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'DEMAND_OBSERVATION_SAVED',
      entityType: 'DEMAND_OBSERVATION',
      entityId: observation.id,
      metadata: {
        month: observation.month,
        categoryCode: observation.categoryCode,
        requests: observation.requests,
        source: observation.source,
      },
    },
    req,
  );
  res.status(201).json({
    message: `Observacion guardada para ${observation.label}.`,
    observation,
  });
});

export const editDemandObservation = asyncHandler(async (req, res) => {
  const { id } = req.params as { id: string };
  const body = req.body as DemandObservationInput;
  const observation = await updateDemandObservation(id, body);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'DEMAND_OBSERVATION_UPDATED',
      entityType: 'DEMAND_OBSERVATION',
      entityId: observation.id,
      metadata: {
        month: observation.month,
        categoryCode: observation.categoryCode,
        requests: observation.requests,
        source: observation.source,
      },
    },
    req,
  );
  res.json({
    message: `Observacion actualizada para ${observation.label}.`,
    observation,
  });
});

export const removeDemandObservation = asyncHandler(async (req, res) => {
  const { id } = req.params as { id: string };
  await deleteDemandObservation(id);
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'DEMAND_OBSERVATION_DELETED',
      entityType: 'DEMAND_OBSERVATION',
      entityId: id,
    },
    req,
  );
  res.json({ message: 'Observacion de demanda eliminada.', deleted: 1 });
});
