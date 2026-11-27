import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();

describe('Step 12 – Advanced Intelligence, Digital Twin & Differentiation', () => {
  const createdDisruptionIds: string[] = [];
  let disruptionId = '';
  let planId = '';

  afterAll(async () => {
    for (const id of createdDisruptionIds) {
      await prisma.operationalChange.deleteMany({ where: { disruptionId: id } });
      await prisma.notification.deleteMany({ where: { disruptionId: id } });
      await prisma.auditLog.deleteMany({ where: { disruptionId: id } });
      await prisma.controllerDecision.deleteMany({ where: { recoveryPlan: { disruptionId: id } } });
      await prisma.recoveryOption.deleteMany({ where: { recoveryPlan: { disruptionId: id } } });
      await prisma.recoveryPlan.deleteMany({ where: { disruptionId: id } });
      await prisma.agentRun.deleteMany({ where: { disruptionId: id } });
      await prisma.workOrder.deleteMany({ where: { disruptionId: id } });
      await prisma.disruptionImpact.deleteMany({ where: { disruptionId: id } });
      await prisma.disruption.deleteMany({ where: { id } });
    }
  });

  it('1. Ripple Graph & Digital Twin What-If Simulator (read-only, zero DB/notification mutation)', async () => {
    const simRes = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'SEVERE_WEATHER', location: 'BOM', severity: 'CRITICAL', expectedDurationMin: 120 });
    expect(simRes.status).toBe(201);
    disruptionId = simRes.body.data.disruption.id;
    createdDisruptionIds.push(disruptionId);

    const orchRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/orchestrate`);
    expect(orchRes.status).toBe(201);
    planId = orchRes.body.data.recoveryPlan.id;

    // Ripple graph
    const rippleRes = await request(app).get(`/api/v1/disruptions/${disruptionId}/ripple-graph`);
    expect(rippleRes.status).toBe(200);
    expect(rippleRes.body.data.nodes.length).toBeGreaterThan(1);
    expect(rippleRes.body.data.edges.length).toBeGreaterThan(0);

    // Snapshot DB counts before Digital Twin
    const notifBefore = await prisma.notification.count();
    const disBefore = await prisma.disruption.findUnique({ where: { id: disruptionId } });

    const twin2h = await request(app)
      .post(`/api/v1/disruptions/${disruptionId}/digital-twin`)
      .send({ durationMin: 120 });
    const twin6h = await request(app)
      .post(`/api/v1/disruptions/${disruptionId}/digital-twin`)
      .send({ durationMin: 360 });

    expect(twin2h.status).toBe(200);
    expect(twin6h.status).toBe(200);
    expect(twin6h.body.data.isSimulatedFuture).toBe(true);
    expect(twin6h.body.data.metrics.estimatedDelayMinutes).toBeGreaterThanOrEqual(
      twin2h.body.data.metrics.estimatedDelayMinutes
    );

    // Verify zero DB or notification mutations
    const notifAfter = await prisma.notification.count();
    const disAfter = await prisma.disruption.findUnique({ where: { id: disruptionId } });
    expect(notifAfter).toBe(notifBefore);
    expect(disAfter?.expectedDurationMin).toBe(disBefore?.expectedDurationMin);
  }, 30_000);

  it('2. AI War Room, Fairness Meter, Explainable Confidence & Cost/Carbon Ticker (BLOCKED never wins)', async () => {
    expect(planId).toBeTruthy();
    const res = await request(app).get(`/api/v1/recovery-plans/${planId}/intelligence`);
    expect(res.status).toBe(200);

    const data = res.body.data;
    expect(data.controllerApprovalMandatory).toBe(true);
    expect(data.warRoom.judge.advisoryOnly).toBe(true);
    expect(data.costTicker.isEstimated).toBe(true);
    expect(data.costTicker.totalEstimatedCost).toBeGreaterThan(0);

    // Judge winner must never be BLOCKED
    const winnerId = data.warRoom.judge.recommendedOptionId;
    if (winnerId) {
      const winnerOpt = data.options.find((o: { id: string }) => o.id === winnerId);
      expect(winnerOpt?.validationStatus).not.toBe('BLOCKED');
    }

    // Stale weather reduces confidence
    const bomWx = await prisma.weatherObservation.findUnique({ where: { locationCode: 'BOM' } });
    if (bomWx) {
      await prisma.weatherObservation.update({
        where: { locationCode: 'BOM' },
        data: { fetchedAt: new Date(Date.now() - 60 * 60_000), isLive: false, dataStatus: 'STALE' },
      });
      const staleRes = await request(app).get(`/api/v1/recovery-plans/${planId}/intelligence`);
      expect(staleRes.body.data.options[0].confidenceBreakdown.weatherDataStatus).toBe('STALE');
      expect(staleRes.body.data.options[0].confidenceBreakdown.dataFreshness).toBeLessThan(0.7);
    }
  });

  it('3. Predictive Radar, Override Patterns, Multi-Modal, Crew Re-Roster & Crowd Density', async () => {
    const radar = await request(app).get('/api/v1/intelligence/predictive-radar');
    expect(radar.status).toBe(200);
    expect(radar.body.data.advisoryOnly).toBe(true);
    for (const p of radar.body.data.predictions) {
      expect(p.isConfirmedDisruption).toBe(false);
    }

    const overrides = await request(app).get('/api/v1/intelligence/override-patterns');
    expect(overrides.status).toBe(200);
    expect(Array.isArray(overrides.body.data.patterns)).toBe(true);

    const multimodal = await request(app).get(`/api/v1/disruptions/${disruptionId}/multimodal-alternatives`);
    expect(multimodal.status).toBe(200);
    for (const alt of multimodal.body.data.alternatives) {
      expect(alt.bookingStatus).toBe('SUGGESTED_NOT_BOOKED');
    }

    const crew = await request(app).get(`/api/v1/disruptions/${disruptionId}/crew-reroster`);
    expect(crew.status).toBe(200);
    expect(Array.isArray(crew.body.data.recommendations)).toBe(true);

    const crowd = await request(app).get('/api/v1/intelligence/crowd-density');
    expect(crowd.status).toBe(200);
    expect(crowd.body.data.isSimulated).toBe(true);
  });

  it('4. Passenger Compensation Engine & Passenger AI Assistant protect cross-passenger privacy', async () => {
    const booking = await prisma.booking.findFirst({ include: { passenger: true } });
    expect(booking).toBeTruthy();

    const compRes = await request(app).get(`/api/v1/passengers/${booking!.passengerId}/compensation`);
    expect(compRes.status).toBe(200);
    expect(compRes.body.data.requiresHumanReview).toBe(true);
    expect(compRes.body.data.assessments.length).toBeGreaterThan(0);

    // Valid PNR + matching email succeeds
    const okChat = await request(app)
      .post('/api/v1/passenger-portal/assistant')
      .send({ pnr: booking!.pnr, email: booking!.passenger.email, question: 'Am I eligible for assistance?' });
    expect(okChat.status).toBe(200);
    expect(okChat.body.data.pnr).toBe(booking!.pnr);

    // Wrong email is rejected (no cross-passenger leak)
    const badChat = await request(app)
      .post('/api/v1/passenger-portal/assistant')
      .send({ pnr: booking!.pnr, email: 'wrong-person@example.com', question: 'Will I make my connection?' });
    expect(badChat.status).toBe(404);
  });
});
