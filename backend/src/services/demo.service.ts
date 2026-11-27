import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { impactAnalysisService } from './impactAnalysis.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';
import { auditService } from './audit.service.js';

export type DemoScenarioKey = 'SCENARIO_A_WEATHER' | 'SCENARIO_B_RUNWAY' | 'SCENARIO_C_DYNAMIC';

interface DemoScenarioSpec {
  key: DemoScenarioKey;
  code: string;
  title: string;
  description: string;
  category: 'WEATHER' | 'INFRASTRUCTURE';
  scenarioType: 'SEVERE_WEATHER' | 'RUNWAY_CLOSURE' | 'RAILWAY_SIGNAL_FAILURE';
  severity: 'HIGH' | 'CRITICAL';
  priority: number;
  location: string;
  expectedDurationMin: number;
  rootAssetCode: string;
  highlights: string[];
  /** For Scenario C, optionally pre-generate V1 plan if none exists so drift + replan can be shown immediately */
  preOrchestrateV1?: boolean;
}

export const DEMO_SCENARIOS: Record<DemoScenarioKey, DemoScenarioSpec> = {
  SCENARIO_A_WEATHER: {
    key: 'SCENARIO_A_WEATHER',
    code: 'DEMO-A',
    title: '[SIMULATED] Scenario A: Severe Weather Disruption – BOM Hub',
    description:
      'Severe thunderstorm cell and crosswinds at Mumbai (BOM) restricting hub arrivals, departures, and feeder rail connections.',
    category: 'WEATHER',
    scenarioType: 'SEVERE_WEATHER',
    severity: 'CRITICAL',
    priority: 1,
    location: 'BOM',
    expectedDurationMin: 150,
    rootAssetCode: 'BOM-RWY-27R',
    highlights: [
      'Severe weather detection across BOM hub',
      'Cascading flight & train impact + passenger connections',
      'Asset & crew FDTL constraint evaluation',
      '6-agent advisory pipeline & multi-strategy recovery comparison',
      'Controller approval, atomic execution & passenger notifications',
    ],
  },
  SCENARIO_B_RUNWAY: {
    key: 'SCENARIO_B_RUNWAY',
    code: 'DEMO-B',
    title: '[SIMULATED] Scenario B: Airport Runway Closure – DEL 28L',
    description:
      'Primary runway DEL-RWY-28L closed for emergency surface inspection, forcing holding, diversions, and strict validation constraints.',
    category: 'INFRASTRUCTURE',
    scenarioType: 'RUNWAY_CLOSURE',
    severity: 'CRITICAL',
    priority: 1,
    location: 'DEL',
    expectedDurationMin: 120,
    rootAssetCode: 'DEL-RWY-28L',
    highlights: [
      'Runway closure detection & root asset triage',
      'Cascading flight & passenger connection impact',
      'BLOCKED / WARNING constraint validation in action',
      'Strategy comparison & explicit controller approval',
    ],
  },
  SCENARIO_C_DYNAMIC: {
    key: 'SCENARIO_C_DYNAMIC',
    code: 'DEMO-C',
    title: '[SIMULATED] Scenario C: Dynamic Disruption Change – Pune Signal Corridor',
    description:
      'Automated block signaling fault on Mumbai–Pune corridor with V1 plan ready to demonstrate operational drift, monitoring, and V2 dynamic replanning.',
    category: 'INFRASTRUCTURE',
    scenarioType: 'RAILWAY_SIGNAL_FAILURE',
    severity: 'HIGH',
    priority: 2,
    location: 'PUNE',
    expectedDurationMin: 90,
    rootAssetCode: 'SIG-MBP-04',
    preOrchestrateV1: true,
    highlights: [
      'Initial disruption & V1 recovery plan (PENDING_APPROVAL)',
      'Deterministic operational drift (duration / severity escalation)',
      'Monitoring cycle & deduplicated change detection',
      'Dynamic replanning: V1 EXPIRED → V2 PENDING_APPROVAL',
      'Mandatory fresh controller approval & full timeline audit',
    ],
  },
};

export const demoService = {
  listScenarios() {
    return Object.values(DEMO_SCENARIOS).map((s) => ({
      ...s,
      isSimulated: true,
    }));
  },

  /**
   * Deterministically prepares one of the 3 showcase scenarios without wiping existing data.
   * Idempotent: if the scenario disruption already exists, reuses it cleanly.
   */
  async prepareScenario(scenarioKey: DemoScenarioKey) {
    const spec = DEMO_SCENARIOS[scenarioKey];
    if (!spec) {
      throw new AppError(400, 'INVALID_DEMO_SCENARIO', `Unknown demo scenario: ${scenarioKey}`);
    }

    let disruption = await prisma.disruption.findUnique({
      where: { code: spec.code },
      include: { rootAsset: true },
    });

    let created = false;
    if (!disruption) {
      const rootAsset = await prisma.asset.findUnique({ where: { code: spec.rootAssetCode } });
      disruption = await prisma.disruption.create({
        data: {
          code: spec.code,
          title: spec.title,
          description: spec.description,
          category: spec.category,
          scenarioType: spec.scenarioType,
          severity: spec.severity,
          priority: spec.priority,
          status: 'TRIAGING',
          location: spec.location,
          expectedDurationMin: spec.expectedDurationMin,
          rootAssetId: rootAsset?.id ?? null,
          isSimulated: true,
        },
        include: { rootAsset: true },
      });
      created = true;

      await auditService.log({
        disruptionId: disruption.id,
        actorType: 'SYSTEM',
        actorId: 'demo-preparer',
        action: 'DEMO_SCENARIO_PREPARED',
        entityType: 'Disruption',
        entityId: disruption.id,
        details: { scenarioKey, code: spec.code, simulated: true },
      });
    }

    // Ensure impact analysis is populated (idempotent)
    const impact = await impactAnalysisService.analyzeDisruption(disruption.id);

    // For Scenario C, ensure V1 plan exists so drift + dynamic replan can be demonstrated immediately
    let latestPlan = await prisma.recoveryPlan.findFirst({
      where: { disruptionId: disruption.id },
      orderBy: { version: 'desc' },
    });

    if (spec.preOrchestrateV1 && !latestPlan) {
      const orch = await agentOrchestrator.orchestrateDisruption(disruption.id);
      latestPlan = orch.recoveryPlan;
    }

    const refreshed = await prisma.disruption.findUnique({
      where: { id: disruption.id },
      include: { rootAsset: true },
    });

    return {
      scenario: spec,
      created,
      disruption: refreshed,
      impactSummary: impact.summary,
      latestPlanId: latestPlan?.id ?? null,
      latestPlanCode: latestPlan?.code ?? null,
      latestPlanStatus: latestPlan?.status ?? null,
      isSimulated: true,
    };
  },

  /**
   * Introduces a deterministic operational drift on Scenario C (or any selected disruption)
   * so judges can immediately observe monitoring change detection & dynamic replanning.
   */
  async simulateOperationalDrift(disruptionId: string) {
    const disruption = await prisma.disruption.findUnique({ where: { id: disruptionId } });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const newDuration = disruption.expectedDurationMin + 90;
    const newSeverity = disruption.severity === 'HIGH' ? 'CRITICAL' : disruption.severity;

    const updated = await prisma.disruption.update({
      where: { id: disruptionId },
      data: {
        expectedDurationMin: newDuration,
        severity: newSeverity,
        priority: newSeverity === 'CRITICAL' ? 1 : disruption.priority,
      },
    });

    await auditService.log({
      disruptionId,
      actorType: 'SYSTEM',
      actorId: 'demo-drift-simulator',
      action: 'DEMO_OPERATIONAL_DRIFT_INJECTED',
      entityType: 'Disruption',
      entityId: disruptionId,
      details: {
        previousDurationMin: disruption.expectedDurationMin,
        newDurationMin: newDuration,
        previousSeverity: disruption.severity,
        newSeverity,
        simulated: true,
      },
    });

    return {
      disruption: updated,
      previousDurationMin: disruption.expectedDurationMin,
      newDurationMin: newDuration,
      previousSeverity: disruption.severity,
      newSeverity,
      isSimulated: true,
    };
  },

  /**
   * Explicit, safe demo reset: removes only DEMO-* and [SIMULATED] disruptions
   * created during live demo sessions, preserving core seeded baseline data.
   */
  async resetDemoScenarios(confirm: string) {
    if (confirm !== 'RESET_DEMO_DATA') {
      throw new AppError(
        400,
        'RESET_CONFIRMATION_REQUIRED',
        'Explicit confirmation string RESET_DEMO_DATA is required.'
      );
    }

    const demoDisruptions = await prisma.disruption.findMany({
      where: {
        OR: [{ code: { startsWith: 'DEMO-' } }, { title: { startsWith: '[SIMULATED]' } }],
      },
      select: { id: true, code: true },
    });

    const ids = demoDisruptions.map((d) => d.id);
    if (ids.length > 0) {
      await prisma.$transaction(async (tx) => {
        await tx.operationalChange.deleteMany({ where: { disruptionId: { in: ids } } });
        await tx.notification.deleteMany({ where: { disruptionId: { in: ids } } });
        await tx.auditLog.deleteMany({ where: { disruptionId: { in: ids } } });
        await tx.controllerDecision.deleteMany({ where: { recoveryPlan: { disruptionId: { in: ids } } } });
        await tx.recoveryOption.deleteMany({ where: { recoveryPlan: { disruptionId: { in: ids } } } });
        await tx.recoveryPlan.deleteMany({ where: { disruptionId: { in: ids } } });
        await tx.agentRun.deleteMany({ where: { disruptionId: { in: ids } } });
        await tx.workOrder.deleteMany({ where: { disruptionId: { in: ids } } });
        await tx.disruptionImpact.deleteMany({ where: { disruptionId: { in: ids } } });
        await tx.disruption.deleteMany({ where: { id: { in: ids } } });
      });
    }

    return {
      removedCount: ids.length,
      removedCodes: demoDisruptions.map((d) => d.code),
      isSimulated: true,
    };
  },
};
