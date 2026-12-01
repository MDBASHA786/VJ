import { prisma } from '../db/prisma.js';
import { auditService } from '../services/audit.service.js';
import { impactAnalysisService } from '../services/impactAnalysis.service.js';
import { classifyDisruption, type ScenarioType } from '../rules/disruptionRules.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

export interface ScenarioDefinition {
  scenarioType: ScenarioType;
  name: string;
  category: 'WEATHER' | 'INFRASTRUCTURE';
  defaultLocation: string;
  expectedDurationMin: number;
  defaultSeverity: 'HIGH' | 'CRITICAL';
  description: string;
  defaultAssetCode: string | null;
  simulationStatus: 'SIMULATED';
}

export const SIMULATION_SCENARIOS: ScenarioDefinition[] = [
  {
    scenarioType: 'SEVERE_WEATHER',
    name: 'Severe Weather',
    category: 'WEATHER',
    defaultLocation: 'BOM',
    expectedDurationMin: 150,
    defaultSeverity: 'CRITICAL',
    description: 'Severe thunderstorm cell and crosswinds restricting hub arrivals, departures, and feeder schedules.',
    defaultAssetCode: 'BOM-RWY-27R',
    simulationStatus: 'SIMULATED',
  },
  {
    scenarioType: 'RUNWAY_CLOSURE',
    name: 'Airport Runway Closure',
    category: 'INFRASTRUCTURE',
    defaultLocation: 'DEL',
    expectedDurationMin: 120,
    defaultSeverity: 'CRITICAL',
    description: 'Primary runway closed for emergency surface inspection, forcing holding and diversions.',
    defaultAssetCode: 'DEL-RWY-28L',
    simulationStatus: 'SIMULATED',
  },
  {
    scenarioType: 'RAILWAY_SIGNAL_FAILURE',
    name: 'Railway Signal Failure',
    category: 'INFRASTRUCTURE',
    defaultLocation: 'PUNE',
    expectedDurationMin: 90,
    defaultSeverity: 'HIGH',
    description: 'Automated block signaling fault on Mumbai–Pune corridor causing cascading train delays.',
    defaultAssetCode: 'SIG-MBP-04',
    simulationStatus: 'SIMULATED',
  },
  {
    scenarioType: 'TRACK_POWER_FAILURE',
    name: 'Track or Power Failure',
    category: 'INFRASTRUCTURE',
    defaultLocation: 'CSMT',
    expectedDurationMin: 120,
    defaultSeverity: 'CRITICAL',
    description: 'Overhead traction power outage blocking mainline electric rail services.',
    defaultAssetCode: 'TRK-MBP-01',
    simulationStatus: 'SIMULATED',
  },
  {
    scenarioType: 'AIRCRAFT_BREAKDOWN',
    name: 'Aircraft Breakdown',
    category: 'INFRASTRUCTURE',
    defaultLocation: 'BOM',
    expectedDurationMin: 180,
    defaultSeverity: 'HIGH',
    description: 'Unscheduled technical fault on widebody aircraft prior to departure.',
    defaultAssetCode: 'VT-ANL',
    simulationStatus: 'SIMULATED',
  },
  {
    scenarioType: 'TRAIN_BREAKDOWN',
    name: 'Train Breakdown',
    category: 'INFRASTRUCTURE',
    defaultLocation: 'PUNE',
    expectedDurationMin: 120,
    defaultSeverity: 'HIGH',
    description: 'Traction inverter fault on EMU trainset requiring rake substitution.',
    defaultAssetCode: 'SJ-TS04',
    simulationStatus: 'SIMULATED',
  },
  {
    scenarioType: 'INFRASTRUCTURE_FAILURE',
    name: 'Airport or Station Infrastructure Failure',
    category: 'INFRASTRUCTURE',
    defaultLocation: 'BOM',
    expectedDurationMin: 105,
    defaultSeverity: 'HIGH',
    description: 'Terminal gate bridge & baggage power fault impacting widebody turnarounds.',
    defaultAssetCode: 'BOM-GATE-14',
    simulationStatus: 'SIMULATED',
  },
];

export const disruptionSimulator = {
  listScenarios(): ScenarioDefinition[] {
    return SIMULATION_SCENARIOS;
  },

  async triggerSimulation(input: {
    scenarioType: ScenarioType;
    location?: string;
    expectedDurationMin?: number;
    description?: string;
    assetCode?: string;
  }) {
    const template = SIMULATION_SCENARIOS.find((s) => s.scenarioType === input.scenarioType);
    if (!template) {
      throw new Error(`Unknown simulation scenario: ${input.scenarioType}`);
    }

    const location = (input.location ?? template.defaultLocation).trim();
    const expectedDurationMin = input.expectedDurationMin ?? template.expectedDurationMin;
    const targetAssetCode = input.assetCode ?? template.defaultAssetCode;

    const isSim = getIsSimulatedFilter();
    const isSimulatedFlag = isSim !== undefined ? isSim : true;

    const rawRootAsset = targetAssetCode
      ? await prisma.asset.findUnique({ where: { code: targetAssetCode } })
      : null;
    const rootAsset = rawRootAsset && rawRootAsset.isSimulated === isSimulatedFlag ? rawRootAsset : null;

    // 1. Deterministic Detection & Classification
    const classification = classifyDisruption({
      scenarioType: template.scenarioType,
      expectedDurationMin,
      assetType: rootAsset?.type ?? null,
    });

    const existingCount = await prisma.disruption.count();
    const code = `D-${String(existingCount + 101)}`;

    // 2. Create Disruption in DETECTED state
    const created = await prisma.disruption.create({
      data: {
        code,
        title: `${isSimulatedFlag ? '[SIMULATED] ' : ''}${template.name} – ${location}`,
        description: input.description ?? template.description,
        category: classification.category,
        scenarioType: template.scenarioType,
        severity: classification.severity,
        priority: classification.priority,
        status: 'DETECTED',
        location,
        expectedDurationMin,
        rootAssetId: rootAsset?.id ?? null,
        detectedAt: new Date(),
        isSimulated: isSimulatedFlag,
      },
      include: { rootAsset: true },
    });

    await auditService.log({
      disruptionId: created.id,
      actorType: 'CONTROLLER',
      actorId: 'controller-sim',
      action: 'DISRUPTION_SIMULATED',
      entityType: 'Disruption',
      entityId: created.id,
      details: {
        code: created.code,
        scenarioType: template.scenarioType,
        location,
        expectedDurationMin,
        severity: classification.severity,
        classificationReason: classification.classificationReason,
        isSimulated: isSimulatedFlag,
      },
    });

    // 3. Move to TRIAGING and run deterministic Impact Analysis automatically
    await prisma.disruption.update({
      where: { id: created.id },
      data: { status: 'TRIAGING' },
    });

    const impactResult = await impactAnalysisService.analyzeDisruption(created.id);

    return impactResult;
  },
};
