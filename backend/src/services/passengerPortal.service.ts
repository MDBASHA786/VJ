import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { auditService } from './audit.service.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

function maskEmail(email: string): string {
  const [u, d] = email.split('@');
  if (!d) return '***';
  return `${u.slice(0, 2)}***@${d}`;
}

export const passengerPortalService = {
  /**
   * Lists affected passengers with operational filters while minimizing exposed PII.
   */
  async listAffectedPassengers(params: {
    filter?: string;
    search?: string;
    tier?: string;
    disruptionId?: string;
  }) {
    const isSim = getIsSimulatedFilter();
    const passengers = await prisma.passenger.findMany({
      where: {
        ...(isSim !== undefined ? { isSimulated: isSim } : {}),
        ...(params.tier ? { tier: params.tier } : {}),
        ...(params.search
          ? {
              OR: [
                { fullName: { contains: params.search } },
                { bookings: { some: { pnr: { contains: params.search } } } },
              ],
            }
          : {}),
      },
      include: {
        bookings: {
          include: {
            flight: true,
            train: true,
            connectionBooking: { select: { id: true, pnr: true, status: true } },
            nextConnections: { select: { id: true, pnr: true, status: true } },
          },
        },
        notifications: {
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ tier: 'asc' }, { fullName: 'asc' }],
      take: 150,
    });

    const mapped = passengers.map((p) => {
      const hasDisrupted = p.bookings.some((b) => b.status === 'DISRUPTED' || b.status === 'AT_RISK' || b.status === 'REBOOKED');
      const isPriority = p.tier === 'VIP' || p.tier === 'GOLD' || Boolean(p.specialNeeds);
      const hasMissedConnection = p.bookings.some(
        (b) => (Boolean(b.connectionBookingId) || b.nextConnections.length > 0) && b.status !== 'CONFIRMED'
      );
      const isRebooked = p.bookings.some((b) => b.status === 'REBOOKED');
      const hasPendingNotif = p.notifications.some((n) => n.status === 'PENDING' || n.status === 'QUEUED');
      const hasFailedNotif = p.notifications.some((n) => n.status === 'FAILED' || n.status === 'RETRY_PENDING');

      return {
        id: p.id,
        fullName: p.fullName,
        contactMasked: maskEmail(p.email),
        tier: p.tier,
        specialNeeds: p.specialNeeds,
        preferredChannel: p.preferredChannel,
        flags: {
          isAffected: hasDisrupted,
          isPriority,
          hasMissedConnection,
          isRebooked,
          hasPendingNotif,
          hasFailedNotif,
        },
        bookings: p.bookings.map((b) => ({
          id: b.id,
          pnr: b.pnr,
          status: b.status,
          seatClass: b.seatClass,
          seatNumber: b.seatNumber,
          rebookedAt: b.rebookedAt,
          originalJourney: b.originalJourneyJson ? JSON.parse(b.originalJourneyJson) : null,
          hasConnection: Boolean(b.connectionBookingId || b.nextConnections.length > 0),
          flight: b.flight
            ? {
                id: b.flight.id,
                flightNumber: b.flight.flightNumber,
                origin: b.flight.origin,
                destination: b.flight.destination,
                status: b.flight.status,
                delayMinutes: b.flight.delayMinutes,
                scheduledDep: b.flight.scheduledDep,
                estimatedDep: b.flight.estimatedDep,
              }
            : null,
          train: b.train
            ? {
                id: b.train.id,
                trainNumber: b.train.trainNumber,
                originStation: b.train.originStation,
                destStation: b.train.destStation,
                status: b.train.status,
                delayMinutes: b.train.delayMinutes,
                scheduledDep: b.train.scheduledDep,
                estimatedDep: b.train.estimatedDep,
              }
            : null,
        })),
        notifications: p.notifications,
      };
    });

    const filtered = mapped.filter((p) => {
      switch (params.filter) {
        case 'affected':
          return p.flags.isAffected;
        case 'priority':
          return p.flags.isPriority;
        case 'missed_connections':
          return p.flags.hasMissedConnection;
        case 'rebooked':
          return p.flags.isRebooked;
        case 'pending_notifications':
          return p.flags.hasPendingNotif;
        case 'failed_notifications':
          return p.flags.hasFailedNotif;
        default:
          return true;
      }
    });

    return { items: filtered, total: filtered.length };
  },

  /**
   * Returns complete journey comparison (original vs updated) and notification history for one passenger.
   */
  async getPassengerJourney(passengerId: string) {
    const passenger = await prisma.passenger.findUnique({
      where: { id: passengerId },
      include: {
        bookings: {
          include: {
            flight: true,
            train: true,
            connectionBooking: true,
            nextConnections: true,
          },
        },
        notifications: {
          include: { disruption: { select: { id: true, code: true, title: true, severity: true, status: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!passenger) {
      throw new AppError(404, 'PASSENGER_NOT_FOUND', `Passenger ${passengerId} not found`);
    }

    return {
      passenger: {
        id: passenger.id,
        fullName: passenger.fullName,
        contactMasked: maskEmail(passenger.email),
        tier: passenger.tier,
        specialNeeds: passenger.specialNeeds,
        preferredChannel: passenger.preferredChannel,
      },
      bookings: passenger.bookings.map((b) => ({
        id: b.id,
        pnr: b.pnr,
        status: b.status,
        seatClass: b.seatClass,
        seatNumber: b.seatNumber,
        rebookedAt: b.rebookedAt,
        originalJourney: b.originalJourneyJson ? JSON.parse(b.originalJourneyJson) : null,
        updatedJourney: b.flight
          ? {
              type: 'FLIGHT',
              serviceNumber: b.flight.flightNumber,
              origin: b.flight.origin,
              destination: b.flight.destination,
              status: b.flight.status,
              delayMinutes: b.flight.delayMinutes,
              scheduledDep: b.flight.scheduledDep,
              estimatedDep: b.flight.estimatedDep,
            }
          : b.train
          ? {
              type: 'TRAIN',
              serviceNumber: b.train.trainNumber,
              origin: b.train.originStation,
              destination: b.train.destStation,
              status: b.train.status,
              delayMinutes: b.train.delayMinutes,
              scheduledDep: b.train.scheduledDep,
              estimatedDep: b.train.estimatedDep,
            }
          : null,
        hasConnection: Boolean(b.connectionBookingId || b.nextConnections.length > 0),
      })),
      notifications: passenger.notifications,
      isSimulated: true,
    };
  },

  /**
   * Secure self-service portal lookup: requires matching PNR + email.
   * Never exposes other passengers' data or allows operational mutations.
   */
  async selfServiceLookup(params: { pnr: string; email: string }) {
    const booking = await prisma.booking.findUnique({
      where: { pnr: params.pnr.trim().toUpperCase() },
      include: {
        passenger: true,
        flight: {
          include: {
            impacts: {
              include: {
                disruption: {
                  include: {
                    recoveryPlans: {
                      where: { status: 'EXECUTED' },
                      orderBy: { executedAt: 'desc' },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
        },
        train: {
          include: {
            impacts: {
              include: {
                disruption: {
                  include: {
                    recoveryPlans: {
                      where: { status: 'EXECUTED' },
                      orderBy: { executedAt: 'desc' },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!booking || booking.passenger.email.toLowerCase() !== params.email.trim().toLowerCase()) {
      throw new AppError(403, 'PASSENGER_ACCESS_DENIED', 'Invalid PNR or email for passenger self-service access.');
    }

    const notifications = await prisma.notification.findMany({
      where: { passengerId: booking.passengerId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });

    const impacts = [...(booking.flight?.impacts ?? []), ...(booking.train?.impacts ?? [])];
    const activeDisruption = impacts[0]?.disruption ?? null;

    return {
      passenger: {
        fullName: booking.passenger.fullName,
        tier: booking.passenger.tier,
        specialNeeds: booking.passenger.specialNeeds,
      },
      booking: {
        pnr: booking.pnr,
        status: booking.status,
        seatClass: booking.seatClass,
        seatNumber: booking.seatNumber,
        rebookedAt: booking.rebookedAt,
        originalJourney: booking.originalJourneyJson ? JSON.parse(booking.originalJourneyJson) : null,
        updatedJourney: booking.flight
          ? {
              type: 'FLIGHT',
              serviceNumber: booking.flight.flightNumber,
              origin: booking.flight.origin,
              destination: booking.flight.destination,
              status: booking.flight.status,
              delayMinutes: booking.flight.delayMinutes,
              estimatedDep: booking.flight.estimatedDep,
              estimatedArr: booking.flight.estimatedArr,
            }
          : booking.train
          ? {
              type: 'TRAIN',
              serviceNumber: booking.train.trainNumber,
              origin: booking.train.originStation,
              destination: booking.train.destStation,
              status: booking.train.status,
              delayMinutes: booking.train.delayMinutes,
              estimatedDep: booking.train.estimatedDep,
              estimatedArr: booking.train.estimatedArr,
            }
          : null,
      },
      disruption: activeDisruption
        ? {
            code: activeDisruption.code,
            title: activeDisruption.title,
            severity: activeDisruption.severity,
            status: activeDisruption.status,
            location: activeDisruption.location,
            recoverySummary: activeDisruption.recoveryPlans[0]?.recommendationSummary ?? null,
          }
        : null,
      notifications: notifications.map((n) => ({
        id: n.id,
        channel: n.channel,
        templateType: n.templateType,
        subject: n.subject,
        messageBody: n.messageBody,
        status: n.status,
        sentAt: n.sentAt,
        acknowledgedAt: n.acknowledgedAt,
        acknowledgementNote: n.acknowledgementNote,
        isSimulated: n.isSimulated,
      })),
      isSimulated: true,
    };
  },

  /**
   * Allows a verified passenger (PNR + email) to acknowledge a notification update.
   */
  async acknowledgeNotification(
    notificationId: string,
    params: { pnr: string; email: string; note?: string }
  ) {
    const booking = await prisma.booking.findUnique({
      where: { pnr: params.pnr.trim().toUpperCase() },
      include: { passenger: true },
    });

    if (!booking || booking.passenger.email.toLowerCase() !== params.email.trim().toLowerCase()) {
      throw new AppError(403, 'PASSENGER_ACCESS_DENIED', 'Invalid PNR or email.');
    }

    const notif = await prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notif || notif.passengerId !== booking.passengerId) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found for this passenger.');
    }

    const updated = await prisma.notification.update({
      where: { id: notif.id },
      data: {
        acknowledgedAt: new Date(),
        acknowledgementNote: params.note ?? 'Acknowledged via Passenger Self-Service Portal',
      },
    });

    await auditService.log({
      disruptionId: notif.disruptionId,
      actorType: 'SYSTEM',
      actorId: booking.passengerId,
      action: 'PASSENGER_ACKNOWLEDGED_UPDATE',
      entityType: 'Notification',
      entityId: notif.id,
      details: { pnr: booking.pnr, note: updated.acknowledgementNote },
    });

    return updated;
  },
};
