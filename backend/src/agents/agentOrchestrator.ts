import { randomUUID } from 'node:crypto';
import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { impactAnalysisService } from '../services/impactAnalysis.service.js';
import { auditService } from '../services/audit.service.js';
import { aiProviderService, type AiProviderAdapter } from '../services/aiProvider.service.js';
import {
  validateRecoveryOption,
  type StrategyType,
  type ValidationContext,
} from '../services/recoveryValidation.service.js';
import { simulateRecoveryOption } from '../services/recoverySimulation.service.js';
import { getRelatedLocations } from '../rules/disruptionRules.js';
import { changeDetectionService } from '../services/changeDetection.service.js';

const activeReplanLocks = new Set<string>();

export type AgentName =
  | 'DisruptionDetection'
  | 'ImpactAnalysis'
  | 'InfrastructureTriage'
  | 'RecoveryPlanning'
  | 'PassengerExperience'
  | 'DynamicReplanning';

interface RecordedAgentStep {
  agentName: AgentName;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  nextAgent: string | null;
  confidence: number;
  durationMs: number;
  executionMode: 'AI_ENHANCED' | 'DETERMINISTIC' | 'FALLBACK';
  providerUsed: string;
  fallbackUsed: boolean;
  errorMessage: string | null;
  startedAt: Date;
  completedAt: Date;
  isSimulated?: boolean;
}

async function persistAgentStep(
  workflowRunId: string,
  disruptionId: string,
  step: RecordedAgentStep
) {
  const run = await prisma.agentRun.create({
    data: {
      workflowRunId,
      disruptionId,
      agentName: step.agentName,
      status: 'COMPLETED',
      inputJson: JSON.stringify(step.input),
      outputJson: JSON.stringify(step.output),
      nextAgent: step.nextAgent,
      confidence: step.confidence,
      durationMs: step.durationMs,
      executionMode: step.executionMode,
      providerUsed: step.providerUsed,
      fallbackUsed: step.fallbackUsed,
      errorMessage: step.errorMessage,
      startedAt: step.startedAt,
      completedAt: step.completedAt,
      isSimulated: step.isSimulated ?? true,
    },
  });

  await auditService.log({
    disruptionId,
    actorType: 'AI_AGENT',
    actorId: step.agentName,
    action: 'AGENT_STEP_COMPLETED',
    entityType: 'AgentRun',
    entityId: run.id,
    details: {
      workflowRunId,
      executionMode: step.executionMode,
      providerUsed: step.providerUsed,
      fallbackUsed: step.fallbackUsed,
      confidence: step.confidence,
      nextAgent: step.nextAgent,
    },
  });

  return run;
}

export const agentOrchestrator = {
  /**
   * Executes the full 6-agent advisory pipeline for a disruption:
   * DisruptionDetection -> (ImpactAnalysis || InfrastructureTriage) -> RecoveryPlanning -> PassengerExperience
   * DynamicReplanning is also executed to establish the baseline monitoring check.
   */
  async orchestrateDisruption(
    disruptionId: string,
    options?: { adapterOverride?: AiProviderAdapter }
  ) {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: { rootAsset: true },
    });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const workflowRunId = `WF-${randomUUID().slice(0, 8).toUpperCase()}`;
    const adapterOverride = options?.adapterOverride;

    // -----------------------------------------------------------------------
    // AGENT 1: Disruption Detection Agent
    // -----------------------------------------------------------------------
    const a1Start = new Date();
    const a1Input = {
      disruptionId: disruption.id,
      code: disruption.code,
      category: disruption.category,
      scenarioType: disruption.scenarioType,
      severity: disruption.severity,
      location: disruption.location,
      expectedDurationMin: disruption.expectedDurationMin,
    };

    const a1Ai = await aiProviderService.generateAdvisory({
      agentName: 'Disruption Detection Agent',
      facts: a1Input,
      adapterOverride,
      deterministicFallback: {
        summary: `Validated ${disruption.severity} ${disruption.category} disruption ${disruption.code} at ${disruption.location} (est. ${disruption.expectedDurationMin} min).`,
        explanation: `Deterministic detection confirmed ${disruption.title}. Priority ${disruption.priority} assigned based on ${disruption.scenarioType ?? disruption.category} rules.`,
        keyInsights: [
          `Location hub: ${disruption.location}`,
          `Severity: ${disruption.severity} (Priority ${disruption.priority})`,
          `Expected duration: ${disruption.expectedDurationMin} min`,
        ],
      },
    });
    const a1End = new Date();
    const a1Run = await persistAgentStep(workflowRunId, disruption.id, {
      agentName: 'DisruptionDetection',
      input: a1Input,
      output: {
        validated: true,
        classification: {
          severity: disruption.severity,
          priority: disruption.priority,
          category: disruption.category,
        },
        aiAdvisory: a1Ai.advisory,
        isSimulated: true,
      },
      nextAgent: 'ImpactAnalysis, InfrastructureTriage',
      confidence: 0.94,
      durationMs: Math.max(1, a1End.getTime() - a1Start.getTime()),
      executionMode: a1Ai.executionMode,
      providerUsed: a1Ai.providerUsed,
      fallbackUsed: a1Ai.fallbackUsed,
      errorMessage: a1Ai.errorMessage,
      startedAt: a1Start,
      completedAt: a1End,
      isSimulated: disruption.isSimulated,
    });

    // -----------------------------------------------------------------------
    // AGENT 2 (Network Impact Analysis) & AGENT 3 (Infrastructure Triage)
    // Run in parallel because their inputs are independent after Agent 1.
    // -----------------------------------------------------------------------
    const relatedLocations = getRelatedLocations(disruption.location);

    const [impactStage, triageStage] = await Promise.all([
      (async () => {
        const start = new Date();
        // Ensure deterministic impact analysis is up to date
        const impact =
          disruption.lastAnalyzedAt
            ? await impactAnalysisService.getDisruptionImpact(disruption.id)
            : await impactAnalysisService.analyzeDisruption(disruption.id);

        const input = {
          disruptionCode: disruption.code,
          location: disruption.location,
          fromAgent: 'DisruptionDetection',
        };
        const facts = {
          totalAffectedFlights: impact.summary.totalAffectedFlights,
          totalAffectedTrains: impact.summary.totalAffectedTrains,
          totalAffectedPassengers: impact.summary.totalAffectedPassengers,
          totalConnectingJourneys: impact.summary.totalConnectingJourneys,
          totalAffectedCrew: impact.summary.totalAffectedCrew,
          criticalPassengerCount: impact.summary.criticalPassengerCount,
          crewAtRiskCount: impact.affectedCrew.filter((c) => c.dutyViolationRisk).length,
        };
        const ai = await aiProviderService.generateAdvisory({
          agentName: 'Network Impact Analysis Agent',
          facts,
          adapterOverride,
          deterministicFallback: {
            summary: `Identified ${facts.totalAffectedFlights} flights, ${facts.totalAffectedTrains} trains, ${facts.totalAffectedPassengers} passengers (${facts.totalConnectingJourneys} connections), and ${facts.crewAtRiskCount} crew at duty risk.`,
            explanation: `Network impact graph computed from live booking and crew assignments across ${relatedLocations.join(', ')}.`,
            keyInsights: [
              `${facts.totalAffectedFlights + facts.totalAffectedTrains} total transport services impacted`,
              `${facts.criticalPassengerCount} priority/special-needs passengers identified`,
              `${facts.crewAtRiskCount} crew member(s) approaching statutory duty limits`,
            ],
          },
        });
        const end = new Date();
        const run = await persistAgentStep(workflowRunId, disruption.id, {
          agentName: 'ImpactAnalysis',
          input,
          output: {
            ...facts,
            aiAdvisory: ai.advisory,
            isSimulated: true,
          },
          nextAgent: 'RecoveryPlanning, PassengerExperience',
          confidence: 0.91,
          durationMs: Math.max(1, end.getTime() - start.getTime()),
          executionMode: ai.executionMode,
          providerUsed: ai.providerUsed,
          fallbackUsed: ai.fallbackUsed,
          errorMessage: ai.errorMessage,
          startedAt: start,
          completedAt: end,
          isSimulated: disruption.isSimulated,
        });
        return { impact, run };
      })(),

      (async () => {
        const start = new Date();
        const [assets, workOrders, standbyCrew, altFlights, altTrains] = await Promise.all([
          prisma.asset.findMany({
            where: {
              isSimulated: disruption.isSimulated,
              OR: [
                ...(disruption.rootAssetId ? [{ id: disruption.rootAssetId }] : []),
                { location: { in: relatedLocations } },
              ],
            },
          }),
          prisma.workOrder.findMany({
            where: { disruptionId: disruption.id },
            include: { asset: true },
          }),
          prisma.crewMember.findMany({
            where: {
              isSimulated: disruption.isSimulated,
              baseLocation: { in: relatedLocations },
              status: 'STANDBY',
            },
          }),
          prisma.flight.findMany({
            where: {
              isSimulated: disruption.isSimulated,
              status: { in: ['SCHEDULED', 'BOARDING'] },
              OR: [{ origin: { in: relatedLocations } }, { destination: { in: relatedLocations } }],
            },
          }),
          prisma.train.findMany({
            where: {
              isSimulated: disruption.isSimulated,
              status: { in: ['SCHEDULED', 'RUNNING'] },
              OR: [{ originStation: { in: relatedLocations } }, { destStation: { in: relatedLocations } }],
            },
          }),
        ]);

        const faultedAssets = assets.filter((a) => a.status === 'FAULTED');
        const degradedAssets = assets.filter((a) => a.status === 'DEGRADED');
        const spareAircraft = assets.filter((a) => a.type === 'AIRCRAFT' && a.status === 'OPERATIONAL');
        const spareTrainsets = assets.filter((a) => a.type === 'TRAINSET' && a.status === 'OPERATIONAL');
        const faultedInfra = assets.filter(
          (a) => (a.type === 'RUNWAY' || a.type === 'TRACK' || a.type === 'SIGNAL' || a.type === 'POWER') && a.status === 'FAULTED'
        );

        const estimatedRepairMin =
          faultedAssets.length > 0 ? disruption.expectedDurationMin : Math.round(disruption.expectedDurationMin * 0.6);

        const input = {
          location: disruption.location,
          rootAssetCode: disruption.rootAsset?.code ?? null,
          fromAgent: 'DisruptionDetection',
        };
        const facts = {
          totalAssetsChecked: assets.length,
          faultedAssetsCount: faultedAssets.length,
          degradedAssetsCount: degradedAssets.length,
          spareOperationalAircraftCount: spareAircraft.length,
          spareOperationalTrainsetsCount: spareTrainsets.length,
          faultedInfraCount: faultedInfra.length,
          openOrDraftWorkOrders: workOrders.length,
          estimatedRepairDurationMin: estimatedRepairMin,
          repairEstimateBasis: 'ESTIMATED_FROM_SCENARIO_DURATION',
          standbyCrewCount: standbyCrew.length,
          alternativeServicesCount: altFlights.length + altTrains.length,
        };

        const ai = await aiProviderService.generateAdvisory({
          agentName: 'Infrastructure Triage Agent',
          facts,
          adapterOverride,
          deterministicFallback: {
            summary: `Evaluated ${assets.length} hub assets: ${faultedAssets.length} FAULTED, ${degradedAssets.length} DEGRADED. Spare operational: ${spareAircraft.length} aircraft, ${spareTrainsets.length} trainsets.`,
            explanation: `Estimated repair/clearance duration is ~${estimatedRepairMin} min (labelled estimate based on scenario parameters). ${workOrders.length} draft/open work order(s) logged; no maintenance auto-executed.`,
            keyInsights: [
              `Faulted infrastructure assets: ${faultedInfra.length}`,
              `Spare operational fleet: ${spareAircraft.length} aircraft, ${spareTrainsets.length} trainsets`,
              `Standby crew available at hub: ${standbyCrew.length}`,
            ],
          },
        });
        const end = new Date();
        const run = await persistAgentStep(workflowRunId, disruption.id, {
          agentName: 'InfrastructureTriage',
          input,
          output: {
            ...facts,
            suggestedMaintenanceActions: workOrders.map((w) => `${w.code}: ${w.title} (${w.status})`),
            alternativeAssetCodes: [...spareAircraft, ...spareTrainsets].map((a) => a.code),
            aiAdvisory: ai.advisory,
            isSimulated: true,
          },
          nextAgent: 'RecoveryPlanning',
          confidence: 0.89,
          durationMs: Math.max(1, end.getTime() - start.getTime()),
          executionMode: ai.executionMode,
          providerUsed: ai.providerUsed,
          fallbackUsed: ai.fallbackUsed,
          errorMessage: ai.errorMessage,
          startedAt: start,
          completedAt: end,
          isSimulated: disruption.isSimulated,
        });

        return {
          run,
          assets,
          spareAircraft,
          spareTrainsets,
          faultedInfra,
          standbyCrew,
          altFlights,
          altTrains,
        };
      })(),
    ]);

    const { impact } = impactStage;
    const { spareAircraft, spareTrainsets, faultedInfra, standbyCrew, altFlights, altTrains } = triageStage;

    // -----------------------------------------------------------------------
    // AGENT 4: Recovery Planning Agent
    // Generates strategies -> Business Rule Validation -> Recovery Simulation
    // -----------------------------------------------------------------------
    const a4Start = new Date();
    const crewAtRiskCount = impact.affectedCrew.filter((c) => c.dutyViolationRisk).length;
    const specialNeedsCount = impact.affectedPassengers.filter((p) => Boolean(p.specialNeeds)).length;
    const estimatedAltSeatCapacity = altFlights.length * 45 + altTrains.length * 90;

    const candidateStrategies: Array<{
      code: string;
      label: string;
      strategyType: StrategyType;
      summary: string;
      advantages: string[];
      disadvantages: string[];
      actions: string[];
    }> = [
      {
        code: 'OPT-A',
        label: 'Option A – Spare Asset Swap & Schedule Hold',
        strategyType: 'ASSET_SWAP',
        summary: `Deploy operational spare assets (${spareAircraft[0]?.code ?? spareTrainsets[0]?.code ?? 'none available'}) to preserve primary departures and absorb connecting passengers.`,
        advantages: [
          'Highest passenger & connection preservation rate',
          'Minimizes full service cancellations',
          'Maintains original hub departure slots where infrastructure permits',
        ],
        disadvantages: [
          'Requires operational spare fleet and clear runway/track infrastructure',
          'Higher direct asset positioning cost',
        ],
        actions: [
          'Allocate operational spare asset from hub pool',
          'Assign standby crew where duty-limit risk exists',
          'Hold connecting departures within approved recovery window',
        ],
      },
      {
        code: 'OPT-B',
        label: 'Option B – Corridor Reroute & Partial Service Recovery',
        strategyType: 'REROUTE',
        summary: `Reroute affected services onto ${altFlights.length + altTrains.length} alternate operational corridor services and prioritize high-connection legs.`,
        advantages: [
          'Bypasses localized runway/track/signal bottlenecks',
          'Balances load across alternate scheduled flights and trains',
        ],
        disadvantages: [
          'Moderate average delay from corridor diversion',
          'Depends on alternate service seat capacity',
        ],
        actions: [
          'Shift impacted departures to alternate operational corridors',
          'Re-sequence crew rosters within statutory duty limits',
          'Prioritize connecting & VIP/PRM passengers on alternate legs',
        ],
      },
      {
        code: 'OPT-C',
        label: 'Option C – Passenger Rebooking & Intermodal Ground Bridge',
        strategyType: 'REBOOK_AND_BRIDGE',
        summary: `Rebook affected passengers onto next available scheduled services and deploy intermodal rail/coach bridge for short-haul legs.`,
        advantages: [
          'Works even when primary runway/track infrastructure is faulted',
          'Lower direct fleet positioning cost',
        ],
        disadvantages: [
          'Higher average passenger delay and lower connection success rate',
          'Requires special assistance coordination for PRM/VIP passengers',
        ],
        actions: [
          'Batch-rebook passengers onto alternate scheduled flights/trains',
          'Stage intermodal ground coach bridge for unaccommodated short-haul pax',
          'Queue delay/rebooking advisory notifications for controller approval',
        ],
      },
    ];

    const evaluatedOptions = await Promise.all(
      candidateStrategies.map(async (strat) => {
        const valCtx: ValidationContext = {
          strategyType: strat.strategyType,
          disruptionCategory: disruption.category,
          scenarioType: disruption.scenarioType,
          expectedDurationMin: disruption.expectedDurationMin,
          affectedFlightsCount: impact.summary.totalAffectedFlights,
          affectedTrainsCount: impact.summary.totalAffectedTrains,
          affectedPassengersCount: impact.summary.totalAffectedPassengers,
          connectingJourneysCount: impact.summary.totalConnectingJourneys,
          specialNeedsPassengersCount: specialNeedsCount,
          crewAtRiskCount,
          standbyCrewAvailableCount: standbyCrew.length,
          operationalSpareAircraftCount: spareAircraft.length,
          operationalSpareTrainsetCount: spareTrainsets.length,
          faultedRunwayOrTrackCount: faultedInfra.length,
          alternativeScheduledServicesCount: altFlights.length + altTrains.length,
          estimatedAlternativeSeatCapacity: estimatedAltSeatCapacity,
        };

        const validation = validateRecoveryOption(valCtx);
        const simulation = simulateRecoveryOption({
          strategyType: strat.strategyType,
          validationStatus: validation.validationStatus,
          expectedDurationMin: disruption.expectedDurationMin,
          affectedFlightsCount: impact.summary.totalAffectedFlights,
          affectedTrainsCount: impact.summary.totalAffectedTrains,
          affectedPassengersCount: impact.summary.totalAffectedPassengers,
          connectingJourneysCount: impact.summary.totalConnectingJourneys,
          crewAtRiskCount,
          standbyCrewAvailableCount: standbyCrew.length,
          operationalSpareAircraftCount: spareAircraft.length,
          operationalSpareTrainsetCount: spareTrainsets.length,
          estimatedAlternativeSeatCapacity: estimatedAltSeatCapacity,
        });

        const optionAi = await aiProviderService.generateAdvisory({
          agentName: 'Recovery Planning Agent',
          facts: {
            strategy: strat.label,
            validationStatus: validation.validationStatus,
            constraints: validation.constraints,
            expectedDelayMinutes: simulation.expectedDelayMinutes,
            passengersRecoveredCount: simulation.passengersRecoveredCount,
            passengersAffectedCount: impact.summary.totalAffectedPassengers,
            estimatedCost: simulation.estimatedCost,
            connectionSuccessRate: simulation.connectionSuccessRate,
          },
          adapterOverride,
          deterministicFallback: {
            summary: `${strat.label} is ${validation.validationStatus} with ${simulation.passengersRecoveredCount}/${impact.summary.totalAffectedPassengers} passengers recovered and ${simulation.expectedDelayMinutes} min avg delay.`,
            explanation:
              validation.validationStatus === 'BLOCKED'
                ? `Option is BLOCKED by operational rules: ${validation.constraints.join(' ')}`
                : `Deterministic simulation projects ${simulation.connectionSuccessRate}% connection success at an estimated cost of INR ${simulation.estimatedCost.toLocaleString('en-IN')}.`,
            keyInsights: [
              `Validation: ${validation.validationStatus}`,
              `Confidence: ${Math.round(simulation.confidenceScore * 100)}%`,
            ],
          },
        });

        return {
          ...strat,
          validation,
          simulation,
          aiExplanation: optionAi.advisory.explanation,
          aiMode: optionAi.executionMode,
          providerUsed: optionAi.providerUsed,
          fallbackUsed: optionAi.fallbackUsed,
          errorMessage: optionAi.errorMessage,
        };
      })
    );

    // Rank executable options (VALID before WARNING; never BLOCKED)
    const executableOptions = evaluatedOptions
      .filter((o) => o.validation.validationStatus !== 'BLOCKED')
      .sort((a, b) => {
        if (a.validation.validationStatus !== b.validation.validationStatus) {
          return a.validation.validationStatus === 'VALID' ? -1 : 1;
        }
        return b.simulation.confidenceScore - a.simulation.confidenceScore;
      });

    const recommendedCode = executableOptions[0]?.code ?? null;
    const recommendationSummary = recommendedCode
      ? `Recommended ${executableOptions[0].label} (${executableOptions[0].validation.validationStatus}, ${Math.round(executableOptions[0].simulation.confidenceScore * 100)}% confidence) — recovers ${executableOptions[0].simulation.passengersRecoveredCount}/${impact.summary.totalAffectedPassengers} passengers with ${executableOptions[0].simulation.expectedDelayMinutes} min avg delay.`
      : 'No valid recovery strategy is currently available under active infrastructure and asset constraints.';

    const existingPlanCount = await prisma.recoveryPlan.count({ where: { disruptionId: disruption.id } });
    const planCode = `RP-${disruption.code.replace('D-', '')}-V${existingPlanCount + 1}`;

    const snapshot = await changeDetectionService.captureOperationalSnapshot(disruption.id);

    const a4End = new Date();
    const a4Run = await persistAgentStep(workflowRunId, disruption.id, {
      agentName: 'RecoveryPlanning',
      input: {
        affectedServices: impact.summary.totalAffectedFlights + impact.summary.totalAffectedTrains,
        affectedPassengers: impact.summary.totalAffectedPassengers,
        spareAssets: spareAircraft.length + spareTrainsets.length,
        faultedInfra: faultedInfra.length,
      },
      output: {
        planCode,
        optionsCount: evaluatedOptions.length,
        recommendedOption: recommendedCode,
        recommendationSummary,
        optionsSummary: evaluatedOptions.map((o) => ({
          code: o.code,
          validationStatus: o.validation.validationStatus,
          confidence: o.simulation.confidenceScore,
          passengersRecovered: o.simulation.passengersRecoveredCount,
        })),
        isSimulated: true,
      },
      nextAgent: 'PassengerExperience',
      confidence: executableOptions[0]?.simulation.confidenceScore ?? 0.35,
      durationMs: Math.max(1, a4End.getTime() - a4Start.getTime()),
      executionMode: evaluatedOptions[0]?.aiMode ?? 'DETERMINISTIC',
      providerUsed: evaluatedOptions[0]?.providerUsed ?? 'fallback',
      fallbackUsed: evaluatedOptions.some((o) => o.fallbackUsed),
      errorMessage: evaluatedOptions.find((o) => o.errorMessage)?.errorMessage ?? null,
      startedAt: a4Start,
      completedAt: a4End,
      isSimulated: disruption.isSimulated,
    });

    // Persist RecoveryPlan & RecoveryOptions (status = PENDING_APPROVAL if executable, DRAFT if all blocked)
    const createdPlan = await prisma.recoveryPlan.create({
      data: {
        code: planCode,
        disruptionId: disruption.id,
        version: existingPlanCount + 1,
        status: recommendedCode ? 'PENDING_APPROVAL' : 'DRAFT',
        generatedByAgentRunId: a4Run.id,
        recommendationSummary,
        aiExplanation: executableOptions[0]?.aiExplanation ?? recommendationSummary,
        lastEvaluatedAt: new Date(),
        snapshotJson: JSON.stringify(snapshot),
        isSimulated: disruption.isSimulated,
        options: {
          create: evaluatedOptions.map((o) => ({
            code: o.code,
            label: o.label,
            strategyType: o.strategyType,
            summary: o.summary,
            estimatedCost: o.simulation.estimatedCost,
            expectedDelayMinutes: o.simulation.expectedDelayMinutes,
            estimatedRecoveryTimeMin: o.simulation.estimatedRecoveryTimeMin,
            passengersAffectedCount: impact.summary.totalAffectedPassengers,
            passengersRecoveredCount: o.simulation.passengersRecoveredCount,
            passengersRemainingCount: o.simulation.passengersRemainingCount,
            servicesRecoveredCount: o.simulation.servicesRecoveredCount,
            connectionSuccessRate: o.simulation.connectionSuccessRate,
            crewImpactSummary: o.simulation.crewImpactSummary,
            assetAvailabilitySummary: `Spare aircraft: ${spareAircraft.length}, Spare trainsets: ${spareTrainsets.length}, Faulted infra: ${faultedInfra.length}`,
            assetRequirementsJson: JSON.stringify(o.simulation.assetRequirements),
            validationStatus: o.validation.validationStatus,
            constraintsJson: JSON.stringify(o.validation.constraints),
            validationDetailsJson: JSON.stringify(o.validation.checks),
            simulationDetailsJson: JSON.stringify(o.simulation.simulationDetails),
            confidenceScore: o.simulation.confidenceScore,
            advantagesJson: JSON.stringify(o.advantages),
            disadvantagesJson: JSON.stringify(o.disadvantages),
            actionsJson: JSON.stringify(o.actions),
            recommendationReason:
              o.code === recommendedCode
                ? 'Highest validated recovery rate and confidence under current operational constraints.'
                : o.validation.validationStatus === 'BLOCKED'
                ? 'Blocked by deterministic business rules; not executable.'
                : 'Viable alternative pending controller trade-off review.',
            aiExplanation: o.aiExplanation,
            isRecommended: o.code === recommendedCode,
            isSimulated: disruption.isSimulated,
          })),
        },
      },
      include: { options: true },
    });

    // Advance disruption to PENDING_APPROVAL if still in PLANNING and an executable plan exists
    if (recommendedCode && (disruption.status === 'DETECTED' || disruption.status === 'TRIAGING' || disruption.status === 'PLANNING')) {
      await prisma.disruption.update({
        where: { id: disruption.id },
        data: { status: 'PENDING_APPROVAL' },
      });
    }

    // -----------------------------------------------------------------------
    // AGENT 5: Passenger Experience Agent
    // -----------------------------------------------------------------------
    const a5Start = new Date();
    const vipOrGold = impact.affectedPassengers.filter((p) => p.tier === 'VIP' || p.tier === 'GOLD');
    const prmPax = impact.affectedPassengers.filter((p) => Boolean(p.specialNeeds));
    const missedConnPax = impact.affectedPassengers.filter((p) => p.hasConnection);

    const a5Facts = {
      totalAffectedPassengers: impact.summary.totalAffectedPassengers,
      priorityVipGoldCount: vipOrGold.length,
      specialAssistanceCount: prmPax.length,
      connectingPassengersCount: missedConnPax.length,
      recommendedOption: recommendedCode ?? 'NONE',
      notificationsAutoSent: false,
    };

    const a5Ai = await aiProviderService.generateAdvisory({
      agentName: 'Passenger Experience Agent',
      facts: a5Facts,
      adapterOverride,
      deterministicFallback: {
        summary: `Prioritized ${vipOrGold.length} VIP/Gold, ${prmPax.length} special-assistance, and ${missedConnPax.length} connecting passengers. Drafted notification templates (awaiting controller approval; none auto-sent).`,
        explanation: `Passenger impact assessed across all ${evaluatedOptions.length} recovery options. Rebooking and care vouchers are staged as advisory recommendations only.`,
        keyInsights: [
          `Priority handling: ${vipOrGold.length} VIP/Gold + ${prmPax.length} PRM/Medical`,
          `Suggested templates: DELAY_ALERT, REBOOK_CONFIRM (queued only after approval)`,
        ],
      },
    });
    const a5End = new Date();
    const a5Run = await persistAgentStep(workflowRunId, disruption.id, {
      agentName: 'PassengerExperience',
      input: {
        planCode: createdPlan.code,
        affectedPassengers: impact.summary.totalAffectedPassengers,
        fromAgent: 'RecoveryPlanning',
      },
      output: {
        ...a5Facts,
        suggestedNotificationTemplates: ['DELAY_ALERT', 'REBOOK_CONFIRM', 'VOUCHER'],
        optionPassengerImpact: evaluatedOptions.map((o) => ({
          code: o.code,
          recovered: o.simulation.passengersRecoveredCount,
          remaining: o.simulation.passengersRemainingCount,
          connectionSuccessRate: o.simulation.connectionSuccessRate,
        })),
        aiAdvisory: a5Ai.advisory,
        isSimulated: true,
      },
      nextAgent: 'ControllerApprovalWorkspace',
      confidence: 0.9,
      durationMs: Math.max(1, a5End.getTime() - a5Start.getTime()),
      executionMode: a5Ai.executionMode,
      providerUsed: a5Ai.providerUsed,
      fallbackUsed: a5Ai.fallbackUsed,
      errorMessage: a5Ai.errorMessage,
      startedAt: a5Start,
      completedAt: a5End,
      isSimulated: disruption.isSimulated,
    });

    // -----------------------------------------------------------------------
    // AGENT 6: Dynamic Replanning Agent (Baseline Monitoring Check)
    // -----------------------------------------------------------------------
    const a6Run = await this.checkDynamicReplan(disruption.id, {
      workflowRunId,
      adapterOverride,
    });

    return {
      workflowRunId,
      disruptionId: disruption.id,
      recoveryPlan: createdPlan,
      agentRuns: [a1Run, impactStage.run, triageStage.run, a4Run, a5Run, a6Run.agentRun],
      replanCheck: a6Run,
      isSimulated: true,
    };
  },

  /**
   * Agent 6 – Dynamic Replanning Agent
   * Monitors disruption, impact, and asset changes against the latest RecoveryPlan snapshot.
   * Never automatically replaces an approved recovery plan.
   */
  async checkDynamicReplan(
    disruptionId: string,
    options?: { workflowRunId?: string; adapterOverride?: AiProviderAdapter }
  ) {
    const start = new Date();
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        impacts: true,
        recoveryPlans: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const latestPlan = disruption.recoveryPlans[0] ?? null;
    const detection = await changeDetectionService.detectChangesForDisruption(disruption.id);
    const reasons = detection.reasons;
    const replanNeeded = detection.requiresReplan;
    const replanReason = replanNeeded
      ? reasons.join(' ')
      : 'Operational state matches recovery plan baseline; no replan required.';

    if (latestPlan) {
      await prisma.recoveryPlan.update({
        where: { id: latestPlan.id },
        data: {
          replanNeeded,
          replanReason,
          lastEvaluatedAt: new Date(),
        },
      });
    }

    const ai = await aiProviderService.generateAdvisory({
      agentName: 'Dynamic Replanning Agent',
      facts: {
        disruptionCode: disruption.code,
        planCode: latestPlan?.code ?? null,
        planStatus: latestPlan?.status ?? null,
        replanNeeded,
        reasons,
      },
      adapterOverride: options?.adapterOverride,
      deterministicFallback: {
        summary: replanNeeded
          ? `Replan recommended for ${disruption.code}: ${replanReason}`
          : `Monitoring ${disruption.code}: current recovery plan ${latestPlan?.code ?? ''} remains valid.`,
        explanation:
          latestPlan?.status === 'APPROVED' && replanNeeded
            ? 'Operational drift detected. Approved plan is preserved; controller review required before generating a new version.'
            : replanReason,
        keyInsights: replanNeeded ? reasons : ['No operational drift detected'],
      },
    });

    const end = new Date();
    const workflowRunId = options?.workflowRunId ?? `MON-${randomUUID().slice(0, 8).toUpperCase()}`;
    const agentRun = await persistAgentStep(workflowRunId, disruption.id, {
      agentName: 'DynamicReplanning',
      input: {
        disruptionCode: disruption.code,
        planCode: latestPlan?.code ?? null,
        planStatus: latestPlan?.status ?? null,
      },
      output: {
        replanNeeded,
        replanReason,
        approvedPlanPreserved: latestPlan?.status === 'APPROVED',
        aiAdvisory: ai.advisory,
        isSimulated: true,
      },
      nextAgent: replanNeeded ? 'ImpactAnalysis (if controller requests replan)' : null,
      confidence: 0.93,
      durationMs: Math.max(1, end.getTime() - start.getTime()),
      executionMode: ai.executionMode,
      providerUsed: ai.providerUsed,
      fallbackUsed: ai.fallbackUsed,
      errorMessage: ai.errorMessage,
      startedAt: start,
      completedAt: end,
      isSimulated: disruption.isSimulated,
    });

    return {
      disruptionId: disruption.id,
      recoveryPlanId: latestPlan?.id ?? null,
      replanNeeded,
      replanReason,
      agentRun,
      isSimulated: true,
    };
  },

  /**
   * Executes Dynamic Replanning when operational changes invalidate or degrade the current plan.
   * - Uses a per-disruption concurrency lock to prevent duplicate concurrent replans.
   * - Marks invalidated PENDING_APPROVAL / APPROVED / DRAFT plans as EXPIRED inside a transaction.
   * - Preserves EXECUTED plans untouched.
   * - Never automatically approves or executes the new recovery plan.
   */
  async triggerDynamicReplan(
    disruptionId: string,
    options?: { adapterOverride?: AiProviderAdapter; force?: boolean }
  ) {
    if (activeReplanLocks.has(disruptionId)) {
      throw new AppError(
        409,
        'REPLAN_IN_PROGRESS',
        `Dynamic replanning is already in progress for disruption ${disruptionId}.`
      );
    }

    activeReplanLocks.add(disruptionId);
    try {
      const detection = await changeDetectionService.detectChangesForDisruption(disruptionId);
      const latestPlan = await prisma.recoveryPlan.findFirst({
        where: { disruptionId },
        orderBy: { createdAt: 'desc' },
      });

      if (!detection.requiresReplan && !options?.force) {
        if (latestPlan) {
          await prisma.recoveryPlan.update({
            where: { id: latestPlan.id },
            data: { lastEvaluatedAt: new Date(), replanNeeded: false },
          });
        }
        return {
          replanTriggered: false,
          disruptionId,
          expiredPlanId: null,
          newPlan: null,
          reason: 'No feasibility-impacting operational changes detected.',
          changes: detection.allChanges,
          isSimulated: true,
        };
      }

      const reasonSummary =
        detection.reasons.length > 0
          ? detection.reasons.join(' ')
          : 'Controller requested manual dynamic replanning.';

      let expiredPlanId: string | null = null;
      if (latestPlan && ['PENDING_APPROVAL', 'APPROVED', 'DRAFT'].includes(latestPlan.status)) {
        await prisma.$transaction(
          async (tx) => {
            await tx.recoveryPlan.update({
              where: { id: latestPlan.id },
              data: {
                status: 'EXPIRED',
                replanNeeded: true,
                replanReason: reasonSummary,
                lastEvaluatedAt: new Date(),
              },
            });
          },
          { timeout: 15000 }
        );
        // Log outside the transaction to avoid extending its lifetime
        await auditService.log({
          disruptionId,
          actorType: 'SYSTEM',
          actorId: 'dynamic-replanning-agent',
          action: 'RECOVERY_PLAN_EXPIRED',
          entityType: 'RecoveryPlan',
          entityId: latestPlan.id,
          details: { planCode: latestPlan.code, reason: reasonSummary },
        });
        expiredPlanId = latestPlan.id;
      }

      const orchestrated = await this.orchestrateDisruption(disruptionId, {
        adapterOverride: options?.adapterOverride,
      });

      await auditService.log({
        disruptionId,
        actorType: 'AI_AGENT',
        actorId: 'DynamicReplanning',
        action: 'DYNAMIC_REPLAN_TRIGGERED',
        entityType: 'RecoveryPlan',
        entityId: orchestrated.recoveryPlan.id,
        details: {
          expiredPlanId,
          newPlanCode: orchestrated.recoveryPlan.code,
          newPlanStatus: orchestrated.recoveryPlan.status,
          reasons: detection.reasons,
        },
      });

      return {
        replanTriggered: true,
        disruptionId,
        expiredPlanId,
        newPlan: orchestrated.recoveryPlan,
        reason: reasonSummary,
        changes: detection.allChanges,
        agentRuns: orchestrated.agentRuns,
        isSimulated: true,
      };
    } finally {
      activeReplanLocks.delete(disruptionId);
    }
  },
};
