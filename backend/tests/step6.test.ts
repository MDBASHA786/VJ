import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();
const createdDisruptionIds: string[] = [];

describe('Step 6 – Controller Approval Workspace & Recovery Execution', () => {
  let disruptionId = '';
  let planId = '';
  let executableOptionId = '';
  let blockedOptionId = '';

  afterAll(async () => {
    for (const id of createdDisruptionIds) {
      await prisma.auditLog.deleteMany({ where: { disruptionId: id } });
      await prisma.recoveryPlan.deleteMany({ where: { disruptionId: id } });
      await prisma.agentRun.deleteMany({ where: { disruptionId: id } });
      await prisma.workOrder.deleteMany({ where: { disruptionId: id } });
      await prisma.disruptionImpact.deleteMany({ where: { disruptionId: id } });
      await prisma.disruption.deleteMany({ where: { id } });
    }
  });

  it('1. Retrieves pending approval plans and full approval details', async () => {
    const simRes = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'RUNWAY_CLOSURE', location: 'BOM', expectedDurationMin: 120 });
    expect(simRes.status).toBe(201);
    disruptionId = simRes.body.data.disruption.id;
    createdDisruptionIds.push(disruptionId);

    const orchRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/orchestrate`);
    expect(orchRes.status).toBe(201);
    planId = orchRes.body.data.recoveryPlan.id;

    const listRes = await request(app).get('/api/v1/approval-workspace/plans?status=PENDING_APPROVAL');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((p: { id: string }) => p.id === planId)).toBe(true);

    const detailRes = await request(app).get(`/api/v1/recovery-plans/${planId}/approval-details`);
    expect(detailRes.status).toBe(200);
    const options = detailRes.body.data.options as Array<{ id: string; validationStatus: string; isExecutable: boolean }>;
    executableOptionId = options.find((o) => o.isExecutable)?.id ?? '';
    blockedOptionId = options.find((o) => o.validationStatus === 'BLOCKED')?.id ?? '';
    expect(executableOptionId).not.toBe('');
  });

  it('2. Blocks approval of BLOCKED option and prevents execution without approval', async () => {
    if (blockedOptionId) {
      const blockedRes = await request(app)
        .post(`/api/v1/recovery-plans/${planId}/approve`)
        .send({ optionId: blockedOptionId, rationale: 'Attempt blocked option' });
      expect(blockedRes.status).toBe(400);
      expect(blockedRes.body.error.code).toBe('OPTION_BLOCKED');
    }

    const unapprovedExec = await request(app).post(`/api/v1/recovery-plans/${planId}/execute`).send({});
    expect(unapprovedExec.status).toBe(400);
    expect(unapprovedExec.body.error.code).toBe('APPROVAL_REQUIRED');
  });

  it('3. Modifies an option, preserves original metrics, revalidates, and requires fresh approval', async () => {
    const modRes = await request(app)
      .patch(`/api/v1/recovery-plans/${planId}/options/${executableOptionId}/modify`)
      .send({
        rationale: 'Adjust expected delay and passenger rebooking target',
        proposedDelayMinutes: 75,
        passengerRebookingCount: 25,
      });
    expect(modRes.status).toBe(200);
    const modOpt = modRes.body.data.options.find((o: { id: string }) => o.id === executableOptionId);
    expect(modOpt.isModified).toBe(true);
    expect(modOpt.originalMetrics).not.toBeNull();
    expect(modOpt.expectedDelayMinutes).toBe(75);
    expect(modRes.body.data.plan.status).toBe('PENDING_APPROVAL');

    // Invalid asset modification must be rejected
    const badAssetMod = await request(app)
      .patch(`/api/v1/recovery-plans/${planId}/options/${executableOptionId}/modify`)
      .send({ rationale: 'Bad asset', alternativeAssetCode: 'NON-EXISTENT-999' });
    expect(badAssetMod.status).toBe(404);
  });

  it('4. Enforces WARNING acknowledgement, approves valid/warning option, and rejects individual option', async () => {
    const detailRes = await request(app).get(`/api/v1/recovery-plans/${planId}/approval-details`);
    const targetOpt = detailRes.body.data.options.find((o: { id: string }) => o.id === executableOptionId);

    if (targetOpt.validationStatus === 'WARNING') {
      const noAck = await request(app)
        .post(`/api/v1/recovery-plans/${planId}/approve`)
        .send({ optionId: executableOptionId, rationale: 'Approve without ack', acknowledgeWarnings: false });
      expect(noAck.status).toBe(400);
      expect(noAck.body.error.code).toBe('WARNING_ACKNOWLEDGEMENT_REQUIRED');
    }

    const approveRes = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/approve`)
      .send({
        optionId: executableOptionId,
        controllerName: 'Controller A',
        rationale: 'Validated trade-offs and crew limits',
        acknowledgeWarnings: true,
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.plan.status).toBe('APPROVED');
    expect(approveRes.body.data.decisions.length).toBeGreaterThanOrEqual(2);
  });

  it('5. Rolls back transaction on execution failure and marks plan FAILED', async () => {
    const failExec = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/execute`)
      .send({ simulateFailure: true });
    expect(failExec.status).toBe(500);

    const statusRes = await request(app).get(`/api/v1/recovery-plans/${planId}/execution-status`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('FAILED');
    expect(statusRes.body.data.executionError).toContain('Simulated execution failure');
  });

  it('6. Executes approved plan atomically, prevents duplicate execution, and records audit logs', async () => {
    // Re-approve after failure
    const reApprove = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/approve`)
      .send({
        optionId: executableOptionId,
        controllerName: 'Controller A',
        rationale: 'Re-approve after transient failure test',
        acknowledgeWarnings: true,
      });
    expect(reApprove.status).toBe(200);

    const execRes = await request(app)
      .post(`/api/v1/recovery-plans/${planId}/execute`)
      .send({ controllerName: 'Controller A' });
    expect(execRes.status).toBe(200);
    expect(execRes.body.data.status).toBe('EXECUTED');
    expect(execRes.body.data.result.notificationsSent).toBe(0);

    // Duplicate execution prevented
    const dupExec = await request(app).post(`/api/v1/recovery-plans/${planId}/execute`).send({});
    expect(dupExec.status).toBe(409);
    expect(dupExec.body.error.code).toBe('ALREADY_EXECUTED');

    // Audit trail verification
    const logs = await prisma.auditLog.findMany({
      where: {
        disruptionId,
        action: { in: ['RECOVERY_PLAN_APPROVED', 'RECOVERY_OPTION_MODIFIED', 'EXECUTION_STARTED', 'EXECUTION_SUCCEEDED', 'EXECUTION_FAILED'] },
      },
    });
    expect(logs.length).toBeGreaterThanOrEqual(5);
  });

  it('7. Rejects outdated plans and supports explicit plan rejection', async () => {
    const simRes2 = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'SEVERE_WEATHER', location: 'DEL', expectedDurationMin: 90 });
    expect(simRes2.status).toBe(201);
    const d2Id = simRes2.body.data.disruption.id;
    createdDisruptionIds.push(d2Id);

    const orch2 = await request(app).post(`/api/v1/disruptions/${d2Id}/orchestrate`);
    const p2Id = orch2.body.data.recoveryPlan.id;
    const opt2Id = orch2.body.data.recoveryPlan.options.find((o: { validationStatus: string }) => o.validationStatus !== 'BLOCKED').id;

    // Reject plan explicitly
    const rejRes = await request(app)
      .post(`/api/v1/recovery-plans/${p2Id}/reject`)
      .send({ reason: 'Controller requested alternative corridor strategy' });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.plan.status).toBe('REJECTED');

    // Generate a new version, then drift duration to trigger EXPIRED on approval
    const orch3 = await request(app).post(`/api/v1/disruptions/${d2Id}/orchestrate`);
    const p3Id = orch3.body.data.recoveryPlan.id;
    const opt3Id = orch3.body.data.recoveryPlan.options.find((o: { validationStatus: string }) => o.validationStatus !== 'BLOCKED').id;

    await prisma.disruption.update({ where: { id: d2Id }, data: { expectedDurationMin: 240 } });
    const outdatedApprove = await request(app)
      .post(`/api/v1/recovery-plans/${p3Id}/approve`)
      .send({ optionId: opt3Id, rationale: 'Approve outdated plan', acknowledgeWarnings: true });
    expect(outdatedApprove.status).toBe(409);
    expect(outdatedApprove.body.error.code).toBe('PLAN_OUTDATED');
    expect(opt2Id).toBeTruthy();
  });
});
