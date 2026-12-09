import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BOOKING_STATUSES,
  ROLES,
  USER_STATUSES,
} from '@skillfinder/shared';
import app from '../app';
import { Booking, DemandObservation, User } from '../models';
import { signAccessToken } from '../utils/jwt';
import {
  cleanDatabase,
  createClient,
  createProfessional,
  createService,
  startTestDatabase,
  stopTestDatabase,
} from '../__tests__/helpers';

const createAdmin = async () => {
  const admin = await User.create({
    name: 'Admin de Analitica',
    email: 'analitica@test.local',
    emailNormalized: 'analitica@test.local',
    phone: '+59170000009',
    passwordHash: 'test-hash',
    role: ROLES.ADMIN,
    status: USER_STATUSES.ACTIVE,
  });
  return signAccessToken({
    sub: String(admin._id),
    role: ROLES.ADMIN,
    status: USER_STATUSES.ACTIVE,
  });
};

describe('analitica de demanda del administrador', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  it('carga la serie de ejemplo y calcula la proyeccion por categoria', async () => {
    const token = await createAdmin();

    const load = await request(app)
      .post('/api/admin/analytics/demand-observations/demo')
      .set('authorization', `Bearer ${token}`)
      .send({ months: 12 });

    expect(load.status).toBe(201);
    expect(load.body.months).toBe(12);
    expect(await DemandObservation.countDocuments()).toBe(48);

    const response = await request(app)
      .get('/api/admin/analytics/demand-forecast')
      .query({ source: 'manual', months: 12, horizon: 3 })
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.source).toBe('manual');
    expect(response.body.series).toHaveLength(12);
    expect(response.body.categories).toHaveLength(4);
    expect(response.body.total.code).toBe('TOTAL');
    expect(response.body.categories[0]).toMatchObject({
      code: 'MEC',
      label: 'Mecanicos',
      trend: 'creciente',
    });
    expect(response.body.categories[0].forecast).toHaveLength(3);
    expect(response.body.categories[0].nextMonth.requests).toBeGreaterThan(0);
    expect(response.body.categories[0].r2).toBeGreaterThan(0);
    expect(response.body.categories[0].statistics.slopeConfidence).not.toBeNull();
    expect(response.body.categories[0].statistics.mae).not.toBeNull();
    expect(response.body.categories[0].statistics.mape).not.toBeNull();
    expect(response.body.categories[0].residuals).toHaveLength(12);
    expect(response.body.categories[0].backtest).not.toBeNull();
    expect(response.body.categories[0].backtest.predictions.length).toBeGreaterThan(0);
    expect(response.body.categories[0].scenarios.base).toBe(
      response.body.categories[0].nextMonth.requests,
    );
    expect(response.body.summary.mostDemanded.code).toBe('MEC');
    expect(response.body.globalDiagnostics.categoriesEvaluated).toBe(4);
    expect(response.body.dataQuality.level).toBe('good');
    expect(response.body.recommendations.length).toBeGreaterThan(0);
  });

  it('permite crear, editar y eliminar observaciones historicas', async () => {
    const token = await createAdmin();
    const month = DateTime.now().setZone('America/La_Paz').toFormat('yyyy-MM');

    const create = await request(app)
      .post('/api/admin/analytics/demand-observations')
      .set('authorization', `Bearer ${token}`)
      .send({
        month,
        categoryCode: 'MEC',
        requests: 42,
        source: 'MANUAL',
        note: 'Carga de prueba',
      });

    expect(create.status).toBe(201);
    expect(create.body.observation.requests).toBe(42);
    expect(create.body.observation.source).toBe('MANUAL');
    const id = create.body.observation.id as string;

    const update = await request(app)
      .put(`/api/admin/analytics/demand-observations/${id}`)
      .set('authorization', `Bearer ${token}`)
      .send({
        month,
        categoryCode: 'MEC',
        requests: 55,
        source: 'MANUAL',
      });

    expect(update.status).toBe(200);
    expect(update.body.observation.requests).toBe(55);

    const list = await request(app)
      .get('/api/admin/analytics/demand-observations')
      .query({ months: 36 })
      .set('authorization', `Bearer ${token}`);

    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].requests).toBe(55);

    const remove = await request(app)
      .delete(`/api/admin/analytics/demand-observations/${id}`)
      .set('authorization', `Bearer ${token}`);

    expect(remove.status).toBe(200);
    expect(await DemandObservation.countDocuments()).toBe(0);
  });

  it('exporta el pronostico en CSV', async () => {
    const token = await createAdmin();

    await request(app)
      .post('/api/admin/analytics/demand-observations/demo')
      .set('authorization', `Bearer ${token}`)
      .send({ months: 6 });

    const response = await request(app)
      .get('/api/admin/analytics/demand-forecast/export')
      .query({ source: 'manual', months: 6, horizon: 3 })
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.text).toContain('Reporte de regresion lineal de demanda');
    expect(response.text).toContain('Proyeccion,Modelo,Mes');
    expect(response.text).toContain('Residuos,Modelo,Mes');
  });

  it('agrega reservas reales por mes y categoria', async () => {
    const token = await createAdmin();
    const client = await createClient();
    const { user: professional } = await createProfessional();
    const service = await createService(String(professional._id));

    for (let monthsAgo = 2; monthsAgo >= 0; monthsAgo -= 1) {
      const start = DateTime.now()
        .setZone('America/La_Paz')
        .minus({ months: monthsAgo })
        .set({ day: 10, hour: 10, minute: 0, second: 0, millisecond: 0 });
      await Booking.create({
        customerId: client._id,
        professionalId: professional._id,
        serviceId: service._id,
        startAt: start.toUTC().toJSDate(),
        endAt: start.plus({ minutes: 60 }).toUTC().toJSDate(),
        timezone: 'America/La_Paz',
        status: BOOKING_STATUSES.COMPLETED,
        serviceName: service.name,
      });
    }

    const response = await request(app)
      .get('/api/admin/analytics/demand-forecast')
      .query({
        source: 'bookings',
        basis: 'service',
        months: 12,
        horizon: 1,
      })
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.source).toBe('bookings');
    expect(response.body.series).toHaveLength(3);
    expect(response.body.summary.totalRequests).toBe(3);
    expect(response.body.totalsByCategory.MEC).toBe(3);
    expect(response.body.categories).toHaveLength(4);
  });

  it('el modo automatico usa la serie manual cuando no hay reservas reales', async () => {
    const token = await createAdmin();

    await request(app)
      .post('/api/admin/analytics/demand-observations/demo')
      .set('authorization', `Bearer ${token}`)
      .send({ months: 6 });

    const response = await request(app)
      .get('/api/admin/analytics/demand-forecast')
      .query({ source: 'auto', months: 12, horizon: 1 })
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.requestedSource).toBe('auto');
    expect(response.body.source).toBe('manual');
    expect(response.body.series).toHaveLength(6);
  });

  it('permite limpiar la serie historica', async () => {
    const token = await createAdmin();

    await request(app)
      .post('/api/admin/analytics/demand-observations/demo')
      .set('authorization', `Bearer ${token}`)
      .send({ months: 6 });

    const clear = await request(app)
      .delete('/api/admin/analytics/demand-observations')
      .set('authorization', `Bearer ${token}`);

    expect(clear.status).toBe(200);
    expect(clear.body.deleted).toBe(24);

    const response = await request(app)
      .get('/api/admin/analytics/demand-forecast')
      .query({ source: 'manual', months: 12 })
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.series).toHaveLength(0);
    expect(response.body.categories).toHaveLength(0);
  });

  it('rechaza parametros fuera de rango', async () => {
    const token = await createAdmin();

    const response = await request(app)
      .get('/api/admin/analytics/demand-forecast')
      .query({ months: 2, horizon: 20 })
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(400);
  });
});
