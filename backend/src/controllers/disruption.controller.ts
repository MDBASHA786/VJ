import type { Request, Response } from 'express';
import { disruptionService } from '../services/disruption.service.js';
import { disruptionSimulator } from '../simulation/disruptionSimulator.js';
import { impactAnalysisService } from '../services/impactAnalysis.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';
import { recoveryPlanningService } from '../services/recoveryPlanning.service.js';
import { auditService } from '../services/audit.service.js';
import { AppError } from '../middleware/errorHandler.js';
import { PaginationQuerySchema } from '../schemas/index.js';

export const disruptionController = {
  async listScenarios(_req: Request, res: Response) {
    const scenarios = disruptionSimulator.listScenarios();
    res.json({ data: scenarios, total: scenarios.length, isSimulated: true });
  },
  async simulate(req: Request, res: Response) {
    const result = await disruptionSimulator.triggerSimulation(req.body);
    res.status(201).json({ data: result, isSimulated: true });
  },
  async analyze(req: Request, res: Response) {
    const result = await impactAnalysisService.analyzeDisruption(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },
  async getImpact(req: Request, res: Response) {
    const result = await impactAnalysisService.getDisruptionImpact(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },
  async getAffectedServices(req: Request, res: Response) {
    const result = await impactAnalysisService.getDisruptionImpact(String(req.params.id));
    res.json({ data: result.affectedServices, total: result.affectedServices.length, isSimulated: true });
  },
  async getAffectedPassengers(req: Request, res: Response) {
    const result = await impactAnalysisService.getDisruptionImpact(String(req.params.id));
    res.json({ data: result.affectedPassengers, total: result.affectedPassengers.length, isSimulated: true });
  },
  async getAffectedCrew(req: Request, res: Response) {
    const result = await impactAnalysisService.getDisruptionImpact(String(req.params.id));
    res.json({ data: result.affectedCrew, total: result.affectedCrew.length, isSimulated: true });
  },
  async getAffectedAssets(req: Request, res: Response) {
    const result = await impactAnalysisService.getDisruptionImpact(String(req.params.id));
    res.json({
      data: result.affectedAssets,
      workOrders: result.workOrders,
      total: result.affectedAssets.length,
      isSimulated: true,
    });
  },
  async orchestrate(req: Request, res: Response) {
    const result = await agentOrchestrator.orchestrateDisruption(String(req.params.id));
    res.status(201).json({ data: result, isSimulated: true });
  },
  async listAgentRuns(req: Request, res: Response) {
    const result = await disruptionService.listAgentRuns({
      disruptionId: String(req.params.id),
      limit: 100,
      offset: 0,
    });
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async listRecoveryPlans(req: Request, res: Response) {
    const plans = await recoveryPlanningService.listByDisruption(String(req.params.id));
    res.json({ data: plans, total: plans.length, isSimulated: true });
  },
  async replanCheck(req: Request, res: Response) {
    const result = await agentOrchestrator.checkDynamicReplan(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await disruptionService.listDisruptions(q);
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await disruptionService.getDisruption(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await disruptionService.createDisruption(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await disruptionService.updateDisruption(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};

export const recoveryPlanController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await disruptionService.listRecoveryPlans({ status: q.status, limit: q.limit, offset: q.offset });
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await disruptionService.getRecoveryPlan(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await disruptionService.createRecoveryPlan(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await disruptionService.updateRecoveryPlan(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
  async validate(req: Request, res: Response) {
    const result = await recoveryPlanningService.revalidatePlan(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },
  async simulate(req: Request, res: Response) {
    const result = await recoveryPlanningService.resimulatePlan(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },
  async compare(req: Request, res: Response) {
    const result = await recoveryPlanningService.comparePlan(String(req.params.id));
    res.json({ data: result, isSimulated: true });
  },
};

export const notificationController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await disruptionService.listNotifications({ status: q.status, limit: q.limit, offset: q.offset });
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await disruptionService.getNotification(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await disruptionService.createNotification(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
  async update(req: Request, res: Response) {
    const item = await disruptionService.updateNotification(String(req.params.id), req.body);
    res.json({ data: item, isSimulated: true });
  },
};

export const agentRunController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await disruptionService.listAgentRuns({
      disruptionId: q.disruptionId,
      status: q.status,
      limit: q.limit,
      offset: q.offset,
    });
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await disruptionService.getAgentRun(String(req.params.id));
    res.json({ data: item, isSimulated: true });
  },
  async create(req: Request, res: Response) {
    const item = await disruptionService.createAgentRun(req.body);
    res.status(201).json({ data: item, isSimulated: true });
  },
};

export const auditLogController = {
  async list(req: Request, res: Response) {
    const q = PaginationQuerySchema.parse(req.query);
    const result = await auditService.list({ entityType: q.type, limit: q.limit, offset: q.offset });
    res.json({ data: result.items, total: result.total, isSimulated: true });
  },
  async getById(req: Request, res: Response) {
    const item = await auditService.findById(String(req.params.id));
    if (!item) throw new AppError(404, 'AUDIT_LOG_NOT_FOUND', `AuditLog ${req.params.id} not found`);
    res.json({ data: item, isSimulated: true });
  },
};
