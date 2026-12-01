import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { getRelatedLocations } from '../rules/disruptionRules.js';
import { validateRecoveryOption, type StrategyType } from './recoveryValidation.service.js';
import { simulateRecoveryOption } from './recoverySimulation.service.js';
import { auditService } from './audit.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

async function loadPlanWithContext(planId: string) {
  const plan = await prisma.recoveryPlan.findUnique({
    where: { id: planId },
    include: {
      disruption: {
        include: {
          rootAsset: true,
          impacts: {
            include: {
              flight: { include: { bookings: true, crewMembers: true } },
              train: { include: { bookings: true, crewMembers: true } },
            },
          },
        },
      },
      options: { orderBy: [{ isRecommended: 'desc' }, { confidenceScore: 'desc' }] },
      decisions: { orderBy: { decidedAt: 'desc' } },
    },
  });

  if (!plan) {
    throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${planId} not found`);
  }
  return plan;
}

async function computeLiveValidationContext(
  disruption: Awaited<ReturnType<typeof loadPlanWithContext>>['disruption'],
  overrides?: {
    extraSpareAssetCount?: number;
    extraAltServiceCount?: number;
  }
) {
  const relatedLocations = getRelatedLocations(disruption.location);
  const [assets, standbyCrew, altFlights, altTrains] = await Promise.all([
    prisma.asset.findMany({ where: { isSimulated: disruption.isSimulated, location: { in: relatedLocations } } }),
    prisma.crewMember.findMany({ where: { isSimulated: disruption.isSimulated, baseLocation: { in: relatedLocations }, status: 'STANDBY' } }),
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

  const affectedFlightsCount = disruption.impacts.filter((i) => Boolean(i.flightId)).length;
  const affectedTrainsCount = disruption.impacts.filter((i) => Boolean(i.trainId)).length;
  const passengerIds = new Set<string>();
  let connectingCount = 0;
  let crewAtRiskCount = 0;

  for (const imp of disruption.impacts) {
    for (const b of imp.flight?.bookings ?? []) {
      passengerIds.add(b.passengerId);
      if (b.connectionBookingId) connectingCount++;
    }
    for (const b of imp.train?.bookings ?? []) {
      passengerIds.add(b.passengerId);
      if (b.connectionBookingId) connectingCount++;
    }
    crewAtRiskCount += imp.crewAtRisk;
  }

  const spareAircraft = assets.filter((a) => a.type === 'AIRCRAFT' && a.status === 'OPERATIONAL').length;
  const spareTrainsets = assets.filter((a) => a.type === 'TRAINSET' && a.status === 'OPERATIONAL').length;
  const altSvcCount = altFlights.length + altTrains.length + (overrides?.extraAltServiceCount ?? 0);

  return {
    affectedFlightsCount,
    affectedTrainsCount,
    affectedPassengersCount: passengerIds.size,
    connectingJourneysCount: connectingCount,
    specialNeedsPassengersCount: 0,
    crewAtRiskCount,
    standbyCrewAvailableCount: standbyCrew.length,
    operationalSpareAircraftCount: spareAircraft + (overrides?.extraSpareAssetCount ?? 0),
    operationalSpareTrainsetCount: spareTrainsets + (overrides?.extraSpareAssetCount ?? 0),
    faultedRunwayOrTrackCount: assets.filter(
      (a) => (a.type === 'RUNWAY' || a.type === 'TRACK' || a.type === 'SIGNAL' || a.type === 'POWER') && a.status === 'FAULTED'
    ).length,
    alternativeScheduledServicesCount: altSvcCount,
    estimatedAlternativeSeatCapacity: altFlights.length * 45 + altTrains.length * 90 + (overrides?.extraAltServiceCount ?? 0) * 60,
  };
}

function formatOption(o: Awaited<ReturnType<typeof loadPlanWithContext>>['options'][number]) {
  return {
    id: o.id,
    code: o.code,
    label: o.label,
    strategyType: o.strategyType,
    summary: o.summary,
    estimatedCost: o.estimatedCost,
    expectedDelayMinutes: o.expectedDelayMinutes,
    estimatedRecoveryTimeMin: o.estimatedRecoveryTimeMin,
    passengersAffectedCount: o.passengersAffectedCount,
    passengersRecoveredCount: o.passengersRecoveredCount,
    passengersRemainingCount: o.passengersRemainingCount,
    servicesRecoveredCount: o.servicesRecoveredCount,
    connectionSuccessRate: o.connectionSuccessRate,
    crewImpactSummary: o.crewImpactSummary,
    assetAvailabilitySummary: o.assetAvailabilitySummary,
    assetRequirements: JSON.parse(o.assetRequirementsJson) as string[],
    validationStatus: o.validationStatus,
    constraints: (JSON.parse(o.constraintsJson) as unknown[]).map((c) =>
      typeof c === 'string'
        ? c
        : typeof c === 'object' && c !== null && 'rule' in c
          ? `${(c as { rule: string; passed?: boolean }).rule}${(c as { passed?: boolean }).passed === false ? ' (FAILED)' : ''}`
          : JSON.stringify(c)
    ),
    validationChecks: JSON.parse(o.validationDetailsJson),
    confidenceScore: o.confidenceScore,
    advantages: JSON.parse(o.advantagesJson) as string[],
    disadvantages: JSON.parse(o.disadvantagesJson) as string[],
    actions: JSON.parse(o.actionsJson) as string[],
    recommendationReason: o.recommendationReason,
    aiExplanation: o.aiExplanation,
    isRecommended: o.isRecommended,
    isRejected: o.isRejected,
    rejectionReason: o.rejectionReason,
    isModified: o.isModified,
    originalMetrics: o.originalMetricsJson ? JSON.parse(o.originalMetricsJson) : null,
    modifiedParams: o.modifiedParamsJson ? JSON.parse(o.modifiedParamsJson) : null,
    isExecutable: o.validationStatus !== 'BLOCKED' && !o.isRejected,
  };
}

export const controllerApprovalService = {
  async listWorkspacePlans(filters: { status?: string; severity?: string; priority?: number }) {
    const where: Record<string, unknown> = {};
    const isSim = getIsSimulatedFilter();
    if (isSim !== undefined) where.isSimulated = isSim;
    if (filters.status) where.status = filters.status;
    if (filters.severity || filters.priority) {
      where.disruption = {
        ...(filters.severity ? { severity: filters.severity } : {}),
        ...(filters.priority ? { priority: filters.priority } : {}),
      };
    }

    const plans = await prisma.recoveryPlan.findMany({
      where,
      include: {
        disruption: true,
        options: { orderBy: [{ isRecommended: 'desc' }, { confidenceScore: 'desc' }] },
        decisions: { orderBy: { decidedAt: 'desc' }, take: 5 },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    return plans.map((p) => ({
      id: p.id,
      code: p.code,
      version: p.version,
      status: p.status,
      selectedOptionId: p.selectedOptionId,
      recommendationSummary: p.recommendationSummary,
      aiExplanation: p.aiExplanation,
      replanNeeded: p.replanNeeded,
      replanReason: p.replanReason,
      approvedAt: p.approvedAt,
      approvedBy: p.approvedBy,
      rejectedAt: p.rejectedAt,
      rejectedBy: p.rejectedBy,
      rejectionReason: p.rejectionReason,
      executionStartedAt: p.executionStartedAt,
      executedAt: p.executedAt,
      executionResult: p.executionResultJson ? JSON.parse(p.executionResultJson) : null,
      executionError: p.executionError,
      createdAt: p.createdAt,
      disruption: {
        id: p.disruption.id,
        code: p.disruption.code,
        title: p.disruption.title,
        severity: p.disruption.severity,
        priority: p.disruption.priority,
        category: p.disruption.category,
        status: p.disruption.status,
        location: p.disruption.location,
        expectedDurationMin: p.disruption.expectedDurationMin,
        impactSummary: p.disruption.impactSummaryJson ? JSON.parse(p.disruption.impactSummaryJson) : null,
      },
      options: p.options.map(formatOption),
      decisions: p.decisions,
      isSimulated: true,
    }));
  },

  async getPlanApprovalDetails(planId: string) {
    const plan = await loadPlanWithContext(planId);
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        OR: [
          { entityType: 'RecoveryPlan', entityId: plan.id },
          { disruptionId: plan.disruptionId, action: { startsWith: 'RECOVERY_' } },
          { disruptionId: plan.disruptionId, action: { startsWith: 'EXECUTION_' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    return {
      plan: {
        id: plan.id,
        code: plan.code,
        disruptionId: plan.disruptionId,
        version: plan.version,
        status: plan.status,
        selectedOptionId: plan.selectedOptionId,
        recommendationSummary: plan.recommendationSummary,
        aiExplanation: plan.aiExplanation,
        replanNeeded: plan.replanNeeded,
        replanReason: plan.replanReason,
        approvedAt: plan.approvedAt,
        approvedBy: plan.approvedBy,
        rejectedAt: plan.rejectedAt,
        rejectedBy: plan.rejectedBy,
        rejectionReason: plan.rejectionReason,
        executionStartedAt: plan.executionStartedAt,
        executedAt: plan.executedAt,
        executionResult: plan.executionResultJson ? JSON.parse(plan.executionResultJson) : null,
        executionError: plan.executionError,
        createdAt: plan.createdAt,
      },
      disruption: {
        id: plan.disruption.id,
        code: plan.disruption.code,
        title: plan.disruption.title,
        description: plan.disruption.description,
        severity: plan.disruption.severity,
        priority: plan.disruption.priority,
        category: plan.disruption.category,
        status: plan.disruption.status,
        location: plan.disruption.location,
        expectedDurationMin: plan.disruption.expectedDurationMin,
        impactSummary: plan.disruption.impactSummaryJson ? JSON.parse(plan.disruption.impactSummaryJson) : null,
      },
      options: plan.options.map(formatOption),
      decisions: plan.decisions,
      auditLogs,
      isSimulated: true,
    };
  },

  async approveOption(
    planId: string,
    payload: {
      optionId: string;
      controllerId: string;
      controllerName: string;
      rationale: string;
      acknowledgeWarnings?: boolean;
    }
  ) {
    const plan = await loadPlanWithContext(planId);

    if (['EXECUTED', 'EXECUTING', 'REJECTED', 'EXPIRED'].includes(plan.status)) {
      throw new AppError(409, 'PLAN_NOT_APPROVABLE', `RecoveryPlan ${plan.code} cannot be approved from status ${plan.status}.`);
    }

    const option = plan.options.find((o) => o.id === payload.optionId);
    if (!option) {
      throw new AppError(404, 'OPTION_NOT_FOUND', `RecoveryOption ${payload.optionId} does not belong to plan ${plan.code}.`);
    }
    if (option.isRejected) {
      throw new AppError(400, 'OPTION_REJECTED', `RecoveryOption ${option.code} has been rejected and cannot be approved.`);
    }

    // Check whether operational data drifted / plan became outdated
    const replanCheck = await agentOrchestrator.checkDynamicReplan(plan.disruptionId);
    if (replanCheck.replanNeeded) {
      await prisma.recoveryPlan.update({
        where: { id: plan.id },
        data: { status: 'EXPIRED', replanNeeded: true, replanReason: replanCheck.replanReason },
      });
      await auditService.log({
        disruptionId: plan.disruptionId,
        actorType: 'SYSTEM',
        actorId: 'approval-gate',
        action: 'REVALIDATION_FAILED',
        entityType: 'RecoveryPlan',
        entityId: plan.id,
        details: { reason: 'PLAN_OUTDATED', replanReason: replanCheck.replanReason },
      });
      throw new AppError(409, 'PLAN_OUTDATED', `Recovery plan is outdated and marked EXPIRED: ${replanCheck.replanReason}`);
    }

    // Revalidate against live database state
    const liveCtx = await computeLiveValidationContext(plan.disruption);
    const reval = validateRecoveryOption({
      strategyType: option.strategyType as StrategyType,
      disruptionCategory: plan.disruption.category,
      scenarioType: plan.disruption.scenarioType,
      expectedDurationMin: plan.disruption.expectedDurationMin,
      ...liveCtx,
    });

    await prisma.recoveryOption.update({
      where: { id: option.id },
      data: {
        validationStatus: reval.validationStatus,
        constraintsJson: JSON.stringify(reval.constraints),
        validationDetailsJson: JSON.stringify(reval.checks),
      },
    });

    if (reval.validationStatus === 'BLOCKED') {
      await auditService.log({
        disruptionId: plan.disruptionId,
        actorType: 'CONTROLLER',
        actorId: payload.controllerId,
        action: 'REVALIDATION_FAILED',
        entityType: 'RecoveryOption',
        entityId: option.id,
        details: { code: option.code, constraints: reval.constraints },
      });
      throw new AppError(
        400,
        'OPTION_BLOCKED',
        `Option ${option.code} is BLOCKED and cannot be approved: ${reval.constraints.join(' ')}`
      );
    }

    if (reval.validationStatus === 'WARNING' && !payload.acknowledgeWarnings) {
      throw new AppError(
        400,
        'WARNING_ACKNOWLEDGEMENT_REQUIRED',
        `Option ${option.code} has WARNING constraints that must be explicitly acknowledged before approval.`
      );
    }

    const previousStatus = plan.status;
    const now = new Date();

    const updatedPlan = await prisma.$transaction(async (tx) => {
      const p = await tx.recoveryPlan.update({
        where: { id: plan.id },
        data: {
          status: 'APPROVED',
          selectedOptionId: option.id,
          approvedAt: now,
          approvedBy: payload.controllerName,
        },
      });

      await tx.controllerDecision.create({
        data: {
          recoveryPlanId: plan.id,
          recoveryOptionId: option.id,
          controllerId: payload.controllerId,
          controllerName: payload.controllerName,
          decision: 'APPROVED',
          rationale: payload.rationale,
          previousStatus,
          newStatus: 'APPROVED',
          overrideFlagsJson: JSON.stringify(
            reval.validationStatus === 'WARNING' ? ['WARNING_ACKNOWLEDGED'] : []
          ),
          decidedAt: now,
          isSimulated: true,
        },
      });

      return p;
    });

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'CONTROLLER',
      actorId: payload.controllerId,
      action: 'RECOVERY_PLAN_APPROVED',
      entityType: 'RecoveryPlan',
      entityId: plan.id,
      details: {
        controllerName: payload.controllerName,
        selectedOptionCode: option.code,
        validationStatus: reval.validationStatus,
        previousStatus,
        rationale: payload.rationale,
      },
    });

    return this.getPlanApprovalDetails(updatedPlan.id);
  },

  async modifyOption(
    planId: string,
    optionId: string,
    payload: {
      controllerId: string;
      controllerName: string;
      rationale: string;
      alternativeAssetCode?: string;
      alternativeServiceCode?: string;
      passengerRebookingCount?: number;
      proposedDelayMinutes?: number;
      notes?: string;
    }
  ) {
    const plan = await loadPlanWithContext(planId);
    if (['EXECUTED', 'EXECUTING', 'REJECTED', 'EXPIRED'].includes(plan.status)) {
      throw new AppError(409, 'PLAN_NOT_MODIFIABLE', `Cannot modify option when plan status is ${plan.status}.`);
    }

    const option = plan.options.find((o) => o.id === optionId);
    if (!option) {
      throw new AppError(404, 'OPTION_NOT_FOUND', `RecoveryOption ${optionId} not found.`);
    }
    if (option.isRejected) {
      throw new AppError(400, 'OPTION_REJECTED', `Rejected option ${option.code} cannot be modified.`);
    }

    // Validate safe modification targets against live DB (never bypass safety/asset rules)
    let verifiedAsset: { code: string; type: string; status: string } | null = null;
    if (payload.alternativeAssetCode) {
      const asset = await prisma.asset.findUnique({ where: { code: payload.alternativeAssetCode } });
      if (!asset) {
        throw new AppError(404, 'ASSET_NOT_FOUND', `Alternative asset ${payload.alternativeAssetCode} not found.`);
      }
      if (asset.status !== 'OPERATIONAL') {
        throw new AppError(400, 'ASSET_NOT_OPERATIONAL', `Alternative asset ${asset.code} is ${asset.status} and cannot be assigned.`);
      }
      verifiedAsset = { code: asset.code, type: asset.type, status: asset.status };
    }

    let verifiedService: string | null = null;
    if (payload.alternativeServiceCode) {
      const [flight, train] = await Promise.all([
        prisma.flight.findUnique({ where: { flightNumber: payload.alternativeServiceCode } }),
        prisma.train.findUnique({ where: { trainNumber: payload.alternativeServiceCode } }),
      ]);
      const svc = flight ?? train;
      if (!svc) {
        throw new AppError(404, 'SERVICE_NOT_FOUND', `Alternative service ${payload.alternativeServiceCode} not found.`);
      }
      if (svc.status === 'CANCELLED') {
        throw new AppError(400, 'SERVICE_CANCELLED', `Alternative service ${payload.alternativeServiceCode} is CANCELLED.`);
      }
      verifiedService = payload.alternativeServiceCode;
    }

    const originalMetrics = option.originalMetricsJson
      ? JSON.parse(option.originalMetricsJson)
      : {
          estimatedCost: option.estimatedCost,
          expectedDelayMinutes: option.expectedDelayMinutes,
          passengersRecoveredCount: option.passengersRecoveredCount,
          passengersRemainingCount: option.passengersRemainingCount,
          validationStatus: option.validationStatus,
          confidenceScore: option.confidenceScore,
        };

    const liveCtx = await computeLiveValidationContext(plan.disruption, {
      extraSpareAssetCount: verifiedAsset ? 1 : 0,
      extraAltServiceCount: verifiedService ? 1 : 0,
    });

    const effectiveDuration = payload.proposedDelayMinutes
      ? Math.max(15, payload.proposedDelayMinutes)
      : plan.disruption.expectedDurationMin;

    const reval = validateRecoveryOption({
      strategyType: option.strategyType as StrategyType,
      disruptionCategory: plan.disruption.category,
      scenarioType: plan.disruption.scenarioType,
      expectedDurationMin: effectiveDuration,
      ...liveCtx,
    });

    const resim = simulateRecoveryOption({
      strategyType: option.strategyType as StrategyType,
      validationStatus: reval.validationStatus,
      expectedDurationMin: effectiveDuration,
      ...liveCtx,
    });

    const adjustedRecovered =
      payload.passengerRebookingCount !== undefined && reval.validationStatus !== 'BLOCKED'
        ? Math.min(liveCtx.affectedPassengersCount, Math.max(0, payload.passengerRebookingCount))
        : resim.passengersRecoveredCount;
    const adjustedRemaining = Math.max(0, liveCtx.affectedPassengersCount - adjustedRecovered);

    const modParams = {
      alternativeAssetCode: verifiedAsset?.code ?? null,
      alternativeServiceCode: verifiedService,
      passengerRebookingCount: payload.passengerRebookingCount ?? null,
      proposedDelayMinutes: payload.proposedDelayMinutes ?? null,
      notes: payload.notes ?? null,
      modifiedBy: payload.controllerName,
      modifiedAt: new Date().toISOString(),
    };

    const previousStatus = plan.status;

    await prisma.$transaction(async (tx) => {
      await tx.recoveryOption.update({
        where: { id: option.id },
        data: {
          expectedDelayMinutes: payload.proposedDelayMinutes ?? resim.expectedDelayMinutes,
          estimatedRecoveryTimeMin: resim.estimatedRecoveryTimeMin,
          passengersRecoveredCount: adjustedRecovered,
          passengersRemainingCount: adjustedRemaining,
          estimatedCost: resim.estimatedCost,
          validationStatus: reval.validationStatus,
          constraintsJson: JSON.stringify(reval.constraints),
          validationDetailsJson: JSON.stringify(reval.checks),
          confidenceScore: resim.confidenceScore,
          isModified: true,
          originalMetricsJson: JSON.stringify(originalMetrics),
          modifiedParamsJson: JSON.stringify(modParams),
        },
      });

      // Modification requires a fresh approval
      await tx.recoveryPlan.update({
        where: { id: plan.id },
        data: {
          status: 'PENDING_APPROVAL',
          selectedOptionId: null,
          approvedAt: null,
          approvedBy: null,
        },
      });

      await tx.controllerDecision.create({
        data: {
          recoveryPlanId: plan.id,
          recoveryOptionId: option.id,
          controllerId: payload.controllerId,
          controllerName: payload.controllerName,
          decision: 'MODIFIED',
          rationale: payload.rationale,
          previousStatus,
          newStatus: 'PENDING_APPROVAL',
          modificationsJson: JSON.stringify(modParams),
          isSimulated: true,
        },
      });
    });

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'CONTROLLER',
      actorId: payload.controllerId,
      action: 'RECOVERY_OPTION_MODIFIED',
      entityType: 'RecoveryOption',
      entityId: option.id,
      details: {
        planCode: plan.code,
        optionCode: option.code,
        modifications: modParams,
        newValidationStatus: reval.validationStatus,
      },
    });

    return this.getPlanApprovalDetails(plan.id);
  },

  async rejectOption(
    planId: string,
    optionId: string,
    payload: { controllerId: string; controllerName: string; reason: string }
  ) {
    const plan = await loadPlanWithContext(planId);
    if (['EXECUTED', 'EXECUTING'].includes(plan.status)) {
      throw new AppError(409, 'PLAN_ALREADY_EXECUTED', 'Cannot reject an option of an executed plan.');
    }
    const option = plan.options.find((o) => o.id === optionId);
    if (!option) {
      throw new AppError(404, 'OPTION_NOT_FOUND', `RecoveryOption ${optionId} not found.`);
    }

    const previousStatus = plan.status;
    await prisma.$transaction(async (tx) => {
      await tx.recoveryOption.update({
        where: { id: option.id },
        data: { isRejected: true, rejectionReason: payload.reason, isRecommended: false },
      });

      if (plan.selectedOptionId === option.id) {
        await tx.recoveryPlan.update({
          where: { id: plan.id },
          data: { status: 'PENDING_APPROVAL', selectedOptionId: null, approvedAt: null, approvedBy: null },
        });
      }

      await tx.controllerDecision.create({
        data: {
          recoveryPlanId: plan.id,
          recoveryOptionId: option.id,
          controllerId: payload.controllerId,
          controllerName: payload.controllerName,
          decision: 'REJECTED',
          rationale: payload.reason,
          previousStatus,
          newStatus: plan.selectedOptionId === option.id ? 'PENDING_APPROVAL' : previousStatus,
          isSimulated: true,
        },
      });
    });

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'CONTROLLER',
      actorId: payload.controllerId,
      action: 'RECOVERY_OPTION_REJECTED',
      entityType: 'RecoveryOption',
      entityId: option.id,
      details: { planCode: plan.code, optionCode: option.code, reason: payload.reason },
    });

    return this.getPlanApprovalDetails(plan.id);
  },

  async rejectPlan(
    planId: string,
    payload: { controllerId: string; controllerName: string; reason: string }
  ) {
    const plan = await loadPlanWithContext(planId);
    if (['EXECUTED', 'EXECUTING'].includes(plan.status)) {
      throw new AppError(409, 'PLAN_ALREADY_EXECUTED', `Cannot reject plan ${plan.code} in status ${plan.status}.`);
    }

    const previousStatus = plan.status;
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.recoveryPlan.update({
        where: { id: plan.id },
        data: {
          status: 'REJECTED',
          rejectedAt: now,
          rejectedBy: payload.controllerName,
          rejectionReason: payload.reason,
          selectedOptionId: null,
        },
      });

      await tx.controllerDecision.create({
        data: {
          recoveryPlanId: plan.id,
          recoveryOptionId: null,
          controllerId: payload.controllerId,
          controllerName: payload.controllerName,
          decision: 'REJECTED',
          rationale: payload.reason,
          previousStatus,
          newStatus: 'REJECTED',
          decidedAt: now,
          isSimulated: true,
        },
      });
    });

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'CONTROLLER',
      actorId: payload.controllerId,
      action: 'RECOVERY_PLAN_REJECTED',
      entityType: 'RecoveryPlan',
      entityId: plan.id,
      details: { planCode: plan.code, reason: payload.reason, previousStatus },
    });

    return this.getPlanApprovalDetails(plan.id);
  },

  async getDecisions(planId: string) {
    const plan = await prisma.recoveryPlan.findUnique({
      where: { id: planId },
      include: { decisions: { orderBy: { decidedAt: 'desc' } } },
    });
    if (!plan) {
      throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${planId} not found`);
    }
    return plan.decisions;
  },
};
