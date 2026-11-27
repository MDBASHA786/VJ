import { assetRepository, workOrderRepository } from '../repositories/asset.repository.js';
import { auditService } from './audit.service.js';
import { AppError } from '../middleware/errorHandler.js';

export const assetService = {
  listAssets: (params: { type?: string; status?: string; search?: string; limit: number; offset: number }) =>
    assetRepository.findMany(params),

  async getAsset(id: string) {
    const asset = await assetRepository.findById(id);
    if (!asset) throw new AppError(404, 'ASSET_NOT_FOUND', `Asset ${id} not found`);
    return asset;
  },

  async createAsset(data: Parameters<typeof assetRepository.create>[0]) {
    const created = await assetRepository.create({ ...data, isSimulated: true });
    await auditService.log({
      actorType: 'SYSTEM',
      actorId: 'api-asset',
      action: 'ASSET_CREATED',
      entityType: 'Asset',
      entityId: created.id,
      details: { code: created.code, type: created.type, status: created.status },
    });
    return created;
  },

  async updateAsset(id: string, data: Parameters<typeof assetRepository.update>[1]) {
    const existing = await this.getAsset(id);
    const updated = await assetRepository.update(id, { ...data, lastTelemetryAt: new Date() });
    await auditService.log({
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'ASSET_STATUS_CHANGED',
      entityType: 'Asset',
      entityId: updated.id,
      details: {
        previousStatus: existing.status,
        newStatus: updated.status,
        previousHealth: existing.healthScore,
        newHealth: updated.healthScore,
      },
    });
    return updated;
  },

  listWorkOrders: (params: { status?: string; assetId?: string; limit: number; offset: number }) =>
    workOrderRepository.findMany(params),

  async getWorkOrder(id: string) {
    const wo = await workOrderRepository.findById(id);
    if (!wo) throw new AppError(404, 'WORK_ORDER_NOT_FOUND', `WorkOrder ${id} not found`);
    return wo;
  },

  async createWorkOrder(data: {
    code?: string; disruptionId?: string | null; assetId: string; title: string;
    description: string; priority?: string; status?: string; assignedTeam: string;
    estimatedResolutionAt?: Date;
  }) {
    await this.getAsset(data.assetId);
    const code = data.code ?? `WO-${Math.floor(1000 + Math.random() * 9000)}`;
    const created = await workOrderRepository.create({
      ...data,
      code,
      isSimulated: true,
    });
    await auditService.log({
      disruptionId: created.disruptionId,
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'WORK_ORDER_CREATED',
      entityType: 'WorkOrder',
      entityId: created.id,
      details: { code: created.code, assetId: created.assetId, priority: created.priority },
    });
    return created;
  },

  async updateWorkOrder(id: string, data: Parameters<typeof workOrderRepository.update>[1]) {
    await this.getWorkOrder(id);
    const updated = await workOrderRepository.update(id, data);
    await auditService.log({
      disruptionId: updated.disruptionId,
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: 'WORK_ORDER_UPDATED',
      entityType: 'WorkOrder',
      entityId: updated.id,
      details: data as Record<string, unknown>,
    });
    return updated;
  },
};
