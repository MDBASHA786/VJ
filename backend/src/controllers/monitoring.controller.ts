import type { Request, Response } from 'express';
import { monitoringService } from '../services/monitoring.service.js';
import { changeDetectionService } from '../services/changeDetection.service.js';
import { timelineService } from '../services/timeline.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';
import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';

export const monitoringController = {
  /** GET /monitoring/status */
  async getStatus(_req: Request, res: Response) {
    res.json({ data: monitoringService.getStatus(), isSimulated: true });
  },

  /** GET /monitoring/overview */
  async getOverview(_req: Request, res: Response) {
    const data = await monitoringService.getMonitoringOverview();
    res.json({ data, isSimulated: true });
  },

  /** POST /monitoring/run */
  async runCycle(req: Request, res: Response) {
    const { disruptionId, autoReplan } = req.body as { disruptionId?: string; autoReplan?: boolean };
    const result = await monitoringService.runMonitoringCycle({ disruptionId, autoReplan });
    res.json({ data: result, isSimulated: true });
  },

  /** PATCH /monitoring/config */
  async configure(req: Request, res: Response) {
    const { enabled, intervalMs } = req.body as { enabled?: boolean; intervalMs?: number };
    const status = monitoringService.configure({ enabled, intervalMs });
    res.json({ data: status, isSimulated: true });
  },

  /** GET /monitoring/changes */
  async listChanges(req: Request, res: Response) {
    const q = req.query as Record<string, string | undefined>;
    const result = await changeDetectionService.listChanges({
      disruptionId: q['disruptionId'],
      impactLevel: q['impactLevel'],
      limit: q['limit'] ? Number(q['limit']) : undefined,
    });
    res.json(result);
  },

  /** GET /disruptions/:id/changes */
  async getDisruptionChanges(req: Request, res: Response) {
    const id = req.params['id'] as string;
    const result = await changeDetectionService.detectChangesForDisruption(id);
    res.json({ data: result, isSimulated: true });
  },

  /** GET /disruptions/:id/timeline */
  async getDisruptionTimeline(req: Request, res: Response) {
    const id = req.params['id'] as string;
    const result = await timelineService.getDisruptionTimeline(id);
    res.json({ data: result, isSimulated: true });
  },

  /** POST /disruptions/:id/replan */
  async triggerReplan(req: Request, res: Response) {
    const id = req.params['id'] as string;
    const { force } = (req.body ?? {}) as { force?: boolean };
    const result = await agentOrchestrator.triggerDynamicReplan(id, { force });
    res.json({ data: result, isSimulated: true });
  },

  /** GET /disruptions/:id/recovery-history */
  async getRecoveryHistory(req: Request, res: Response) {
    const id = req.params['id'] as string;
    const disruption = await prisma.disruption.findUnique({
      where: { id },
      select: { id: true, code: true, title: true, status: true, severity: true },
    });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${id} not found`);
    }

    const plans = await prisma.recoveryPlan.findMany({
      where: { disruptionId: id },
      include: {
        options: {
          orderBy: [{ isRecommended: 'desc' }, { confidenceScore: 'desc' }],
        },
        decisions: {
          orderBy: { decidedAt: 'desc' },
        },
      },
      orderBy: { version: 'desc' },
    });

    res.json({
      data: {
        disruption,
        latestPlan: plans[0] ?? null,
        previousPlans: plans.slice(1),
        allPlans: plans,
      },
      isSimulated: true,
    });
  },
};
