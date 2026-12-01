import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { getRelatedLocations } from '../rules/disruptionRules.js';
import { validateRecoveryOption, type StrategyType } from './recoveryValidation.service.js';
import { auditService } from './audit.service.js';

export type OperationalChangeType =
  | 'DURATION_INCREASED'
  | 'SEVERITY_CHANGED'
  | 'ASSET_UNAVAILABLE'
  | 'ASSET_AVAILABLE'
  | 'CREW_LIMIT_CHANGED'
  | 'SERVICE_STATUS_CHANGED'
  | 'CONNECTION_INFEASIBLE'
  | 'INFRASTRUCTURE_CHANGED'
  | 'OPTION_INVALIDATED';

export type ImpactLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface OperationalSnapshot {
  disruptionStatus: string;
  severity: string;
  expectedDurationMin: number;
  totalAffectedFlights: number;
  totalAffectedTrains: number;
  cancelledServicesCount: number;
  spareAssetsCount: number;
  faultedInfraCount: number;
  crewLimitRiskCount: number;
  connectionsAtRiskCount: number;
  openWorkOrdersCount: number;
}

export interface DetectedChangeCandidate {
  changeType: OperationalChangeType;
  previousValue: string;
  currentValue: string;
  impactLevel: ImpactLevel;
  reason: string;
  affectsFeasibility: boolean;
}

export const changeDetectionService = {
  /**
   * Captures a deterministic snapshot of the current operational state for a disruption.
   */
  async captureOperationalSnapshot(disruptionId: string): Promise<OperationalSnapshot> {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        impacts: {
          include: {
            flight: { select: { id: true, status: true, delayMinutes: true } },
            train: { select: { id: true, status: true, delayMinutes: true } },
          },
        },
        workOrders: { select: { id: true, status: true } },
      },
    });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const relatedLocations = getRelatedLocations(disruption.location);
    const [assets, crewLimitRiskCount] = await Promise.all([
      prisma.asset.findMany({ where: { isSimulated: disruption.isSimulated, location: { in: relatedLocations } } }),
      prisma.crewMember.count({
        where: {
          isSimulated: disruption.isSimulated,
          baseLocation: { in: relatedLocations },
          status: 'LIMIT_RISK',
        },
      }),
    ]);

    const spareAssetsCount = assets.filter(
      (a) => (a.type === 'AIRCRAFT' || a.type === 'TRAINSET') && a.status === 'OPERATIONAL'
    ).length;
    const faultedInfraCount = assets.filter(
      (a) =>
        (a.type === 'RUNWAY' || a.type === 'TRACK' || a.type === 'SIGNAL' || a.type === 'POWER') &&
        a.status === 'FAULTED'
    ).length;

    const totalAffectedFlights = disruption.impacts.filter((i) => Boolean(i.flightId)).length;
    const totalAffectedTrains = disruption.impacts.filter((i) => Boolean(i.trainId)).length;
    const cancelledServicesCount = disruption.impacts.filter(
      (i) => i.flight?.status === 'CANCELLED' || i.train?.status === 'CANCELLED'
    ).length;
    const connectionsAtRiskCount = disruption.impacts.reduce((acc, i) => acc + i.connectionsAtRisk, 0);
    const openWorkOrdersCount = disruption.workOrders.filter((w) =>
      ['OPEN', 'IN_PROGRESS', 'DRAFT'].includes(w.status)
    ).length;

    return {
      disruptionStatus: disruption.status,
      severity: disruption.severity,
      expectedDurationMin: disruption.expectedDurationMin,
      totalAffectedFlights,
      totalAffectedTrains,
      cancelledServicesCount,
      spareAssetsCount,
      faultedInfraCount,
      crewLimitRiskCount,
      connectionsAtRiskCount,
      openWorkOrdersCount,
    };
  },

  /**
   * Compares current operational state against the latest RecoveryPlan snapshot,
   * records deduplicated OperationalChange rows, and reports whether replanning is required.
   */
  async detectChangesForDisruption(disruptionId: string) {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        recoveryPlans: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { options: true },
        },
      },
    });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const latestPlan = disruption.recoveryPlans[0] ?? null;
    const current = await this.captureOperationalSnapshot(disruptionId);
    const candidates: DetectedChangeCandidate[] = [];

    if (latestPlan?.snapshotJson) {
      const snap = JSON.parse(latestPlan.snapshotJson) as Partial<OperationalSnapshot>;

      if (snap.expectedDurationMin !== undefined && current.expectedDurationMin > snap.expectedDurationMin) {
        const delta = current.expectedDurationMin - snap.expectedDurationMin;
        candidates.push({
          changeType: 'DURATION_INCREASED',
          previousValue: `${snap.expectedDurationMin} min`,
          currentValue: `${current.expectedDurationMin} min`,
          impactLevel: delta >= 60 ? 'HIGH' : 'MEDIUM',
          reason: `Expected duration increased from ${snap.expectedDurationMin} min to ${current.expectedDurationMin} min.`,
          affectsFeasibility: true,
        });
      }

      if (snap.severity && snap.severity !== current.severity) {
        const escalated =
          current.severity === 'CRITICAL' ||
          (current.severity === 'HIGH' && snap.severity !== 'CRITICAL');
        candidates.push({
          changeType: 'SEVERITY_CHANGED',
          previousValue: snap.severity,
          currentValue: current.severity,
          impactLevel: current.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
          reason: `Disruption severity changed from ${snap.severity} to ${current.severity}.`,
          affectsFeasibility: escalated,
        });
      }

      if (snap.spareAssetsCount !== undefined && current.spareAssetsCount < snap.spareAssetsCount) {
        candidates.push({
          changeType: 'ASSET_UNAVAILABLE',
          previousValue: `${snap.spareAssetsCount} operational`,
          currentValue: `${current.spareAssetsCount} operational`,
          impactLevel: 'HIGH',
          reason: `Operational spare assets decreased from ${snap.spareAssetsCount} to ${current.spareAssetsCount}.`,
          affectsFeasibility: true,
        });
      } else if (snap.spareAssetsCount !== undefined && current.spareAssetsCount > snap.spareAssetsCount) {
        candidates.push({
          changeType: 'ASSET_AVAILABLE',
          previousValue: `${snap.spareAssetsCount} operational`,
          currentValue: `${current.spareAssetsCount} operational`,
          impactLevel: 'LOW',
          reason: `Additional spare asset became operational (${snap.spareAssetsCount} -> ${current.spareAssetsCount}).`,
          affectsFeasibility: false,
        });
      }

      if (snap.faultedInfraCount !== undefined && current.faultedInfraCount !== snap.faultedInfraCount) {
        const worsened = current.faultedInfraCount > snap.faultedInfraCount;
        candidates.push({
          changeType: 'INFRASTRUCTURE_CHANGED',
          previousValue: `${snap.faultedInfraCount} faulted`,
          currentValue: `${current.faultedInfraCount} faulted`,
          impactLevel: worsened ? 'CRITICAL' : 'MEDIUM',
          reason: worsened
            ? `Faulted infrastructure assets increased from ${snap.faultedInfraCount} to ${current.faultedInfraCount}.`
            : `Faulted infrastructure assets decreased from ${snap.faultedInfraCount} to ${current.faultedInfraCount}.`,
          affectsFeasibility: worsened,
        });
      }

      if (snap.crewLimitRiskCount !== undefined && current.crewLimitRiskCount > snap.crewLimitRiskCount) {
        candidates.push({
          changeType: 'CREW_LIMIT_CHANGED',
          previousValue: `${snap.crewLimitRiskCount} at limit risk`,
          currentValue: `${current.crewLimitRiskCount} at limit risk`,
          impactLevel: 'HIGH',
          reason: `Crew members at duty-limit risk increased from ${snap.crewLimitRiskCount} to ${current.crewLimitRiskCount}.`,
          affectsFeasibility: true,
        });
      }

      if (
        snap.cancelledServicesCount !== undefined &&
        current.cancelledServicesCount > snap.cancelledServicesCount
      ) {
        candidates.push({
          changeType: 'SERVICE_STATUS_CHANGED',
          previousValue: `${snap.cancelledServicesCount} cancelled`,
          currentValue: `${current.cancelledServicesCount} cancelled`,
          impactLevel: 'HIGH',
          reason: `Cancelled impacted services increased from ${snap.cancelledServicesCount} to ${current.cancelledServicesCount}.`,
          affectsFeasibility: true,
        });
      }

      if (
        snap.connectionsAtRiskCount !== undefined &&
        current.connectionsAtRiskCount > snap.connectionsAtRiskCount
      ) {
        candidates.push({
          changeType: 'CONNECTION_INFEASIBLE',
          previousValue: `${snap.connectionsAtRiskCount} at risk`,
          currentValue: `${current.connectionsAtRiskCount} at risk`,
          impactLevel: 'MEDIUM',
          reason: `Connections at risk increased from ${snap.connectionsAtRiskCount} to ${current.connectionsAtRiskCount}.`,
          affectsFeasibility: true,
        });
      }

      // Check if selected or recommended option on an active plan became BLOCKED
      if (latestPlan && ['PENDING_APPROVAL', 'APPROVED'].includes(latestPlan.status)) {
        const targetOption =
          latestPlan.options.find((o) => o.id === latestPlan.selectedOptionId) ??
          latestPlan.options.find((o) => o.isRecommended);
        if (targetOption) {
          const relatedLocations = getRelatedLocations(disruption.location);
          const [spareAircraftCount, spareTrainsetCount, standbyCrewCount] = await Promise.all([
            prisma.asset.count({ where: { location: { in: relatedLocations }, type: 'AIRCRAFT', status: 'OPERATIONAL' } }),
            prisma.asset.count({ where: { location: { in: relatedLocations }, type: 'TRAINSET', status: 'OPERATIONAL' } }),
            prisma.crewMember.count({ where: { baseLocation: { in: relatedLocations }, status: 'STANDBY' } }),
          ]);
          const validation = validateRecoveryOption({
            strategyType: targetOption.strategyType as StrategyType,
            disruptionCategory: disruption.category,
            scenarioType: disruption.scenarioType,
            expectedDurationMin: current.expectedDurationMin,
            affectedFlightsCount: current.totalAffectedFlights,
            affectedTrainsCount: current.totalAffectedTrains,
            affectedPassengersCount: targetOption.passengersAffectedCount,
            connectingJourneysCount: current.connectionsAtRiskCount,
            specialNeedsPassengersCount: 0,
            crewAtRiskCount: current.crewLimitRiskCount,
            standbyCrewAvailableCount: standbyCrewCount,
            operationalSpareAircraftCount: spareAircraftCount,
            operationalSpareTrainsetCount: spareTrainsetCount,
            faultedRunwayOrTrackCount: current.faultedInfraCount,
            alternativeScheduledServicesCount: 2,
            estimatedAlternativeSeatCapacity: Math.max(50, targetOption.passengersRecoveredCount),
          });
          if (validation.validationStatus === 'BLOCKED' && targetOption.validationStatus !== 'BLOCKED') {
            candidates.push({
              changeType: 'OPTION_INVALIDATED',
              previousValue: targetOption.validationStatus,
              currentValue: 'BLOCKED',
              impactLevel: 'CRITICAL',
              reason: `Recovery option ${targetOption.code} became BLOCKED under current operational constraints.`,
              affectsFeasibility: true,
            });
          }
        }
      }
    }

    const newChanges = [];
    for (const c of candidates) {
      const dedupKey = `${disruption.id}:${latestPlan?.id ?? 'none'}:${c.changeType}:${c.previousValue}->${c.currentValue}`;
      const existing = await prisma.operationalChange.findUnique({ where: { dedupKey } });
      if (!existing) {
        const created = await prisma.operationalChange.create({
          data: {
            disruptionId: disruption.id,
            recoveryPlanId: latestPlan?.id ?? null,
            changeType: c.changeType,
            previousValue: c.previousValue,
            currentValue: c.currentValue,
            impactLevel: c.impactLevel,
            reason: c.reason,
            dedupKey,
            isSimulated: true,
          },
        });
        newChanges.push(created);
      }
    }

    if (newChanges.length > 0) {
      await auditService.log({
        disruptionId: disruption.id,
        actorType: 'SYSTEM',
        actorId: 'change-detection-service',
        action: 'OPERATIONAL_CHANGES_DETECTED',
        entityType: 'Disruption',
        entityId: disruption.id,
        details: {
          newChangesCount: newChanges.length,
          changeTypes: newChanges.map((c) => c.changeType),
        },
      });
    }

    const allChanges = await prisma.operationalChange.findMany({
      where: { disruptionId: disruption.id },
      orderBy: { detectedAt: 'desc' },
      take: 30,
    });

    const feasibilityReasons = candidates.filter((c) => c.affectsFeasibility).map((c) => c.reason);

    return {
      disruptionId: disruption.id,
      recoveryPlanId: latestPlan?.id ?? null,
      snapshot: current,
      changesDetected: candidates.length > 0,
      newChangesCount: newChanges.length,
      newChanges,
      allChanges,
      requiresReplan: !latestPlan || feasibilityReasons.length > 0,
      reasons: !latestPlan
        ? ['No recovery plan exists yet for this disruption.']
        : feasibilityReasons,
    };
  },

  async listChanges(params: { disruptionId?: string; impactLevel?: string; limit?: number }) {
    const items = await prisma.operationalChange.findMany({
      where: {
        ...(params.disruptionId ? { disruptionId: params.disruptionId } : {}),
        ...(params.impactLevel ? { impactLevel: params.impactLevel } : {}),
      },
      include: {
        disruption: { select: { id: true, code: true, title: true, severity: true, status: true } },
        recoveryPlan: { select: { id: true, code: true, version: true, status: true } },
      },
      orderBy: { detectedAt: 'desc' },
      take: Math.min(params.limit ?? 50, 200),
    });
    return { data: items, total: items.length, isSimulated: true };
  },
};
