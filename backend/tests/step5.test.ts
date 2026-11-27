import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';
import { aiProviderService } from '../src/services/aiProvider.service.js';
import { validateRecoveryOption } from '../src/services/recoveryValidation.service.js';
import { simulateRecoveryOption } from '../src/services/recoverySimulation.service.js';
import { agentOrchestrator } from '../src/agents/agentOrchestrator.js';

const app = createApp();

describe('Step 5 – AI Agent Orchestration & Recovery Planning', () => {
  let disruptionId = '';
  let planId = '';

  afterAll(async () => {
    if (disruptionId) {
      await prisma.auditLog.deleteMany({ where: { disruptionId } });
      await prisma.recoveryPlan.deleteMany({ where: { disruptionId } });
      await prisma.agentRun.deleteMany({ where: { disruptionId } });
      await prisma.workOrder.deleteMany({ where: { disruptionId } });
      await prisma.disruptionImpact.deleteMany({ where: { disruptionId } });
      await prisma.disruption.deleteMany({ where: { id: disruptionId } });
    }
  });

  it('1. AI Provider Adapter: handles success, failure fallback, and invalid response fallback', async () => {
    const fallback = {
      summary: 'Deterministic fallback summary for testing.',
      explanation: 'Deterministic fallback explanation when AI is unavailable.',
      keyInsights: ['Deterministic insight 1'],
    };

    // Success
    const okRes = await aiProviderService.generateAdvisory({
      agentName: 'TestAgent',
      facts: { count: 5 },
      deterministicFallback: fallback,
      adapterOverride: {
        name: 'mock-gemini',
        async generateJson() {
          return {
            summary: 'AI generated summary from operational facts.',
            explanation: 'AI explanation grounded strictly in provided facts.',
            keyInsights: ['5 items impacted'],
          };
        },
      },
    });
    expect(okRes.executionMode).toBe('AI_ENHANCED');
    expect(okRes.providerUsed).toBe('mock-gemini');
    expect(okRes.fallbackUsed).toBe(false);

    // Failure / timeout
    const failRes = await aiProviderService.generateAdvisory({
      agentName: 'TestAgent',
      facts: { count: 5 },
      deterministicFallback: fallback,
      adapterOverride: {
        name: 'mock-gemini',
        async generateJson() {
          throw new Error('Request timed out');
        },
      },
    });
    expect(failRes.executionMode).toBe('FALLBACK');
    expect(failRes.providerUsed).toBe('fallback');
    expect(failRes.fallbackUsed).toBe(true);
    expect(failRes.errorMessage).toContain('timed out');
    expect(failRes.advisory.summary).toBe(fallback.summary);

    // Invalid schema response
    const invalidRes = await aiProviderService.generateAdvisory({
      agentName: 'TestAgent',
      facts: { count: 5 },
      deterministicFallback: fallback,
      adapterOverride: {
        name: 'mock-gemini',
        async generateJson() {
          return { badField: 123 };
        },
      },
    });
    expect(invalidRes.executionMode).toBe('FALLBACK');
    expect(invalidRes.fallbackUsed).toBe(true);
    expect(invalidRes.errorMessage).toContain('Invalid AI response schema');
  });

  it('2. Business Rule Validation: assigns VALID, WARNING, and BLOCKED deterministically', () => {
    const valid = validateRecoveryOption({
      strategyType: 'ASSET_SWAP',
      disruptionCategory: 'WEATHER',
      scenarioType: 'SEVERE_WEATHER',
      expectedDurationMin: 90,
      affectedFlightsCount: 3,
      affectedTrainsCount: 0,
      affectedPassengersCount: 80,
      connectingJourneysCount: 10,
      specialNeedsPassengersCount: 2,
      crewAtRiskCount: 1,
      standbyCrewAvailableCount: 3,
      operationalSpareAircraftCount: 2,
      operationalSpareTrainsetCount: 1,
      faultedRunwayOrTrackCount: 0,
      alternativeScheduledServicesCount: 4,
      estimatedAlternativeSeatCapacity: 180,
    });
    expect(valid.validationStatus).toBe('VALID');
    expect(valid.isExecutable).toBe(true);

    const warning = validateRecoveryOption({
      strategyType: 'REBOOK_AND_BRIDGE',
      disruptionCategory: 'WEATHER',
      scenarioType: 'SEVERE_WEATHER',
      expectedDurationMin: 90,
      affectedFlightsCount: 3,
      affectedTrainsCount: 0,
      affectedPassengersCount: 250,
      connectingJourneysCount: 10,
      specialNeedsPassengersCount: 3,
      crewAtRiskCount: 2,
      standbyCrewAvailableCount: 1,
      operationalSpareAircraftCount: 0,
      operationalSpareTrainsetCount: 0,
      faultedRunwayOrTrackCount: 0,
      alternativeScheduledServicesCount: 2,
      estimatedAlternativeSeatCapacity: 90,
    });
    expect(warning.validationStatus).toBe('WARNING');
    expect(warning.constraints.length).toBeGreaterThan(0);

    const blocked = validateRecoveryOption({
      strategyType: 'ASSET_SWAP',
      disruptionCategory: 'INFRASTRUCTURE',
      scenarioType: 'RUNWAY_CLOSURE',
      expectedDurationMin: 120,
      affectedFlightsCount: 4,
      affectedTrainsCount: 0,
      affectedPassengersCount: 100,
      connectingJourneysCount: 5,
      specialNeedsPassengersCount: 0,
      crewAtRiskCount: 0,
      standbyCrewAvailableCount: 2,
      operationalSpareAircraftCount: 0,
      operationalSpareTrainsetCount: 0,
      faultedRunwayOrTrackCount: 1,
      alternativeScheduledServicesCount: 3,
      estimatedAlternativeSeatCapacity: 135,
    });
    expect(blocked.validationStatus).toBe('BLOCKED');
    expect(blocked.isExecutable).toBe(false);
  });

  it('3. Recovery Simulation: produces deterministic calculations with zero randomness', () => {
    const input = {
      strategyType: 'REROUTE' as const,
      validationStatus: 'VALID' as const,
      expectedDurationMin: 120,
      affectedFlightsCount: 4,
      affectedTrainsCount: 2,
      affectedPassengersCount: 100,
      connectingJourneysCount: 15,
      crewAtRiskCount: 2,
      standbyCrewAvailableCount: 3,
      operationalSpareAircraftCount: 1,
      operationalSpareTrainsetCount: 1,
      estimatedAlternativeSeatCapacity: 200,
    };
    const sim1 = simulateRecoveryOption(input);
    const sim2 = simulateRecoveryOption(input);
    expect(sim1).toEqual(sim2);
    expect(sim1.passengersRecoveredCount + sim1.passengersRemainingCount).toBe(100);
    expect(sim1.estimatedCost).toBeGreaterThan(0);
  });

  it('4. Orchestrates all 6 agents, handoffs, recovery options, and comparison via API', async () => {
    const simRes = await request(app)
      .post('/api/v1/disruptions/simulate')
      .send({ scenarioType: 'RUNWAY_CLOSURE', location: 'BOM', expectedDurationMin: 120 });
    expect(simRes.status).toBe(201);
    disruptionId = simRes.body.data.disruption.id;

    const orchRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/orchestrate`);
    expect(orchRes.status).toBe(201);
    const { agentRuns, recoveryPlan, workflowRunId } = orchRes.body.data;
    expect(workflowRunId).toMatch(/^WF-/);
    expect(agentRuns.length).toBe(6);

    const names = agentRuns.map((r: { agentName: string }) => r.agentName);
    expect(names).toEqual([
      'DisruptionDetection',
      'ImpactAnalysis',
      'InfrastructureTriage',
      'RecoveryPlanning',
      'PassengerExperience',
      'DynamicReplanning',
    ]);
    expect(agentRuns[0].nextAgent).toContain('ImpactAnalysis');
    expect(agentRuns[3].nextAgent).toBe('PassengerExperience');

    planId = recoveryPlan.id;
    expect(recoveryPlan.options.length).toBeGreaterThanOrEqual(2);
    // AI agents must never auto-approve or auto-execute
    expect(['PENDING_APPROVAL', 'DRAFT']).toContain(recoveryPlan.status);

    // Compare endpoint
    const compRes = await request(app).get(`/api/v1/recovery-plans/${planId}/compare`);
    expect(compRes.status).toBe(200);
    expect(compRes.body.data.options.length).toBeGreaterThanOrEqual(2);
    const blockedOpts = compRes.body.data.options.filter((o: { validationStatus: string }) => o.validationStatus === 'BLOCKED');
    for (const b of blockedOpts) {
      expect(b.isExecutable).toBe(false);
      expect(b.isRecommended).toBe(false);
    }
  });

  it('5. Agent activity timeline, re-validate, re-simulate, dynamic replan detection, and audit logs', async () => {
    const runsRes = await request(app).get(`/api/v1/disruptions/${disruptionId}/agent-runs`);
    expect(runsRes.status).toBe(200);
    expect(runsRes.body.data.length).toBeGreaterThanOrEqual(6);

    const valRes = await request(app).post(`/api/v1/recovery-plans/${planId}/validate`);
    expect(valRes.status).toBe(200);

    const simRes = await request(app).post(`/api/v1/recovery-plans/${planId}/simulate`);
    expect(simRes.status).toBe(200);

    // Simulate duration drift -> Dynamic Replanning Agent must flag replanNeeded = true
    await prisma.disruption.update({
      where: { id: disruptionId },
      data: { expectedDurationMin: 240 },
    });

    const replanRes = await request(app).post(`/api/v1/disruptions/${disruptionId}/replan-check`);
    expect(replanRes.status).toBe(200);
    expect(replanRes.body.data.replanNeeded).toBe(true);
    expect(replanRes.body.data.replanReason).toContain('Expected duration increased');

    // Also verify orchestrator with explicit mock AI adapter stores AI_ENHANCED mode
    const aiOrch = await agentOrchestrator.orchestrateDisruption(disruptionId, {
      adapterOverride: {
        name: 'test-gemini',
        async generateJson() {
          return {
            summary: 'Mock Gemini advisory summary for orchestration test.',
            explanation: 'Mock Gemini explanation using verified operational metrics.',
            keyInsights: ['Verified insight'],
          };
        },
      },
    });
    expect(aiOrch.agentRuns[0].executionMode).toBe('AI_ENHANCED');
    expect(aiOrch.agentRuns[0].providerUsed).toBe('test-gemini');

    // Audit logs recorded
    const logs = await prisma.auditLog.findMany({
      where: { disruptionId, action: { in: ['AGENT_STEP_COMPLETED', 'RECOVERY_PLAN_VALIDATED', 'RECOVERY_PLAN_SIMULATED'] } },
    });
    expect(logs.length).toBeGreaterThanOrEqual(8);
  });
});
