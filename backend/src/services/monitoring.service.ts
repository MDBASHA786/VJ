import { prisma } from '../db/prisma.js';
import { auditService } from './audit.service.js';
import { changeDetectionService } from './changeDetection.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';
import { weatherService } from './weather.service.js';

interface MonitoringState {
  enabled: boolean;
  intervalMs: number;
  isCycleRunning: boolean;
  lastRunAt: string | null;
  totalCycles: number;
  lastCycleSummary: {
    disruptionsChecked: number;
    changesDetected: number;
    replansTriggered: number;
    disruptionsResolved: number;
    errors: string[];
  } | null;
}

const state: MonitoringState = {
  enabled: false,
  intervalMs: 30_000,
  isCycleRunning: false,
  lastRunAt: null,
  totalCycles: 0,
  lastCycleSummary: null,
};

let timerHandle: NodeJS.Timeout | null = null;

export const monitoringService = {
  getStatus() {
    return {
      ...state,
      isSimulated: true,
    };
  },

  configure(config: { enabled?: boolean; intervalMs?: number }) {
    if (config.intervalMs !== undefined) {
      state.intervalMs = Math.max(5_000, Math.min(300_000, config.intervalMs));
    }
    if (config.enabled !== undefined) {
      state.enabled = config.enabled;
    }

    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }

    if (state.enabled) {
      timerHandle = setInterval(() => {
        void this.runMonitoringCycle({ autoReplan: true }).catch(() => {
          // Monitoring errors must never crash the server
        });
      }, state.intervalMs);
      timerHandle.unref?.();
    }

    return this.getStatus();
  },

  /**
   * Deterministic monitoring cycle over active disruptions.
   * - Never modifies operational flight/train/asset records directly.
   * - Only marks a disruption RESOLVED after verifying affected services & root asset recovered.
   * - Triggers advisory DynamicReplanning when meaningful operational changes are detected.
   */
  async runMonitoringCycle(options?: { disruptionId?: string; autoReplan?: boolean }) {
    if (state.isCycleRunning) {
      return {
        skipped: true,
        reason: 'Monitoring cycle already in progress.',
        status: this.getStatus(),
      };
    }

    state.isCycleRunning = true;
    const errors: string[] = [];
    let disruptionsChecked = 0;
    let changesDetected = 0;
    let replansTriggered = 0;
    let disruptionsResolved = 0;
    const details: Array<{
      disruptionId: string;
      disruptionCode: string;
      newChangesCount: number;
      replanNeeded: boolean;
      replanTriggered: boolean;
      verifiedResolved: boolean;
    }> = [];

    try {
      const disruptions = await prisma.disruption.findMany({
        where: {
          ...(options?.disruptionId ? { id: options.disruptionId } : {}),
          status: { not: 'RESOLVED' },
        },
        include: {
          rootAsset: true,
          impacts: {
            include: {
              flight: { select: { status: true, delayMinutes: true } },
              train: { select: { status: true, delayMinutes: true } },
            },
          },
          recoveryPlans: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: [{ priority: 'asc' }, { detectedAt: 'desc' }],
      });

      for (const d of disruptions) {
        disruptionsChecked++;
        try {
          // 1. Verify operational recovery for EXECUTING disruptions before marking RESOLVED
          let verifiedResolved = false;
          const latestPlan = d.recoveryPlans[0];
          if (d.status === 'EXECUTING' && latestPlan?.status === 'EXECUTED') {
            const allServicesRecovered = d.impacts.every((imp) => {
              if (imp.flight) return !['DELAYED', 'CANCELLED'].includes(imp.flight.status);
              if (imp.train) return !['DELAYED', 'CANCELLED'].includes(imp.train.status);
              return true;
            });
            const rootAssetOk = !d.rootAsset || d.rootAsset.status === 'OPERATIONAL';
            if (allServicesRecovered && rootAssetOk && d.impacts.length > 0) {
              await prisma.disruption.update({
                where: { id: d.id },
                data: { status: 'RESOLVED', resolvedAt: new Date() },
              });
              await auditService.log({
                disruptionId: d.id,
                actorType: 'SYSTEM',
                actorId: 'monitoring-service',
                action: 'DISRUPTION_VERIFIED_RESOLVED',
                entityType: 'Disruption',
                entityId: d.id,
                details: { planCode: latestPlan.code, verifiedServices: d.impacts.length },
              });
              disruptionsResolved++;
              verifiedResolved = true;
            }
          }

          if (verifiedResolved) {
            details.push({
              disruptionId: d.id,
              disruptionCode: d.code,
              newChangesCount: 0,
              replanNeeded: false,
              replanTriggered: false,
              verifiedResolved: true,
            });
            continue;
          }

          // 2. Run deterministic change detection
          const detection = await changeDetectionService.detectChangesForDisruption(d.id);
          changesDetected += detection.newChangesCount;

          let replanTriggered = false;
          if (detection.requiresReplan && options?.autoReplan !== false && latestPlan) {
            try {
              const replanRes = await agentOrchestrator.triggerDynamicReplan(d.id);
              replanTriggered = replanRes.replanTriggered;
              if (replanTriggered) replansTriggered++;
            } catch (err) {
              errors.push(`Replan skipped for ${d.code}: ${err instanceof Error ? err.message : String(err)}`);
            }
          }

          details.push({
            disruptionId: d.id,
            disruptionCode: d.code,
            newChangesCount: detection.newChangesCount,
            replanNeeded: detection.requiresReplan,
            replanTriggered,
            verifiedResolved: false,
          });
        } catch (err) {
          errors.push(`Error monitoring ${d.code}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      // Non-blocking weather risk check (throttled inside weatherService)
      await weatherService.refreshWeather({ force: false }).catch((err) => {
        errors.push(`Weather check warning: ${err instanceof Error ? err.message : String(err)}`);
      });

      state.lastRunAt = new Date().toISOString();
      state.totalCycles++;
      state.lastCycleSummary = {
        disruptionsChecked,
        changesDetected,
        replansTriggered,
        disruptionsResolved,
        errors,
      };

      if (changesDetected > 0 || replansTriggered > 0 || disruptionsResolved > 0) {
        await auditService.log({
          actorType: 'SYSTEM',
          actorId: 'monitoring-service',
          action: 'MONITORING_CYCLE_COMPLETED',
          entityType: 'MonitoringCycle',
          entityId: `cycle-${state.totalCycles}`,
          details: state.lastCycleSummary,
        });
      }

      return {
        skipped: false,
        status: this.getStatus(),
        details,
        isSimulated: true,
      };
    } finally {
      state.isCycleRunning = false;
    }
  },

  /**
   * Returns aggregated monitoring overview for the Operations Command Center
   * without exposing sensitive passenger PII.
   */
  async getMonitoringOverview() {
    const [
      activeDisruptions,
      replanningRequiredCount,
      pendingApprovalsCount,
      executedPlansCount,
      expiredPlansCount,
      recentChanges,
      latestAgentRuns,
      operationalAssetsCount,
      totalAssetsCount,
      servicesAtRiskCount,
      passengersAffectedCount,
    ] = await Promise.all([
      prisma.disruption.findMany({
        where: { status: { not: 'RESOLVED' } },
        include: {
          recoveryPlans: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              code: true,
              version: true,
              status: true,
              replanNeeded: true,
              replanReason: true,
              lastEvaluatedAt: true,
            },
          },
          _count: { select: { operationalChanges: true, impacts: true } },
        },
        orderBy: [{ priority: 'asc' }, { detectedAt: 'desc' }],
        take: 20,
      }),
      prisma.recoveryPlan.count({ where: { replanNeeded: true, status: { in: ['PENDING_APPROVAL', 'APPROVED'] } } }),
      prisma.recoveryPlan.count({ where: { status: 'PENDING_APPROVAL' } }),
      prisma.recoveryPlan.count({ where: { status: 'EXECUTED' } }),
      prisma.recoveryPlan.count({ where: { status: 'EXPIRED' } }),
      prisma.operationalChange.findMany({
        include: { disruption: { select: { code: true, title: true } } },
        orderBy: { detectedAt: 'desc' },
        take: 10,
      }),
      prisma.agentRun.findMany({
        include: { disruption: { select: { code: true } } },
        orderBy: { startedAt: 'desc' },
        take: 10,
      }),
      prisma.asset.count({ where: { status: 'OPERATIONAL' } }),
      prisma.asset.count(),
      prisma.disruptionImpact.count({
        where: { disruption: { status: { not: 'RESOLVED' } } },
      }),
      prisma.booking.count({ where: { status: { in: ['AT_RISK', 'DISRUPTED'] } } }),
    ]);

    return {
      monitoring: this.getStatus(),
      summary: {
        activeDisruptionsCount: activeDisruptions.length,
        replanningRequiredCount,
        pendingApprovalsCount,
        executedPlansCount,
        expiredPlansCount,
        servicesAtRiskCount,
        passengersAffectedCount,
        assetAvailabilityPct: totalAssetsCount > 0 ? Math.round((operationalAssetsCount / totalAssetsCount) * 100) : 100,
        operationalAssetsCount,
        totalAssetsCount,
      },
      activeDisruptions: activeDisruptions.map((d) => ({
        id: d.id,
        code: d.code,
        title: d.title,
        severity: d.severity,
        status: d.status,
        location: d.location,
        expectedDurationMin: d.expectedDurationMin,
        impactsCount: d._count.impacts,
        changesCount: d._count.operationalChanges,
        latestPlan: d.recoveryPlans[0] ?? null,
      })),
      recentChanges,
      latestAgentRuns,
      isSimulated: true,
    };
  },
};
