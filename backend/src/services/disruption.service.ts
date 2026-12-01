import {
  disruptionRepository,
  recoveryPlanRepository,
  notificationRepository,
  agentRunRepository,
} from '../repositories/disruption.repository.js';
import { auditService } from './audit.service.js';
import { AppError } from '../middleware/errorHandler.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

export const disruptionService = {
  listDisruptions: (params: { status?: string; severity?: string; category?: string; search?: string; limit: number; offset: number }) =>
    disruptionRepository.findMany(params),

  async getDisruption(id: string) {
    const disruption = await disruptionRepository.findById(id);
    if (!disruption) throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${id} not found`);
    return disruption;
  },

  async createDisruption(data: {
    code?: string; title: string; description: string; category: string;
    severity: string; priority?: number; status?: string; location: string; rootAssetId?: string | null;
  }) {
    const code = data.code ?? `D-${Math.floor(100 + Math.random() * 900)}`;
    const isSim = getIsSimulatedFilter();
    const created = await disruptionRepository.create({
      ...data,
      code,
      isSimulated: isSim !== undefined ? isSim : true,
    });
    await auditService.log({
      disruptionId: created.id,
      actorType: 'SYSTEM',
      actorId: 'disruption-api',
      action: 'DISRUPTION_CREATED',
      entityType: 'Disruption',
      entityId: created.id,
      details: { code: created.code, category: created.category, severity: created.severity, location: created.location },
    });
    return created;
  },

  async updateDisruption(id: string, data: Record<string, unknown>) {
    const existing = await this.getDisruption(id);
    const updated = await disruptionRepository.update(id, data);
    await auditService.log({
      disruptionId: updated.id,
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'DISRUPTION_UPDATED',
      entityType: 'Disruption',
      entityId: updated.id,
      details: { previousStatus: existing.status, updates: data },
    });
    return updated;
  },

  // Recovery Plans (data layer only in Step 3; no AI generation or execution yet)
  listRecoveryPlans: (params: { status?: string; disruptionId?: string; limit: number; offset: number }) =>
    recoveryPlanRepository.findMany(params),

  async getRecoveryPlan(id: string) {
    const plan = await recoveryPlanRepository.findById(id);
    if (!plan) throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${id} not found`);
    return plan;
  },

  async createRecoveryPlan(data: { code?: string; disruptionId: string; version?: number; status?: string }) {
    const disruption = await this.getDisruption(data.disruptionId);
    const code = data.code ?? `RP-${Math.floor(100 + Math.random() * 900)}`;
    const created = await recoveryPlanRepository.create({ ...data, code, isSimulated: disruption.isSimulated });
    await auditService.log({
      disruptionId: created.disruptionId,
      actorType: 'SYSTEM',
      actorId: 'recovery-api',
      action: 'RECOVERY_PLAN_CREATED',
      entityType: 'RecoveryPlan',
      entityId: created.id,
      details: { code: created.code, version: created.version },
    });
    return created;
  },

  async updateRecoveryPlan(id: string, data: Record<string, unknown>) {
    await this.getRecoveryPlan(id);
    const updated = await recoveryPlanRepository.update(id, data);
    await auditService.log({
      disruptionId: updated.disruptionId,
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'RECOVERY_PLAN_UPDATED',
      entityType: 'RecoveryPlan',
      entityId: updated.id,
      details: data,
    });
    return updated;
  },

  // Notifications
  listNotifications: (params: { status?: string; passengerId?: string; limit: number; offset: number }) =>
    notificationRepository.findMany(params),

  async getNotification(id: string) {
    const notification = await notificationRepository.findById(id);
    if (!notification) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', `Notification ${id} not found`);
    return notification;
  },

  async createNotification(data: Parameters<typeof notificationRepository.create>[0]) {
    const created = await notificationRepository.create({ ...data, isSimulated: true });
    await auditService.log({
      disruptionId: created.disruptionId,
      actorType: 'SYSTEM',
      actorId: 'notification-service',
      action: 'NOTIFICATION_CREATED',
      entityType: 'Notification',
      entityId: created.id,
      details: { passengerId: created.passengerId, channel: created.channel, templateType: created.templateType },
    });
    return created;
  },

  async updateNotification(id: string, data: { status: string }) {
    await this.getNotification(id);
    const updated = await notificationRepository.update(id, {
      status: data.status,
      sentAt: data.status === 'SENT' || data.status === 'DELIVERED' ? new Date() : undefined,
    });
    await auditService.log({
      disruptionId: updated.disruptionId,
      actorType: 'SYSTEM',
      actorId: 'notification-service',
      action: 'NOTIFICATION_UPDATED',
      entityType: 'Notification',
      entityId: updated.id,
      details: { status: updated.status },
    });
    return updated;
  },

  // Agent Runs
  listAgentRuns: (params: { disruptionId?: string; status?: string; limit: number; offset: number }) =>
    agentRunRepository.findMany(params),

  async getAgentRun(id: string) {
    const run = await agentRunRepository.findById(id);
    if (!run) throw new AppError(404, 'AGENT_RUN_NOT_FOUND', `AgentRun ${id} not found`);
    return run;
  },

  async createAgentRun(data: Parameters<typeof agentRunRepository.create>[0]) {
    const created = await agentRunRepository.create({ ...data, isSimulated: true });
    await auditService.log({
      disruptionId: created.disruptionId,
      actorType: 'AI_AGENT',
      actorId: created.agentName,
      action: 'AGENT_RUN_RECORDED',
      entityType: 'AgentRun',
      entityId: created.id,
      details: { status: created.status, confidence: created.confidence },
    });
    return created;
  },
};
