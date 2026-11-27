import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { getRelatedLocations } from '../rules/disruptionRules.js';
import { validateRecoveryOption, type StrategyType } from './recoveryValidation.service.js';
import { simulateRecoveryOption } from './recoverySimulation.service.js';
import { auditService } from './audit.service.js';

async function loadPlanContext(planId: string) {
  const plan = await prisma.recoveryPlan.findUnique({
    where: { id: planId },
    include: {
      disruption: {
        include: {
          impacts: {
            include: {
              flight: { include: { bookings: true, crewMembers: true } },
              train: { include: { bookings: true, crewMembers: true } },
            },
          },
        },
      },
      options: { orderBy: [{ isRecommended: 'desc' }, { confidenceScore: 'desc' }] },
      decisions: true,
    },
  });

  if (!plan) {
    throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${planId} not found`);
  }

  return plan;
}

async function computeOperationalMetricsContext(disruption: Awaited<ReturnType<typeof loadPlanContext>>['disruption']) {
  const relatedLocations = getRelatedLocations(disruption.location);
  const [assets, standbyCrew, altFlights, altTrains] = await Promise.all([
    prisma.asset.findMany({ where: { location: { in: relatedLocations } } }),
    prisma.crewMember.findMany({ where: { baseLocation: { in: relatedLocations }, status: 'STANDBY' } }),
    prisma.flight.findMany({
      where: {
        status: { in: ['SCHEDULED', 'BOARDING'] },
        OR: [{ origin: { in: relatedLocations } }, { destination: { in: relatedLocations } }],
      },
    }),
    prisma.train.findMany({
      where: {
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

  return {
    affectedFlightsCount,
    affectedTrainsCount,
    affectedPassengersCount: passengerIds.size,
    connectingJourneysCount: connectingCount,
    crewAtRiskCount,
    standbyCrewAvailableCount: standbyCrew.length,
    operationalSpareAircraftCount: assets.filter((a) => a.type === 'AIRCRAFT' && a.status === 'OPERATIONAL').length,
    operationalSpareTrainsetCount: assets.filter((a) => a.type === 'TRAINSET' && a.status === 'OPERATIONAL').length,
    faultedRunwayOrTrackCount: assets.filter(
      (a) => (a.type === 'RUNWAY' || a.type === 'TRACK' || a.type === 'SIGNAL' || a.type === 'POWER') && a.status === 'FAULTED'
    ).length,
    alternativeScheduledServicesCount: altFlights.length + altTrains.length,
    estimatedAlternativeSeatCapacity: altFlights.length * 45 + altTrains.length * 90,
  };
}

export const recoveryPlanningService = {
  async listByDisruption(disruptionId: string) {
    const plans = await prisma.recoveryPlan.findMany({
      where: { disruptionId },
      include: {
        disruption: { select: { id: true, code: true, title: true, severity: true, status: true, location: true } },
        options: { orderBy: [{ isRecommended: 'desc' }, { confidenceScore: 'desc' }] },
        decisions: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return plans;
  },

  async revalidatePlan(planId: string) {
    const plan = await loadPlanContext(planId);
    const ctx = await computeOperationalMetricsContext(plan.disruption);

    const updatedOptions = await Promise.all(
      plan.options.map((opt) => {
        const val = validateRecoveryOption({
          strategyType: opt.strategyType as StrategyType,
          disruptionCategory: plan.disruption.category,
          scenarioType: plan.disruption.scenarioType,
          expectedDurationMin: plan.disruption.expectedDurationMin,
          specialNeedsPassengersCount: 0,
          ...ctx,
        });

        return prisma.recoveryOption.update({
          where: { id: opt.id },
          data: {
            validationStatus: val.validationStatus,
            constraintsJson: JSON.stringify(val.constraints),
            validationDetailsJson: JSON.stringify(val.checks),
            isRecommended: val.validationStatus === 'BLOCKED' ? false : opt.isRecommended,
          },
        });
      })
    );

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'SYSTEM',
      actorId: 'recovery-validation-service',
      action: 'RECOVERY_PLAN_VALIDATED',
      entityType: 'RecoveryPlan',
      entityId: plan.id,
      details: {
        planCode: plan.code,
        statuses: updatedOptions.map((o) => ({ code: o.code, validationStatus: o.validationStatus })),
      },
    });

    return this.comparePlan(plan.id);
  },

  async resimulatePlan(planId: string) {
    const plan = await loadPlanContext(planId);
    const ctx = await computeOperationalMetricsContext(plan.disruption);

    const updatedOptions = await Promise.all(
      plan.options.map((opt) => {
        const sim = simulateRecoveryOption({
          strategyType: opt.strategyType as StrategyType,
          validationStatus: opt.validationStatus as 'VALID' | 'WARNING' | 'BLOCKED',
          expectedDurationMin: plan.disruption.expectedDurationMin,
          ...ctx,
        });

        return prisma.recoveryOption.update({
          where: { id: opt.id },
          data: {
            expectedDelayMinutes: sim.expectedDelayMinutes,
            estimatedRecoveryTimeMin: sim.estimatedRecoveryTimeMin,
            passengersAffectedCount: ctx.affectedPassengersCount,
            passengersRecoveredCount: sim.passengersRecoveredCount,
            passengersRemainingCount: sim.passengersRemainingCount,
            servicesRecoveredCount: sim.servicesRecoveredCount,
            crewImpactSummary: sim.crewImpactSummary,
            estimatedCost: sim.estimatedCost,
            assetRequirementsJson: JSON.stringify(sim.assetRequirements),
            connectionSuccessRate: sim.connectionSuccessRate,
            confidenceScore: sim.confidenceScore,
            simulationDetailsJson: JSON.stringify(sim.simulationDetails),
          },
        });
      })
    );

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'SYSTEM',
      actorId: 'recovery-simulation-service',
      action: 'RECOVERY_PLAN_SIMULATED',
      entityType: 'RecoveryPlan',
      entityId: plan.id,
      details: {
        planCode: plan.code,
        optionsCount: updatedOptions.length,
      },
    });

    return this.comparePlan(plan.id);
  },

  async comparePlan(planId: string) {
    const plan = await loadPlanContext(planId);
    const formattedOptions = plan.options.map((o) => ({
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
      constraints: JSON.parse(o.constraintsJson) as string[],
      validationChecks: JSON.parse(o.validationDetailsJson),
      simulationDetails: JSON.parse(o.simulationDetailsJson),
      confidenceScore: o.confidenceScore,
      advantages: JSON.parse(o.advantagesJson) as string[],
      disadvantages: JSON.parse(o.disadvantagesJson) as string[],
      actions: JSON.parse(o.actionsJson) as string[],
      recommendationReason: o.recommendationReason,
      aiExplanation: o.aiExplanation,
      isRecommended: o.isRecommended,
      isExecutable: o.validationStatus !== 'BLOCKED',
    }));

    const hasValidOption = formattedOptions.some((o) => o.isExecutable);

    return {
      plan: {
        id: plan.id,
        code: plan.code,
        disruptionId: plan.disruptionId,
        version: plan.version,
        status: plan.status,
        recommendationSummary: plan.recommendationSummary,
        aiExplanation: plan.aiExplanation,
        replanNeeded: plan.replanNeeded,
        replanReason: plan.replanReason,
        lastEvaluatedAt: plan.lastEvaluatedAt,
        createdAt: plan.createdAt,
      },
      disruption: {
        id: plan.disruption.id,
        code: plan.disruption.code,
        title: plan.disruption.title,
        severity: plan.disruption.severity,
        status: plan.disruption.status,
        location: plan.disruption.location,
      },
      hasValidOption,
      noValidStrategyMessage: hasValidOption
        ? null
        : 'No valid recovery strategy is currently available under active operational and infrastructure constraints.',
      options: formattedOptions,
      isSimulated: true,
    };
  },
};
