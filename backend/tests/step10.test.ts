import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('Step 10 – Hackathon Demo Mode & Deterministic Scenarios', () => {
  afterAll(async () => {
    // Clean up only the DEMO-* disruptions created by this test suite
    await request(app).post('/api/v1/demo/reset').send({ confirm: 'RESET_DEMO_DATA' });
  });

  it('1. Lists the 3 deterministic showcase scenarios', async () => {
    const res = await request(app).get('/api/v1/demo/scenarios');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(3);
    const keys = res.body.data.map((s: { key: string }) => s.key);
    expect(keys).toEqual(['SCENARIO_A_WEATHER', 'SCENARIO_B_RUNWAY', 'SCENARIO_C_DYNAMIC']);
  });

  it('2. Prepares Scenario A (Severe Weather) idempotently without duplicating records', async () => {
    const res1 = await request(app)
      .post('/api/v1/demo/prepare-scenario')
      .send({ scenarioKey: 'SCENARIO_A_WEATHER' });
    expect(res1.status).toBe(200);
    expect(res1.body.data.disruption.code).toBe('DEMO-A');
    expect(res1.body.data.created).toBe(true);

    // Second call reuses existing disruption cleanly
    const res2 = await request(app)
      .post('/api/v1/demo/prepare-scenario')
      .send({ scenarioKey: 'SCENARIO_A_WEATHER' });
    expect(res2.status).toBe(200);
    expect(res2.body.data.created).toBe(false);
    expect(res2.body.data.disruption.id).toBe(res1.body.data.disruption.id);
  });

  it('3. Prepares Scenario B (Runway Closure) and Scenario C (Dynamic Change with V1 plan)', async () => {
    const resB = await request(app)
      .post('/api/v1/demo/prepare-scenario')
      .send({ scenarioKey: 'SCENARIO_B_RUNWAY' });
    expect(resB.status).toBe(200);
    expect(resB.body.data.disruption.code).toBe('DEMO-B');

    const resC = await request(app)
      .post('/api/v1/demo/prepare-scenario')
      .send({ scenarioKey: 'SCENARIO_C_DYNAMIC' });
    expect(resC.status).toBe(200);
    expect(resC.body.data.disruption.code).toBe('DEMO-C');
    expect(resC.body.data.latestPlanStatus).toBe('PENDING_APPROVAL');

    // Inject deterministic operational drift and trigger dynamic replan → V2 PENDING_APPROVAL
    const driftRes = await request(app)
      .post(`/api/v1/demo/disruptions/${resC.body.data.disruption.id}/drift`)
      .send({});
    expect(driftRes.status).toBe(200);
    expect(driftRes.body.data.newDurationMin).toBeGreaterThan(driftRes.body.data.previousDurationMin);

    const replanRes = await request(app)
      .post(`/api/v1/disruptions/${resC.body.data.disruption.id}/replan`)
      .send({});
    expect(replanRes.status).toBe(200);
    expect(replanRes.body.data.replanTriggered).toBe(true);
    expect(replanRes.body.data.newPlan.status).toBe('PENDING_APPROVAL');
  }, 30_000);

  it('4. Demo reset requires explicit confirmation and preserves seeded baseline', async () => {
    const badReset = await request(app)
      .post('/api/v1/demo/reset')
      .send({ confirm: 'WRONG' });
    expect(badReset.status).toBe(400);

    const okReset = await request(app)
      .post('/api/v1/demo/reset')
      .send({ confirm: 'RESET_DEMO_DATA' });
    expect(okReset.status).toBe(200);
    expect(okReset.body.data.removedCount).toBeGreaterThanOrEqual(3);

    // Seeded disruptions remain intact
    const listRes = await request(app).get('/api/v1/disruptions');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(5);
  });
});
