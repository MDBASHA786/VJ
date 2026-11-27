import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { auditService } from './audit.service.js';
import { notificationProviderService, type NotificationChannel } from './notificationProvider.service.js';

export type NotificationTemplateType =
  | 'DISRUPTION_ALERT'
  | 'DELAY_NOTIFICATION'
  | 'CANCELLATION_NOTICE'
  | 'REBOOKING_CONFIRMATION'
  | 'CONNECTION_WARNING'
  | 'SERVICE_RECOVERY_UPDATE'
  | 'VOUCHER_INFORMATION';

function computePriorityScore(params: {
  tier: string;
  specialNeeds: string | null;
  hasConnection: boolean;
}): number {
  let score = 10;
  if (params.tier === 'VIP') score += 40;
  else if (params.tier === 'GOLD') score += 30;
  else if (params.tier === 'SILVER') score += 15;
  if (params.specialNeeds) score += 30;
  if (params.hasConnection) score += 25;
  return score;
}

function maskContact(email: string, phone: string, channel: NotificationChannel): string {
  if (channel === 'SMS') {
    return phone.length > 4 ? `***${phone.slice(-4)}` : '****';
  }
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  return `${user.slice(0, 2)}***@${domain}`;
}

export function renderNotificationTemplate(params: {
  templateType: NotificationTemplateType;
  passengerName: string;
  pnr: string;
  serviceNumber: string;
  origin: string;
  destination: string;
  delayMinutes: number;
  disruptionCode: string;
  disruptionTitle: string;
}): { subject: string; messageBody: string } {
  const route = `${params.origin} -> ${params.destination}`;
  switch (params.templateType) {
    case 'REBOOKING_CONFIRMATION':
      return {
        subject: `Rebooking Confirmed (${params.pnr}) – ${params.serviceNumber}`,
        messageBody: `Dear ${params.passengerName}, your booking ${params.pnr} on ${params.serviceNumber} (${route}) has been rebooked under recovery for ${params.disruptionCode} (${params.disruptionTitle}). Updated delay: ${params.delayMinutes} min.`,
      };
    case 'CONNECTION_WARNING':
      return {
        subject: `Connection Advisory (${params.pnr}) – ${params.serviceNumber}`,
        messageBody: `Dear ${params.passengerName}, your connecting itinerary ${params.pnr} (${params.serviceNumber}, ${route}) is impacted by ${params.disruptionCode} (${params.delayMinutes} min delay). Please check the Passenger Portal for connection assistance.`,
      };
    case 'CANCELLATION_NOTICE':
      return {
        subject: `Service Cancellation Notice (${params.pnr}) – ${params.serviceNumber}`,
        messageBody: `Dear ${params.passengerName}, ${params.serviceNumber} (${route}) is cancelled due to ${params.disruptionTitle}. Rebooking and care options are available for booking ${params.pnr}.`,
      };
    case 'DELAY_NOTIFICATION':
      return {
        subject: `Delay Update (${params.pnr}) – ${params.serviceNumber}`,
        messageBody: `Dear ${params.passengerName}, ${params.serviceNumber} (${route}) is delayed by ${params.delayMinutes} min due to ${params.disruptionCode} (${params.disruptionTitle}).`,
      };
    case 'VOUCHER_INFORMATION':
      return {
        subject: `Care & Meal Voucher Available (${params.pnr})`,
        messageBody: `Dear ${params.passengerName}, a care voucher has been issued for booking ${params.pnr} (${params.serviceNumber}) following ${params.disruptionCode}.`,
      };
    case 'DISRUPTION_ALERT':
      return {
        subject: `Disruption Alert (${params.disruptionCode}) – ${params.serviceNumber}`,
        messageBody: `Dear ${params.passengerName}, ${params.disruptionTitle} is affecting ${params.serviceNumber} (${route}). Booking: ${params.pnr}.`,
      };
    case 'SERVICE_RECOVERY_UPDATE':
    default:
      return {
        subject: `Service Recovery Update (${params.pnr}) – ${params.serviceNumber}`,
        messageBody: `Dear ${params.passengerName}, recovery plan executed for ${params.disruptionCode}. Your booking ${params.pnr} on ${params.serviceNumber} (${route}) has updated status (est. delay ${params.delayMinutes} min).`,
      };
  }
}

export const notificationService = {
  /**
   * Generates notifications for an EXECUTED recovery plan.
   * Never generates before execution succeeds, and deduplicates via idempotencyKey.
   */
  async generateForExecutedPlan(planId: string) {
    const plan = await prisma.recoveryPlan.findUnique({
      where: { id: planId },
      include: {
        disruption: {
          include: {
            impacts: {
              include: {
                flight: { include: { bookings: { include: { passenger: true, connectionBooking: true, nextConnections: true } } } },
                train: { include: { bookings: { include: { passenger: true, connectionBooking: true, nextConnections: true } } } },
              },
            },
          },
        },
      },
    });

    if (!plan) {
      throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${planId} not found`);
    }
    if (plan.status !== 'EXECUTED') {
      throw new AppError(
        400,
        'PLAN_NOT_EXECUTED',
        `Notifications can only be generated after successful recovery execution (current status: ${plan.status}).`
      );
    }

    const created: Array<{ id: string; passengerId: string; channel: string; templateType: string }> = [];
    const skippedDuplicates: string[] = [];

    const existingKeys = new Set(
      (
        await prisma.notification.findMany({
          where: { recoveryPlanId: plan.id },
          select: { idempotencyKey: true },
        })
      ).map((n) => n.idempotencyKey)
    );

    for (const imp of plan.disruption.impacts) {
      const bookings = [...(imp.flight?.bookings ?? []), ...(imp.train?.bookings ?? [])];
      const serviceNumber = imp.flight?.flightNumber ?? imp.train?.trainNumber ?? 'N/A';
      const origin = imp.flight?.origin ?? imp.train?.originStation ?? 'N/A';
      const destination = imp.flight?.destination ?? imp.train?.destStation ?? 'N/A';
      const delayMinutes = imp.flight?.delayMinutes ?? imp.train?.delayMinutes ?? imp.estimatedDelayMin;

      for (const b of bookings) {
        const hasConnection = Boolean(b.connectionBookingId || b.nextConnections.length > 0);
        const templateType: NotificationTemplateType =
          b.status === 'REBOOKED'
            ? 'REBOOKING_CONFIRMATION'
            : b.status === 'CANCELLED'
            ? 'CANCELLATION_NOTICE'
            : hasConnection
            ? 'CONNECTION_WARNING'
            : delayMinutes > 0
            ? 'DELAY_NOTIFICATION'
            : 'SERVICE_RECOVERY_UPDATE';

        const priorityScore = computePriorityScore({
          tier: b.passenger.tier,
          specialNeeds: b.passenger.specialNeeds,
          hasConnection,
        });

        const { subject, messageBody } = renderNotificationTemplate({
          templateType,
          passengerName: b.passenger.fullName,
          pnr: b.pnr,
          serviceNumber,
          origin,
          destination,
          delayMinutes,
          disruptionCode: plan.disruption.code,
          disruptionTitle: plan.disruption.title,
        });

        // Always create IN_APP + passenger's preferred external channel (EMAIL or SMS)
        const channels: NotificationChannel[] = ['IN_APP'];
        const pref = (b.passenger.preferredChannel === 'SMS' ? 'SMS' : 'EMAIL') as NotificationChannel;
        if (!channels.includes(pref)) channels.push(pref);

        for (const channel of channels) {
          const idempotencyKey = `${plan.id}:${b.id}:${templateType}:${channel}`;
          if (existingKeys.has(idempotencyKey)) {
            skippedDuplicates.push(idempotencyKey);
            continue;
          }
          existingKeys.add(idempotencyKey);

          const notif = await prisma.notification.create({
            data: {
              disruptionId: plan.disruptionId,
              recoveryPlanId: plan.id,
              passengerId: b.passengerId,
              bookingId: b.id,
              channel,
              templateType,
              subject,
              messageBody,
              status: 'PENDING',
              idempotencyKey,
              priorityScore,
              isSimulated: channel !== 'IN_APP',
            },
          });
          created.push({ id: notif.id, passengerId: notif.passengerId, channel: notif.channel, templateType });
        }
      }
    }

    await auditService.log({
      disruptionId: plan.disruptionId,
      actorType: 'SYSTEM',
      actorId: 'notification-engine',
      action: 'NOTIFICATIONS_GENERATED',
      entityType: 'RecoveryPlan',
      entityId: plan.id,
      details: { createdCount: created.length, skippedDuplicatesCount: skippedDuplicates.length },
    });

    return { createdCount: created.length, skippedDuplicatesCount: skippedDuplicates.length, notifications: created };
  },

  /**
   * Dispatches PENDING notifications ordered by priorityScore DESC.
   */
  async dispatchPending(params?: {
    disruptionId?: string;
    recoveryPlanId?: string;
    simulateFailureForChannel?: NotificationChannel;
  }) {
    const pending = await prisma.notification.findMany({
      where: {
        status: 'PENDING',
        ...(params?.disruptionId ? { disruptionId: params.disruptionId } : {}),
        ...(params?.recoveryPlanId ? { recoveryPlanId: params.recoveryPlanId } : {}),
      },
      include: { passenger: true },
      orderBy: [{ priorityScore: 'desc' }, { createdAt: 'asc' }],
      take: 200,
    });

    let deliveredCount = 0;
    let failedCount = 0;

    for (const notif of pending) {
      const channel = notif.channel as NotificationChannel;
      const res = await notificationProviderService.send({
        notificationId: notif.id,
        channel,
        recipientMasked: maskContact(notif.passenger.email, notif.passenger.phone, channel),
        subject: notif.subject ?? notif.templateType,
        messageBody: notif.messageBody,
        simulateFailure: params?.simulateFailureForChannel === channel,
      });

      const now = new Date();
      await prisma.notification.update({
        where: { id: notif.id },
        data: {
          status: res.status,
          providerName: res.providerName,
          providerResponseJson: JSON.stringify(res.rawResponse),
          failureReason: res.error,
          sentAt: res.delivered ? now : null,
          deliveredAt: res.status === 'DELIVERED' ? now : null,
          isSimulated: res.isSimulated,
        },
      });

      if (res.delivered) deliveredCount++;
      else failedCount++;
    }

    await auditService.log({
      disruptionId: params?.disruptionId ?? null,
      actorType: 'SYSTEM',
      actorId: 'notification-dispatcher',
      action: 'NOTIFICATIONS_DISPATCHED',
      entityType: 'NotificationBatch',
      entityId: params?.recoveryPlanId ?? params?.disruptionId ?? 'global',
      details: { totalProcessed: pending.length, deliveredCount, failedCount },
    });

    return { totalProcessed: pending.length, deliveredCount, failedCount };
  },

  /**
   * Safely retries a FAILED or RETRY_PENDING notification.
   */
  async retryNotification(notificationId: string, options?: { simulateFailure?: boolean }) {
    const notif = await prisma.notification.findUnique({
      where: { id: notificationId },
      include: { passenger: true },
    });
    if (!notif) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', `Notification ${notificationId} not found`);
    }
    if (!['FAILED', 'RETRY_PENDING'].includes(notif.status)) {
      throw new AppError(400, 'INVALID_RETRY_STATUS', `Notification ${notif.id} is in status ${notif.status} and cannot be retried.`);
    }

    const channel = notif.channel as NotificationChannel;
    const res = await notificationProviderService.send({
      notificationId: notif.id,
      channel,
      recipientMasked: maskContact(notif.passenger.email, notif.passenger.phone, channel),
      subject: notif.subject ?? notif.templateType,
      messageBody: notif.messageBody,
      simulateFailure: options?.simulateFailure,
    });

    const now = new Date();
    const updated = await prisma.notification.update({
      where: { id: notif.id },
      data: {
        status: res.status,
        retryCount: notif.retryCount + 1,
        providerName: res.providerName,
        providerResponseJson: JSON.stringify(res.rawResponse),
        failureReason: res.error,
        sentAt: res.delivered ? now : notif.sentAt,
        deliveredAt: res.status === 'DELIVERED' ? now : notif.deliveredAt,
      },
      include: { passenger: { select: { id: true, fullName: true, tier: true } } },
    });

    await auditService.log({
      disruptionId: notif.disruptionId,
      actorType: 'CONTROLLER',
      actorId: 'controller-1',
      action: res.delivered ? 'NOTIFICATION_RETRY_SUCCEEDED' : 'NOTIFICATION_RETRY_FAILED',
      entityType: 'Notification',
      entityId: notif.id,
      details: { retryCount: updated.retryCount, status: updated.status, error: res.error },
    });

    return updated;
  },
};
