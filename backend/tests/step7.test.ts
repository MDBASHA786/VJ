import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();
const createdDisruptionIds: string[] = [];

describe('Step 7 – Passenger Experience & Notification Management', () => {
  let disruptionId = '';
  let planId = '';
  let executableOptionId = '';
  let passengerId = '';
  let passengerPnr = '';
  let passengerEmail = '';
  let notificationId = '';

  afterAll(async () => {
    for (const id of createdDisruptionIds) {
      await prisma.notification.deleteMany({ where: { disruptionId: id } });
      await prisma.auditLog.deleteMany({ where: { disruptionId: id } });
      await prisma.recoveryPlan.deleteMany({ where: { disruptionId: id } });
      await prisma.agentRun.deleteMany({ where: { disruptionId: id } });
      await prisma.workOrder.deleteMany({ where: { disruptionId: id } });
      await prisma.disruptionImpact.deleteMany({ where: { disruptionId: id } });
      await prisma.disruption.deleteMany({ where: { id } });
    }
  });

  it('1. GET /passengers/affected returns affected passengers list', async () => {
    const res = await request(app).get('/api/v1/passengers/affected');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('items');
    expect(res.body).toHaveProperty('total');
    expect(Array.isArray(res.body.items)).toBe(true);
    expect(res.body.isSimulated).toBe(true);
  });

  it('2. GET /passengers returns passengers list (existing test guard)', async () => {
    const res = await request(app).get('/api/v1/passengers?limit=5');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    if (res.body.data.length > 0) {
      passengerId = res.body.data[0].id as string;
      passengerPnr = res.body.data[0].bookings?.[0]?.pnr as string ?? '';
      passengerEmail = res.body.data[0].email as string;
    }
  });

  it('3. GET /passengers/:id/journey returns journey comparison when passenger exists', async () => {
    if (!passengerId) return;
    const res = await request(app).get(`/api/v1/passengers/${passengerId}/journey`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('passenger');
    expect(res.body).toHaveProperty('bookings');
    expect(res.body).toHaveProperty('notifications');
    expect(res.body.isSimulated).toBe(true);
    // contactMasked should not expose full email
    expect(res.body.passenger.contactMasked).toMatch(/\*\*\*/);
  });

  it('4. GET /passengers/affected with filter=affected returns subset', async () => {
    const res = await request(app).get('/api/v1/passengers/affected?filter=affected');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
    // All returned items must have isAffected=true
    for (const p of res.body.items as Array<{ flags: { isAffected: boolean } }>) {
      expect(p.flags.isAffected).toBe(true);
    }
  });

  it('5. POST /passenger-portal/lookup fails with wrong email → 403', async () => {
    if (!passengerPnr) return;
    const res = await request(app)
      .post('/api/v1/passenger-portal/lookup')
      .send({ pnr: passengerPnr, email: 'wrong-email@example.com' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PASSENGER_ACCESS_DENIED');
  });

  it('6. POST /passenger-portal/lookup with correct PNR+email succeeds', async () => {
    if (!passengerPnr || !passengerEmail) return;
    const res = await request(app)
      .post('/api/v1/passenger-portal/lookup')
      .send({ pnr: passengerPnr, email: passengerEmail });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('passenger');
    expect(res.body).toHaveProperty('booking');
    expect(res.body.booking.pnr).toBe(passengerPnr);
    expect(res.body.isSimulated).toBe(true);
  });

  it('7. POST /recovery-plans/:id/notifications/generate fails on non-EXECUTED plan → 400', async () => {
    // Simulate + orchestrate → plan is PENDING_APPROVAL, not EXECUTED
    const simRes = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'AIRCRAFT_BREAKDOWN', location: 'DEL', expectedDurationMin: 90 });
    expect(simRes.status).toBe(201);
    disruptionId = simRes.body.data.disruption.id as string;
    createdDisruptionIds.push(disruptionId);

    const orchRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/orchestrate`);
    expect(orchRes.status).toBe(201);
    planId = orchRes.body.data.recoveryPlan.id as string;

    // Try to generate notifications on a PENDING_APPROVAL plan — must fail
    const genRes = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/notifications/generate`);
    expect(genRes.status).toBe(400);
    expect(genRes.body.error.code).toBe('PLAN_NOT_EXECUTED');
  });

  it('8. Execute plan then generate notifications → notifications created', async () => {
    // Get executable option
    const detailRes = await request(app).get(`/api/v1/recovery-plans/${planId}/approval-details`);
    expect(detailRes.status).toBe(200);
    const options = detailRes.body.data.options as Array<{ id: string; isExecutable: boolean }>;
    executableOptionId = options.find((o) => o.isExecutable)?.id ?? '';
    if (!executableOptionId) return;

    // Approve
    const approveRes = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/approve`)
      .send({ optionId: executableOptionId, rationale: 'Step 7 test execution', acknowledgeWarnings: true });
    expect(approveRes.status).toBe(200);

    // Execute
    const execRes = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/execute`)
      .send({ controllerId: 'ctrl-step7-test', controllerName: 'Step7 Test Controller' });
    expect(execRes.status).toBe(200);

    // Generate notifications
    const genRes = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/notifications/generate`);
    expect(genRes.status).toBe(200);
    expect(typeof genRes.body.createdCount).toBe('number');
    expect(genRes.body.isSimulated).toBe(true);
  });

  it('9. POST /notifications/dispatch dispatches pending notifications', async () => {
    const dispatchRes = await request(app)
      .post('/api/v1/notifications/dispatch')
      .send({ recoveryPlanId: planId });
    expect(dispatchRes.status).toBe(200);
    expect(typeof dispatchRes.body.deliveredCount).toBe('number');
    expect(typeof dispatchRes.body.failedCount).toBe('number');
    expect(dispatchRes.body.isSimulated).toBe(true);
  });

  it('10. Notifications deduplication: re-generate returns skippedDuplicatesCount > 0', async () => {
    // Generate again on the same EXECUTED plan
    const genRes2 = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/notifications/generate`);
    // Should succeed but skip duplicates
    expect(genRes2.status).toBe(200);
    expect(genRes2.body.skippedDuplicatesCount).toBeGreaterThan(0);
  });

  it('11. GET /passengers/:id/notifications returns notification list', async () => {
    if (!passengerId) return;
    const res = await request(app).get(`/api/v1/passengers/${passengerId}/notifications`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.isSimulated).toBe(true);
    if (res.body.data.length > 0) {
      notificationId = res.body.data[0].id as string;
    }
  });

  it('12. POST /notifications/:id/retry fails for non-FAILED notification → 400', async () => {
    // Create a DELIVERED notification to test retry guard
    const pax = await prisma.passenger.findFirst({ select: { id: true } });
    if (!pax) return;
    const notif = await prisma.notification.create({
      data: {
        passengerId: pax.id,
        channel: 'IN_APP',
        templateType: 'DISRUPTION_ALERT',
        subject: 'Test',
        messageBody: 'Test message for retry guard',
        status: 'DELIVERED',
        isSimulated: true,
        idempotencyKey: `retry-guard-test-${Date.now()}`,
        priorityScore: 10,
        providerName: 'in-app',
      },
    });
    const retryRes = await request(app).post(`/api/v1/notifications/${notif.id}/retry`);
    expect(retryRes.status).toBe(400);
    expect(retryRes.body.error.code).toBe('INVALID_RETRY_STATUS');
    await prisma.notification.delete({ where: { id: notif.id } });
  });

  it('13. POST /notifications/:id/retry succeeds for FAILED notification', async () => {
    const pax = await prisma.passenger.findFirst({ select: { id: true } });
    if (!pax) return;
    const notif = await prisma.notification.create({
      data: {
        passengerId: pax.id,
        channel: 'EMAIL',
        templateType: 'DELAY_NOTIFICATION',
        subject: 'Test Retry',
        messageBody: 'Test message for retry success',
        status: 'FAILED',
        isSimulated: true,
        idempotencyKey: `retry-success-test-${Date.now()}`,
        priorityScore: 10,
        providerName: 'email-sim',
        failureReason: 'Simulated send failure',
        retryCount: 1,
      },
    });
    const retryRes = await request(app).post(`/api/v1/notifications/${notif.id}/retry`);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.isSimulated).toBe(true);
    await prisma.notification.delete({ where: { id: notif.id } });
  });

  it('14. POST /notifications/:id/acknowledge verifies PNR+email and sets acknowledgedAt', async () => {
    if (!passengerPnr || !passengerEmail || !notificationId) return;
    const ackRes = await request(app)
      .post(`/api/v1/notifications/${notificationId}/acknowledge`)
      .send({ pnr: passengerPnr, email: passengerEmail, note: 'Confirmed via test' });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.updated).toBeDefined();
  });

  it('15. POST /notifications/:id/acknowledge with wrong credentials → 403', async () => {
    if (!notificationId) return;
    const ackRes = await request(app)
      .post(`/api/v1/notifications/${notificationId}/acknowledge`)
      .send({ pnr: 'WRONG0', email: 'wrong@example.com' });
    expect(ackRes.status).toBe(403);
    expect(ackRes.body.error.code).toBe('PASSENGER_ACCESS_DENIED');
  });
});
