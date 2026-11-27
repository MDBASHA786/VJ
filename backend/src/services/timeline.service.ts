import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';

export interface TimelineEvent {
  id: string;
  timestamp: string;
  stage:
    | 'DISRUPTION_DETECTED'
    | 'IMPACT_ANALYSIS_COMPLETED'
    | 'RECOVERY_OPTIONS_GENERATED'
    | 'CONTROLLER_DECISION_RECORDED'
    | 'RECOVERY_EXECUTION_STARTED'
    | 'RECOVERY_EXECUTION_COMPLETED'
    | 'RECOVERY_EXECUTION_FAILED'
    | 'PASSENGER_NOTIFICATIONS_SENT'
    | 'OPERATIONAL_CHANGES_DETECTED'
    | 'DYNAMIC_REPLANNING_TRIGGERED'
    | 'RECOVERY_PLAN_EXPIRED'
    | 'DISRUPTION_RESOLVED';
  title: string;
  description: string;
  actorType: string;
  actorId: string;
  entityType: string;
  entityId: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';
  isSimulated: boolean;
}

export const timelineService = {
  /**
   * Builds a chronological, deduplicated operational event timeline for a disruption
   * from existing Disruption, AgentRun, RecoveryPlan, ControllerDecision, Notification,
   * OperationalChange, and AuditLog records.
   */
  async getDisruptionTimeline(disruptionId: string): Promise<{
    disruptionId: string;
    disruptionCode: string;
    events: TimelineEvent[];
    isSimulated: boolean;
  }> {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        agentRuns: { orderBy: { startedAt: 'asc' } },
        recoveryPlans: {
          orderBy: { createdAt: 'asc' },
          include: {
            decisions: { orderBy: { decidedAt: 'asc' } },
          },
        },
        operationalChanges: { orderBy: { detectedAt: 'asc' } },
        notifications: { orderBy: { createdAt: 'asc' } },
        auditLogs: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const events: TimelineEvent[] = [];
    const seenKeys = new Set<string>();

    const pushUnique = (dedupKey: string, ev: TimelineEvent) => {
      if (seenKeys.has(dedupKey)) return;
      seenKeys.add(dedupKey);
      events.push(ev);
    };

    // 1. Disruption detected
    pushUnique(`detected:${disruption.id}`, {
      id: `ev-detected-${disruption.id}`,
      timestamp: disruption.detectedAt.toISOString(),
      stage: 'DISRUPTION_DETECTED',
      title: `Disruption Detected (${disruption.code})`,
      description: `${disruption.title} at ${disruption.location} — Severity: ${disruption.severity}, Est. duration: ${disruption.expectedDurationMin} min.`,
      actorType: 'SYSTEM',
      actorId: 'disruption-detector',
      entityType: 'Disruption',
      entityId: disruption.id,
      severity: disruption.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
      isSimulated: disruption.isSimulated,
    });

    // 2. Impact analysis & 3. Recovery options & 9. Dynamic replanning from AgentRuns
    for (const run of disruption.agentRuns) {
      const ts = (run.completedAt ?? run.startedAt).toISOString();
      if (run.agentName === 'ImpactAnalysis') {
        pushUnique(`impact:${run.id}`, {
          id: `ev-impact-${run.id}`,
          timestamp: ts,
          stage: 'IMPACT_ANALYSIS_COMPLETED',
          title: 'Network Impact Analysis Completed',
          description: `Analyzed service, passenger, crew, and asset impacts (${run.executionMode}).`,
          actorType: 'AI_AGENT',
          actorId: run.agentName,
          entityType: 'AgentRun',
          entityId: run.id,
          severity: 'INFO',
          isSimulated: run.isSimulated,
        });
      } else if (run.agentName === 'RecoveryPlanning') {
        pushUnique(`planning:${run.id}`, {
          id: `ev-plan-gen-${run.id}`,
          timestamp: ts,
          stage: 'RECOVERY_OPTIONS_GENERATED',
          title: 'Recovery Options Generated',
          description: `Generated and validated recovery options (${run.executionMode}, confidence ${Math.round((run.confidence ?? 0.8) * 100)}%).`,
          actorType: 'AI_AGENT',
          actorId: run.agentName,
          entityType: 'AgentRun',
          entityId: run.id,
          severity: 'INFO',
          isSimulated: run.isSimulated,
        });
      } else if (run.agentName === 'DynamicReplanning') {
        const out = JSON.parse(run.outputJson || '{}') as { replanNeeded?: boolean; replanReason?: string };
        if (out.replanNeeded) {
          pushUnique(`replan-agent:${run.id}`, {
            id: `ev-replan-${run.id}`,
            timestamp: ts,
            stage: 'DYNAMIC_REPLANNING_TRIGGERED',
            title: 'Dynamic Replanning Triggered',
            description: out.replanReason ?? 'Operational drift detected; replanning initiated.',
            actorType: 'AI_AGENT',
            actorId: run.agentName,
            entityType: 'AgentRun',
            entityId: run.id,
            severity: 'WARNING',
            isSimulated: run.isSimulated,
          });
        }
      }
    }

    // 4. Controller Decisions, 5. Execution Started, 6. Execution Completed/Failed, Expired
    for (const plan of disruption.recoveryPlans) {
      for (const dec of plan.decisions) {
        pushUnique(`decision:${dec.id}`, {
          id: `ev-dec-${dec.id}`,
          timestamp: dec.decidedAt.toISOString(),
          stage: 'CONTROLLER_DECISION_RECORDED',
          title: `Controller Decision: ${dec.decision} (${plan.code})`,
          description: `${dec.controllerName}: ${dec.rationale}`,
          actorType: 'CONTROLLER',
          actorId: dec.controllerId,
          entityType: 'ControllerDecision',
          entityId: dec.id,
          severity: dec.decision === 'REJECTED' ? 'WARNING' : 'INFO',
          isSimulated: dec.isSimulated,
        });
      }

      if (plan.executionStartedAt) {
        pushUnique(`exec-start:${plan.id}`, {
          id: `ev-exec-start-${plan.id}`,
          timestamp: plan.executionStartedAt.toISOString(),
          stage: 'RECOVERY_EXECUTION_STARTED',
          title: `Recovery Execution Started (${plan.code})`,
          description: `Atomic execution initiated for approved plan ${plan.code}.`,
          actorType: 'SYSTEM',
          actorId: 'recovery-executor',
          entityType: 'RecoveryPlan',
          entityId: plan.id,
          severity: 'INFO',
          isSimulated: plan.isSimulated,
        });
      }

      if (plan.status === 'EXECUTED' && plan.executedAt) {
        pushUnique(`exec-done:${plan.id}`, {
          id: `ev-exec-done-${plan.id}`,
          timestamp: plan.executedAt.toISOString(),
          stage: 'RECOVERY_EXECUTION_COMPLETED',
          title: `Recovery Execution Completed (${plan.code})`,
          description: `Plan ${plan.code} executed successfully.`,
          actorType: 'SYSTEM',
          actorId: 'recovery-executor',
          entityType: 'RecoveryPlan',
          entityId: plan.id,
          severity: 'SUCCESS',
          isSimulated: plan.isSimulated,
        });
      } else if (plan.status === 'FAILED') {
        pushUnique(`exec-fail:${plan.id}`, {
          id: `ev-exec-fail-${plan.id}`,
          timestamp: plan.updatedAt.toISOString(),
          stage: 'RECOVERY_EXECUTION_FAILED',
          title: `Recovery Execution Failed (${plan.code})`,
          description: plan.executionError ?? 'Execution rolled back due to operational error.',
          actorType: 'SYSTEM',
          actorId: 'recovery-executor',
          entityType: 'RecoveryPlan',
          entityId: plan.id,
          severity: 'CRITICAL',
          isSimulated: plan.isSimulated,
        });
      } else if (plan.status === 'EXPIRED') {
        pushUnique(`plan-expired:${plan.id}`, {
          id: `ev-expired-${plan.id}`,
          timestamp: (plan.lastEvaluatedAt ?? plan.updatedAt).toISOString(),
          stage: 'RECOVERY_PLAN_EXPIRED',
          title: `Recovery Plan Expired (${plan.code})`,
          description: plan.replanReason ?? 'Superseded due to operational changes.',
          actorType: 'SYSTEM',
          actorId: 'dynamic-replanning',
          entityType: 'RecoveryPlan',
          entityId: plan.id,
          severity: 'WARNING',
          isSimulated: plan.isSimulated,
        });
      }
    }

    // 7. Passenger Notifications Dispatched (grouped by plan or first sent)
    const sentNotifs = disruption.notifications.filter((n) => n.sentAt);
    if (sentNotifs.length > 0) {
      const firstSent = sentNotifs[0];
      pushUnique(`notifs:${disruption.id}:${firstSent.recoveryPlanId ?? 'none'}`, {
        id: `ev-notif-${firstSent.id}`,
        timestamp: (firstSent.sentAt ?? firstSent.createdAt).toISOString(),
        stage: 'PASSENGER_NOTIFICATIONS_SENT',
        title: `Passenger Notifications Dispatched (${sentNotifs.length})`,
        description: `Dispatched ${sentNotifs.length} passenger notification(s) after recovery execution.`,
        actorType: 'SYSTEM',
        actorId: 'notification-dispatcher',
        entityType: 'Notification',
        entityId: firstSent.id,
        severity: 'SUCCESS',
        isSimulated: true,
      });
    }

    // 8. Operational Changes Detected
    for (const chg of disruption.operationalChanges) {
      pushUnique(`change:${chg.id}`, {
        id: `ev-change-${chg.id}`,
        timestamp: chg.detectedAt.toISOString(),
        stage: 'OPERATIONAL_CHANGES_DETECTED',
        title: `Operational Change: ${chg.changeType.replace(/_/g, ' ')}`,
        description: `${chg.reason} (${chg.previousValue} → ${chg.currentValue})`,
        actorType: 'SYSTEM',
        actorId: 'change-detection-service',
        entityType: 'OperationalChange',
        entityId: chg.id,
        severity: chg.impactLevel === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        isSimulated: chg.isSimulated,
      });
    }

    // 10. Disruption Resolved (only when verified)
    if (disruption.status === 'RESOLVED' && disruption.resolvedAt) {
      pushUnique(`resolved:${disruption.id}`, {
        id: `ev-resolved-${disruption.id}`,
        timestamp: disruption.resolvedAt.toISOString(),
        stage: 'DISRUPTION_RESOLVED',
        title: `Disruption Verified & Resolved (${disruption.code})`,
        description: 'Affected services and assets verified as operational.',
        actorType: 'SYSTEM',
        actorId: 'monitoring-service',
        entityType: 'Disruption',
        entityId: disruption.id,
        severity: 'SUCCESS',
        isSimulated: disruption.isSimulated,
      });
    }

    // Sort chronologically ascending
    events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    return {
      disruptionId: disruption.id,
      disruptionCode: disruption.code,
      events,
      isSimulated: true,
    };
  },
};
