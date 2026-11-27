import type { Request, Response } from 'express';
import { passengerPortalService } from '../services/passengerPortal.service.js';
import { notificationService } from '../services/notification.service.js';
import { prisma } from '../db/prisma.js';

// ─── Passenger Portal Controller ────────────────────────────────────────────

export const passengerPortalController = {
  /** GET /passengers/affected?filter=&search=&tier=&disruptionId= */
  async listAffected(req: Request, res: Response) {
    const q = req.query as Record<string, string | undefined>;
    const result = await passengerPortalService.listAffectedPassengers({
      filter: q['filter'],
      search: q['search'],
      tier: q['tier'],
      disruptionId: q['disruptionId'],
    });
    res.json({ ...result, isSimulated: true });
  },

  /** GET /passengers/:id/journey */
  async getJourney(req: Request, res: Response) {
    const result = await passengerPortalService.getPassengerJourney(req.params['id'] as string);
    res.json(result);
  },

  /** POST /passenger-portal/lookup  body: { pnr, email } */
  async selfServiceLookup(req: Request, res: Response) {
    const result = await passengerPortalService.selfServiceLookup(req.body as { pnr: string; email: string });
    res.json(result);
  },

  /** POST /notifications/:id/acknowledge  body: { pnr, email, note? } */
  async acknowledgeNotification(req: Request, res: Response) {
    const result = await passengerPortalService.acknowledgeNotification(
      req.params['id'] as string,
      req.body as { pnr: string; email: string; note?: string }
    );
    res.json({ updated: result, isSimulated: true });
  },
};

// ─── Notification Controller (Step 7) ───────────────────────────────────────

export const step7NotificationController = {
  /** POST /recovery-plans/:id/notifications/generate */
  async generateForPlan(req: Request, res: Response) {
    const result = await notificationService.generateForExecutedPlan(req.params['id'] as string);
    res.json({ ...result, isSimulated: true });
  },

  /** POST /notifications/dispatch  body: { disruptionId?, recoveryPlanId? } */
  async dispatchPending(req: Request, res: Response) {
    const { disruptionId, recoveryPlanId } = req.body as { disruptionId?: string; recoveryPlanId?: string };
    const result = await notificationService.dispatchPending({ disruptionId, recoveryPlanId });
    res.json({ ...result, isSimulated: true });
  },

  /** POST /notifications/:id/retry */
  async retryNotification(req: Request, res: Response) {
    const result = await notificationService.retryNotification(req.params['id'] as string);
    res.json({ notification: result, isSimulated: true });
  },

  /** GET /passengers/:id/notifications */
  async listPassengerNotifications(req: Request, res: Response) {
    const id = req.params['id'] as string;
    const q = req.query as Record<string, string | undefined>;
    const limit = Math.min(Number(q['limit'] ?? '50'), 100);
    const skip = Number(q['offset'] ?? '0');
    const notifications = await prisma.notification.findMany({
      where: { passengerId: id },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip,
    });
    res.json({ data: notifications, total: notifications.length, isSimulated: true });
  },
};
