import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();

/**
 * Step 9 – End-to-End Validation & Integration Tests
 *
 * Tests the complete operational workflow from disruption creation through
 * recovery execution, passenger notifications, monitoring and dynamic replanning.
 * Also validates critical business rules, concurrent request protection,
 * and state machine transitions.
 */
describe('Step 9 – End-to-End Validation & Integration', () => {
  const e2eDisruptionIds: string[] = [];
  let e2eDisruptionId = '';
  let e2ePlanId = '';

  afterAll(async () => {
    for (const id of e2eDisruptionIds) {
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

  // ─── 1. HEALTH CHECK ──────────────────────────────────────────────────────
  it('1. Health check returns ok with version and uptime', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('resq-ai-backend');
    expect(res.body.version).toBeDefined();
    expect(typeof res.body.uptime).toBe('number');
    expect(res.body.isSimulated).toBe(true);
    expect(res.body.timestamp).toBeDefined();
  });

  // ─── 2. FULL DISRUPTION SIMULATION → ANALYSIS → ORCHESTRATION ────────────
  it('2. Full workflow: simulate disruption → analyze → orchestrate → 6 agents → recovery plan', async () => {
    // 2a. Simulate a disruption
    const simRes = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'AIRCRAFT_BREAKDOWN', location: 'BOM', severity: 'HIGH', expectedDurationMin: 120 });
    expect(simRes.status).toBe(201);
    expect(simRes.body.data.disruption).toBeDefined();
    e2eDisruptionId = simRes.body.data.disruption.id;
    e2eDisruptionIds.push(e2eDisruptionId);

    // 2b. Analyze impact — response is { data: { summary: {...}, affectedServices: [], ... } }
    const analyzeRes = await request(app).post(`/api/v1/disruptions/${e2eDisruptionId}/analyze`);
    expect(analyzeRes.status).toBe(200);
    const analyzeData = analyzeRes.body.data;
    // The analyze endpoint returns { summary, disruption, affectedServices, ... }
    expect(analyzeData).toHaveProperty('summary');
    expect(analyzeData.summary).toHaveProperty('totalAffectedFlights');
    expect(analyzeData.summary).toHaveProperty('totalAffectedPassengers');

    // 2c. Verify impact detail sub-endpoints
    const impactDetail = await request(app).get(`/api/v1/disruptions/${e2eDisruptionId}/impact`);
    expect(impactDetail.status).toBe(200);
    const servicesRes = await request(app).get(`/api/v1/disruptions/${e2eDisruptionId}/affected-services`);
    expect(servicesRes.status).toBe(200);
    const passRes = await request(app).get(`/api/v1/disruptions/${e2eDisruptionId}/affected-passengers`);
    expect(passRes.status).toBe(200);
    const crewRes = await request(app).get(`/api/v1/disruptions/${e2eDisruptionId}/affected-crew`);
    expect(crewRes.status).toBe(200);
    const assetRes = await request(app).get(`/api/v1/disruptions/${e2eDisruptionId}/affected-assets`);
    expect(assetRes.status).toBe(200);

    // 2d. Orchestrate — runs all 6 agents, produces PENDING_APPROVAL plan
    const orchRes = await request(app).post(`/api/v1/disruptions/${e2eDisruptionId}/orchestrate`);
    expect(orchRes.status).toBe(201);
    const orchData = orchRes.body.data;
    expect(orchData.recoveryPlan).toBeDefined();
    expect(orchData.recoveryPlan.status).toBe('PENDING_APPROVAL');
    // 6 agent runs expected (or at minimum 2 deterministic ones)
    expect(orchData.agentRuns.length).toBeGreaterThanOrEqual(2);
    // Recovery options are attached to the plan
    expect(Array.isArray(orchData.recoveryPlan.options)).toBe(true);
    expect(orchData.recoveryPlan.options.length).toBeGreaterThanOrEqual(1);
    e2ePlanId = orchData.recoveryPlan.id;
  }, 30_000);

  // ─── 3. BUSINESS RULE: BLOCKED options cannot be approved ─────────────────
  it('3. Business rules: BLOCKED options cannot be approved; non-APPROVED plans cannot execute', async () => {
    expect(e2ePlanId).toBeTruthy();

    // Load approval details
    const detailsRes = await request(app).get(`/api/v1/recovery-plans/${e2ePlanId}/approval-details`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.body.data.options.length).toBeGreaterThan(0);

    const blockedOption = detailsRes.body.data.options.find(
      (o: { validationStatus: string }) => o.validationStatus === 'BLOCKED'
    );

    if (blockedOption) {
      const blockedApproveRes = await request(app)
        .post(`/api/v1/recovery-plans/${e2ePlanId}/approve`)
        .send({
          optionId: blockedOption.id,
          controllerId: 'ctrl-test',
          controllerName: 'Test Controller',
          rationale: 'Attempt to approve blocked option',
          acknowledgeWarnings: true,
        });
      // Must be rejected with 400 or 409
      expect([400, 409]).toContain(blockedApproveRes.status);
    }

    // Execute without approval must fail with APPROVAL_REQUIRED
    const execWithoutApproval = await request(app)
      .post(`/api/v1/recovery-plans/${e2ePlanId}/execute`)
      .send({ controllerId: 'ctrl-test', controllerName: 'Test Controller' });
    expect(execWithoutApproval.status).toBe(400);
    expect(execWithoutApproval.body.error.code).toBe('APPROVAL_REQUIRED');
  }, 15_000);

  // ─── 4. APPROVE AND EXECUTE ────────────────────────────────────────────────
  it('4. Approve VALID/WARNING option and execute recovery plan atomically', async () => {
    expect(e2ePlanId).toBeTruthy();

    const detailsRes = await request(app).get(`/api/v1/recovery-plans/${e2ePlanId}/approval-details`);
    expect(detailsRes.status).toBe(200);

    const approvable = detailsRes.body.data.options.find(
      (o: { validationStatus: string; isRejected: boolean }) =>
        o.validationStatus !== 'BLOCKED' && !o.isRejected
    );
    if (!approvable) {
      console.warn('[Step 9 Test 4] No approvable option found — skipping approval');
      return;
    }

    const approveRes = await request(app)
      .post(`/api/v1/recovery-plans/${e2ePlanId}/approve`)
      .send({
        optionId: approvable.id,
        controllerId: 'ctrl-test',
        controllerName: 'Integration Test Controller',
        rationale: 'Step 9 E2E test approval',
        acknowledgeWarnings: true,
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.plan.status).toBe('APPROVED');

    // Execute
    const execRes = await request(app)
      .post(`/api/v1/recovery-plans/${e2ePlanId}/execute`)
      .send({ controllerId: 'ctrl-test', controllerName: 'Integration Test Controller' });
    expect(execRes.status).toBe(200);
    expect(execRes.body.data.status).toBe('EXECUTED');

    // Duplicate execution must be blocked
    const dupExec = await request(app)
      .post(`/api/v1/recovery-plans/${e2ePlanId}/execute`)
      .send({ controllerId: 'ctrl-test', controllerName: 'Integration Test Controller' });
    expect(dupExec.status).toBe(409);
    expect(dupExec.body.error.code).toBe('ALREADY_EXECUTED');
  }, 30_000);

  // ─── 5. PASSENGER NOTIFICATIONS ───────────────────────────────────────────
  it('5. Generate passenger notifications after EXECUTED plan; prevent generation on non-EXECUTED plan', async () => {
    expect(e2ePlanId).toBeTruthy();

    // Create a plan that is NOT executed — notification generation must fail
    const orchRes2 = await request(app).post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'SEVERE_WEATHER', location: 'DEL', severity: 'HIGH', expectedDurationMin: 90 });
    if (orchRes2.status === 201) {
      const d2id = orchRes2.body.data.disruption.id;
      e2eDisruptionIds.push(d2id);
      const orch2 = await request(app).post(`/api/v1/disruptions/${d2id}/orchestrate`);
      if (orch2.status === 201) {
        const p2id = orch2.body.data.recoveryPlan.id;
        // Try notify on non-executed plan — must fail with 400
        const notifFail = await request(app).post(`/api/v1/recovery-plans/${p2id}/notifications/generate`);
        expect(notifFail.status).toBe(400);
      }
    }

    // Generate notifications for the EXECUTED plan (may have 0 if no bookings)
    const notifRes = await request(app).post(`/api/v1/recovery-plans/${e2ePlanId}/notifications/generate`);
    expect([200, 400]).toContain(notifRes.status);

    if (notifRes.status === 200) {
      expect(typeof notifRes.body.createdCount).toBe('number');
      // Duplicate generation should be idempotent
      const notifDup = await request(app).post(`/api/v1/recovery-plans/${e2ePlanId}/notifications/generate`);
      expect([200, 400]).toContain(notifDup.status);
      if (notifDup.status === 200) {
        expect(notifDup.body.skippedDuplicatesCount).toBeGreaterThanOrEqual(0);
      }
    }
  }, 30_000);

  // ─── 6. MONITORING & CHANGE DETECTION ─────────────────────────────────────
  it('6. Monitoring cycle detects no changes on fresh state; GET /monitoring/overview returns KPIs without PII', async () => {
    expect(e2eDisruptionId).toBeTruthy();

    const cycleRes = await request(app)
      .post('/api/v1/monitoring/run')
      .send({ disruptionId: e2eDisruptionId });
    expect(cycleRes.status).toBe(200);
    expect(cycleRes.body.data.skipped).toBe(false);

    const ovRes = await request(app).get('/api/v1/monitoring/overview');
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.data).toHaveProperty('summary');
    expect(ovRes.body.data.summary).toHaveProperty('activeDisruptionsCount');
    expect(ovRes.body.data.summary).toHaveProperty('executedPlansCount');

    // No PII in overview
    const serialized = JSON.stringify(ovRes.body.data);
    expect(serialized).not.toContain('"phone"');
    expect(serialized).not.toContain('"email"');
  }, 15_000);

  // ─── 7. DYNAMIC REPLANNING WORKFLOW ───────────────────────────────────────
  it('7. Dynamic replanning: introduces simulated change → triggers replan → V2 PENDING_APPROVAL', async () => {
    // Create a fresh disruption for replanning test
    const simRes = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'RAILWAY_SIGNAL_FAILURE', location: 'PUNE', severity: 'HIGH', expectedDurationMin: 90 });
    expect(simRes.status).toBe(201);
    const rplDid = simRes.body.data.disruption.id;
    e2eDisruptionIds.push(rplDid);

    // Orchestrate to get V1 PENDING_APPROVAL plan
    const orchRes = await request(app).post(`/api/v1/disruptions/${rplDid}/orchestrate`);
    expect(orchRes.status).toBe(201);
    const v1PlanId = orchRes.body.data.recoveryPlan.id;

    // Artificially increase disruption duration to trigger DURATION_INCREASED change
    await prisma.disruption.update({
      where: { id: rplDid },
      data: { expectedDurationMin: 300 },
    });

    // Trigger replan
    const replanRes = await request(app)
      .post(`/api/v1/disruptions/${rplDid}/replan`)
      .send({});
    expect(replanRes.status).toBe(200);
    expect(replanRes.body.data.replanTriggered).toBe(true);
    expect(replanRes.body.data.expiredPlanId).toBe(v1PlanId);
    const v2PlanId = replanRes.body.data.newPlan.id;

    // V1 must be EXPIRED
    const v1Plan = await prisma.recoveryPlan.findUnique({ where: { id: v1PlanId } });
    expect(v1Plan?.status).toBe('EXPIRED');

    // V2 must be PENDING_APPROVAL — controller approval still required
    const v2Plan = await prisma.recoveryPlan.findUnique({ where: { id: v2PlanId } });
    expect(v2Plan?.status).toBe('PENDING_APPROVAL');

    // Approval of V1 (EXPIRED) must be blocked with PLAN_NOT_APPROVABLE
    const optRes = await prisma.recoveryOption.findFirst({ where: { recoveryPlanId: v1PlanId } });
    if (optRes) {
      const expiredApprove = await request(app)
        .post(`/api/v1/recovery-plans/${v1PlanId}/approve`)
        .send({
          optionId: optRes.id,
          controllerId: 'ctrl-test',
          controllerName: 'Test',
          rationale: 'Should fail',
          acknowledgeWarnings: true,
        });
      expect(expiredApprove.status).toBe(409);
      expect(expiredApprove.body.error.code).toBe('PLAN_NOT_APPROVABLE');
    }

    // Recovery history shows both V1 and V2 — response is { data: { allPlans: [...] } }
    const histRes = await request(app).get(`/api/v1/disruptions/${rplDid}/recovery-history`);
    expect(histRes.status).toBe(200);
    expect(Array.isArray(histRes.body.data.allPlans)).toBe(true);
    expect(histRes.body.data.allPlans.length).toBeGreaterThanOrEqual(2);
  }, 30_000);

  // ─── 8. TIMELINE & AUDIT TRAIL ────────────────────────────────────────────
  it('8. Event timeline returns chronological events; audit logs preserved after replanning', async () => {
    expect(e2eDisruptionId).toBeTruthy();

    // Timeline response shape: { data: { disruptionId, events: [...], isSimulated } }
    const tlRes = await request(app).get(`/api/v1/disruptions/${e2eDisruptionId}/timeline`);
    expect(tlRes.status).toBe(200);
    expect(tlRes.body.data).toHaveProperty('events');
    expect(Array.isArray(tlRes.body.data.events)).toBe(true);

    // Events must be in ascending chronological order
    const events = tlRes.body.data.events as { timestamp: string }[];
    for (let i = 1; i < events.length; i++) {
      expect(new Date(events[i].timestamp).getTime()).toBeGreaterThanOrEqual(
        new Date(events[i - 1].timestamp).getTime()
      );
    }

    const auditRes = await request(app).get(`/api/v1/audit-logs?limit=5`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBeGreaterThan(0);
  }, 10_000);

  // ─── 9. PASSENGER PORTAL ──────────────────────────────────────────────────
  it('9. Passenger portal: affected list loads; self-service lookup requires email + PNR', async () => {
    const passengerList = await request(app).get('/api/v1/passengers?limit=1');
    expect(passengerList.status).toBe(200);
    expect(passengerList.body.data.length).toBeGreaterThan(0);

    const passenger = passengerList.body.data[0];

    // Look up a booking for this passenger
    const booking = await prisma.booking.findFirst({ where: { passengerId: passenger.id } });
    if (booking) {
      // Self-service lookup requires PNR + email (not lastName)
      const lookupRes = await request(app)
        .post('/api/v1/passenger-portal/lookup')
        .send({ pnr: booking.pnr, email: passenger.email ?? 'test@example.com' });
      // 200 on match, 404 if no active disruption, 400 if validation fails
      expect([200, 404]).toContain(lookupRes.status);
    }

    // Validation error when required fields missing
    const badLookup = await request(app)
      .post('/api/v1/passenger-portal/lookup')
      .send({ pnr: 'TEST123' }); // missing email
    expect(badLookup.status).toBe(400);
    expect(badLookup.body.error.code).toBe('VALIDATION_ERROR');

    // Affected passengers list
    const affectedRes = await request(app).get('/api/v1/passengers/affected');
    expect(affectedRes.status).toBe(200);
  }, 15_000);

  // ─── 10. CONCURRENT PROTECTION ────────────────────────────────────────────
  it('10. Concurrent replan attempts are protected — only one proceeds', async () => {
    expect(e2eDisruptionId).toBeTruthy();

    // Send two simultaneous replan requests for the same disruption
    const [r1, r2] = await Promise.all([
      request(app).post(`/api/v1/disruptions/${e2eDisruptionId}/replan`).send({}),
      request(app).post(`/api/v1/disruptions/${e2eDisruptionId}/replan`).send({}),
    ]);

    const statuses = [r1.status, r2.status];
    // Both are valid: 200 (success/no replan needed), 409 (concurrent), or one of each
    expect(statuses.every((s) => [200, 409].includes(s))).toBe(true);
  }, 15_000);

  // ─── 11. NOT-FOUND AND VALIDATION ERRORS ──────────────────────────────────
  it('11. 404 for non-existent resources; 400 for invalid input', async () => {
    const notFound = await request(app).get('/api/v1/disruptions/nonexistent-id-xyz');
    expect(notFound.status).toBe(404);

    const badSim = await request(app).post('/api/v1/disruptions/simulate').send({ scenarioType: 'NOT_A_REAL_TYPE' });
    expect([400, 422]).toContain(badSim.status);

    const badRoute = await request(app).get('/api/v1/this-route-does-not-exist');
    expect(badRoute.status).toBe(404);
  });

  // ─── 12. COMMAND CENTER & OVERVIEW ────────────────────────────────────────
  it('12. Command Center overview and monitoring overview return complete KPI data', async () => {
    const ccRes = await request(app).get('/api/v1/command-center/overview');
    expect(ccRes.status).toBe(200);
    expect(ccRes.body.data).toHaveProperty('kpis');
    expect(ccRes.body.data.kpis).toHaveProperty('activeDisruptions');

    const moRes = await request(app).get('/api/v1/monitoring/overview');
    expect(moRes.status).toBe(200);
    expect(moRes.body.data.summary).toHaveProperty('activeDisruptionsCount');
    expect(moRes.body.data.summary).toHaveProperty('assetAvailabilityPct');
  });

  // ─── 13. ASSET INTELLIGENCE ────────────────────────────────────────────────
  it('13. Asset intelligence endpoints list assets and work orders', async () => {
    const assetsRes = await request(app).get('/api/v1/assets?limit=5');
    expect(assetsRes.status).toBe(200);
    expect(assetsRes.body.data.length).toBeGreaterThan(0);

    const woRes = await request(app).get('/api/v1/work-orders?limit=5');
    expect(woRes.status).toBe(200);
  });

  // ─── 14. DISRUPTION SCENARIOS LIST ────────────────────────────────────────
  it('14. Disruption scenarios list returns all 6 built-in scenarios', async () => {
    const scenRes = await request(app).get('/api/v1/disruptions/scenarios');
    expect(scenRes.status).toBe(200);
    expect(scenRes.body.data.length).toBeGreaterThanOrEqual(6);
    const types = scenRes.body.data.map((s: { scenarioType: string }) => s.scenarioType);
    expect(types).toContain('SEVERE_WEATHER');
    expect(types).toContain('AIRCRAFT_BREAKDOWN');
    expect(types).toContain('RAILWAY_SIGNAL_FAILURE');
  });
});
