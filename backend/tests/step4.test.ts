import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();
const createdDisruptionIds: string[] = [];

describe('Step 4 – Disruption Simulation & Network Impact Analysis', () => {
  afterAll(async () => {
    for (const id of createdDisruptionIds) {
      await prisma.auditLog.deleteMany({ where: { disruptionId: id } });
      await prisma.workOrder.deleteMany({ where: { disruptionId: id } });
      await prisma.disruptionImpact.deleteMany({ where: { disruptionId: id } });
      await prisma.disruption.deleteMany({ where: { id } });
    }
  });

  it('GET /api/v1/disruptions/scenarios lists all 7 simulation scenarios', async () => {
    const res = await request(app).get('/api/v1/disruptions/scenarios');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(7);
  });

  it('POST /api/v1/disruptions/simulate rejects invalid scenarioType via Zod', async () => {
    const res = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'ALIEN_INVASION' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('1. Triggers Severe Weather disruption and calculates flight, train, passenger, crew & asset impacts', async () => {
    const res = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'SEVERE_WEATHER', location: 'BOM', expectedDurationMin: 150 });

    expect(res.status).toBe(201);
    const data = res.body.data;
    createdDisruptionIds.push(data.disruption.id);

    expect(data.disruption.isSimulated).toBe(true);
    expect(data.disruption.severity).toBe('CRITICAL');
    expect(data.disruption.status).toBe('PLANNING');
    expect(data.summary.totalAffectedFlights).toBeGreaterThan(0);
    expect(data.summary.totalAffectedTrains).toBeGreaterThan(0);
    expect(data.summary.totalAffectedPassengers).toBeGreaterThan(0);
    expect(data.summary.totalAffectedCrew).toBeGreaterThan(0);
    expect(data.summary.totalAffectedAssets).toBeGreaterThan(0);

    // Verify deduplicated passengers
    const paxIds = data.affectedPassengers.map((p: { id: string }) => p.id);
    expect(new Set(paxIds).size).toBe(paxIds.length);
  });

  it('2. Triggers Airport Runway Closure and identifies flights & runway asset', async () => {
    const res = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'RUNWAY_CLOSURE', location: 'DEL', expectedDurationMin: 120, assetCode: 'DEL-RWY-28L' });

    expect(res.status).toBe(201);
    const data = res.body.data;
    createdDisruptionIds.push(data.disruption.id);

    expect(data.disruption.severity).toBe('CRITICAL');
    expect(data.summary.totalAffectedFlights).toBeGreaterThan(0);
    expect(data.workOrders.length).toBeGreaterThan(0);
    expect(data.workOrders[0].status).toBe('DRAFT');
  });

  it('3. Triggers Railway Signal Failure and identifies affected trains', async () => {
    const res = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'RAILWAY_SIGNAL_FAILURE', location: 'PUNE', expectedDurationMin: 90, assetCode: 'SIG-MBP-04' });

    expect(res.status).toBe(201);
    const data = res.body.data;
    createdDisruptionIds.push(data.disruption.id);

    expect(data.disruption.severity).toBe('HIGH');
    expect(data.summary.totalAffectedTrains).toBeGreaterThan(0);
  });

  it('4. Triggers Aircraft Breakdown and creates suggested DRAFT work order', async () => {
    const res = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'AIRCRAFT_BREAKDOWN', location: 'BOM', expectedDurationMin: 180, assetCode: 'VT-ANL' });

    expect(res.status).toBe(201);
    const data = res.body.data;
    createdDisruptionIds.push(data.disruption.id);

    expect(data.disruption.severity).toBe('CRITICAL');
    expect(data.workOrders.some((w: { status: string }) => w.status === 'DRAFT')).toBe(true);
  });

  it('5. Triggers Train Breakdown and verifies idempotent re-analysis (no duplicate DisruptionImpact rows)', async () => {
    const res = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'TRAIN_BREAKDOWN', location: 'PUNE', expectedDurationMin: 120, assetCode: 'SJ-TS04' });

    expect(res.status).toBe(201);
    const disruptionId = res.body.data.disruption.id as string;
    createdDisruptionIds.push(disruptionId);

    const countBefore = await prisma.disruptionImpact.count({ where: { disruptionId } });
    expect(countBefore).toBeGreaterThan(0);

    // Run analysis a second time
    const reRunRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/analyze`);
    expect(reRunRes.status).toBe(200);

    const countAfter = await prisma.disruptionImpact.count({ where: { disruptionId } });
    expect(countAfter).toBe(countBefore);

    // Verify audit logs recorded simulation + impact analysis
    const logs = await prisma.auditLog.findMany({ where: { disruptionId } });
    const actions = logs.map((l) => l.action);
    expect(actions).toContain('DISRUPTION_SIMULATED');
    expect(actions).toContain('IMPACT_ANALYSIS_COMPLETED');
  });

  it('GET /api/v1/disruptions/:id/affected-* endpoints return structured slices', async () => {
    const id = createdDisruptionIds[0];
    const [svc, pax, crew, assets] = await Promise.all([
      request(app).get(`/api/v1/disruptions/${id}/affected-services`),
      request(app).get(`/api/v1/disruptions/${id}/affected-passengers`),
      request(app).get(`/api/v1/disruptions/${id}/affected-crew`),
      request(app).get(`/api/v1/disruptions/${id}/affected-assets`),
    ]);

    expect(svc.status).toBe(200);
    expect(pax.status).toBe(200);
    expect(crew.status).toBe(200);
    expect(assets.status).toBe(200);
    expect(Array.isArray(svc.body.data)).toBe(true);
    expect(Array.isArray(pax.body.data)).toBe(true);
    expect(Array.isArray(crew.body.data)).toBe(true);
    expect(Array.isArray(assets.body.data)).toBe(true);
  });
});
