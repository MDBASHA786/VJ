import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();
const createdDisruptionIds: string[] = [];

describe('Step 8 – Dynamic Replanning, Real-Time Monitoring & System Integration', () => {
  let disruptionId = '';
  let v1PlanId = '';
  let v2PlanId = '';

  afterAll(async () => {
    for (const id of createdDisruptionIds) {
      await prisma.operationalChange.deleteMany({ where: { disruptionId: id } });
      await prisma.notification.deleteMany({ where: { disruptionId: id } });
      await prisma.auditLog.deleteMany({ where: { disruptionId: id } });
      await prisma.recoveryPlan.deleteMany({ where: { disruptionId: id } });
      await prisma.agentRun.deleteMany({ where: { disruptionId: id } });
      await prisma.workOrder.deleteMany({ where: { disruptionId: id } });
      await prisma.disruptionImpact.deleteMany({ where: { disruptionId: id } });
      await prisma.disruption.deleteMany({ where: { id } });
    }
  });

  it('1. GET /monitoring/status, PATCH /monitoring/config, and GET /monitoring/overview work without exposing PII', async () => {
    const statusRes = await request(app).get('/api/v1/monitoring/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.isSimulated).toBe(true);

    const cfgRes = await request(app)
      .patch('/api/v1/monitoring/config')
      .send({ enabled: false, intervalMs: 20000 });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.data.intervalMs).toBe(20000);

    const ovRes = await request(app).get('/api/v1/monitoring/overview');
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.data).toHaveProperty('summary');
    expect(ovRes.body.data).toHaveProperty('recentChanges');
    expect(ovRes.body.data).toHaveProperty('latestAgentRuns');
    const serialized = JSON.stringify(ovRes.body.data);
    expect(serialized).not.toContain('phone');
    expect(serialized).not.toContain('email');
  });

  it('2. No change detected when operational state is unchanged, and no replan triggered', async () => {
    const simRes = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'SEVERE_WEATHER', location: 'DEL', expectedDurationMin: 90 });
    expect(simRes.status).toBe(201);
    disruptionId = simRes.body.data.disruption.id as string;
    createdDisruptionIds.push(disruptionId);

    const orchRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/orchestrate`);
    expect(orchRes.status).toBe(201);
    v1PlanId = orchRes.body.data.recoveryPlan.id as string;

    const chgRes = await request(app).get(`/api/v1/disruptions/${disruptionId}/changes`);
    expect(chgRes.status).toBe(200);
    expect(chgRes.body.data.changesDetected).toBe(false);
    expect(chgRes.body.data.requiresReplan).toBe(false);

    const noReplan = await request(app).post(`/api/v1/disruptions/${disruptionId}/replan`).send({});
    expect(noReplan.status).toBe(200);
    expect(noReplan.body.data.replanTriggered).toBe(false);
  });

  it('3. Detects operational changes (duration & severity) and prevents duplicate change records', async () => {
    await prisma.disruption.update({
      where: { id: disruptionId },
      data: { expectedDurationMin: 210, severity: 'CRITICAL' },
    });

    const firstCheck = await request(app).get(`/api/v1/disruptions/${disruptionId}/changes`);
    expect(firstCheck.status).toBe(200);
    expect(firstCheck.body.data.changesDetected).toBe(true);
    expect(firstCheck.body.data.newChangesCount).toBeGreaterThanOrEqual(2);
    expect(firstCheck.body.data.requiresReplan).toBe(true);

    // Repeat check with unchanged state -> zero new duplicate change records
    const secondCheck = await request(app).get(`/api/v1/disruptions/${disruptionId}/changes`);
    expect(secondCheck.status).toBe(200);
    expect(secondCheck.body.data.newChangesCount).toBe(0);
  });

  it('4. Triggers dynamic replanning: marks V1 EXPIRED, creates V2 as PENDING_APPROVAL, preserves history', async () => {
    const replanRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/replan`).send({});
    expect(replanRes.status).toBe(200);
    expect(replanRes.body.data.replanTriggered).toBe(true);
    expect(replanRes.body.data.expiredPlanId).toBe(v1PlanId);
    expect(replanRes.body.data.newPlan.status).toBe('PENDING_APPROVAL');
    v2PlanId = replanRes.body.data.newPlan.id as string;
    expect(v2PlanId).not.toBe(v1PlanId);

    const histRes = await request(app).get(`/api/v1/disruptions/${disruptionId}/recovery-history`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.allPlans.length).toBeGreaterThanOrEqual(2);
    const oldPlan = histRes.body.data.allPlans.find((p: { id: string }) => p.id === v1PlanId);
    expect(oldPlan.status).toBe('EXPIRED');
    expect(oldPlan.replanReason).toBeTruthy();
  });

  it('5. Invalidated (EXPIRED) plan cannot be approved or executed; controller approval remains mandatory for V2', async () => {
    const v1Details = await request(app).get(`/api/v1/recovery-plans/${v1PlanId}/approval-details`);
    const v1OptId = (v1Details.body.data.options as Array<{ id: string }>)[0]?.id;

    const approveExpired = await request(app)
      .post(`/api/v1/recovery-plans/${v1PlanId}/approve`)
      .send({ optionId: v1OptId, rationale: 'Attempt expired plan', acknowledgeWarnings: true });
    expect(approveExpired.status).toBe(409);
    expect(approveExpired.body.error.code).toBe('PLAN_NOT_APPROVABLE');

    const execExpired = await request(app).post(`/api/v1/recovery-plans/${v1PlanId}/execute`).send({});
    expect(execExpired.status).toBe(400);
    expect(execExpired.body.error.code).toBe('APPROVAL_REQUIRED');

    // V2 also cannot be executed before controller approval
    const execV2Unapproved = await request(app).post(`/api/v1/recovery-plans/${v2PlanId}/execute`).send({});
    expect(execV2Unapproved.status).toBe(400);
    expect(execV2Unapproved.body.error.code).toBe('APPROVAL_REQUIRED');
  });

  it('6. Concurrent replanning protection prevents duplicate concurrent replans', async () => {
    const [r1, r2] = await Promise.all([
      request(app).post(`/api/v1/disruptions/${disruptionId}/replan`).send({ force: true }),
      request(app).post(`/api/v1/disruptions/${disruptionId}/replan`).send({ force: true }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('7. Operational event timeline returns chronological events & manual monitoring cycle succeeds', async () => {
    const tlRes = await request(app).get(`/api/v1/disruptions/${disruptionId}/timeline`);
    expect(tlRes.status).toBe(200);
    const events = tlRes.body.data.events as Array<{ timestamp: string; stage: string }>;
    expect(events.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < events.length; i++) {
      expect(new Date(events[i].timestamp).getTime()).toBeGreaterThanOrEqual(
        new Date(events[i - 1].timestamp).getTime()
      );
    }
    expect(events.some((e) => e.stage === 'DISRUPTION_DETECTED')).toBe(true);
    expect(events.some((e) => e.stage === 'OPERATIONAL_CHANGES_DETECTED')).toBe(true);
    expect(events.some((e) => e.stage === 'RECOVERY_PLAN_EXPIRED')).toBe(true);

    const runRes = await request(app)
      .post('/api/v1/monitoring/run')
      .send({ disruptionId, autoReplan: false });
    expect(runRes.status).toBe(200);
    expect(runRes.body.data.skipped).toBe(false);
  });
});
