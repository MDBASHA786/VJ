import { prisma } from '../db/prisma.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

export const commandCenterService = {
  async getOverview() {
    const isSim = getIsSimulatedFilter();
    const simWhere = isSim !== undefined ? { isSimulated: isSim } : {};
    const [
      activeDisruptions,
      criticalDisruptions,
      highDisruptions,
      totalFlights,
      delayedFlights,
      cancelledFlights,
      totalTrains,
      delayedTrains,
      cancelledTrains,
      atRiskBookings,
      disruptedBookings,
      rebookedBookings,
      pendingApprovals,
      openWorkOrders,
      faultedAssets,
      degradedAssets,
      recentDisruptions,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.disruption.count({ where: { ...simWhere, status: { not: 'RESOLVED' } } }),
      prisma.disruption.count({ where: { ...simWhere, status: { not: 'RESOLVED' }, severity: 'CRITICAL' } }),
      prisma.disruption.count({ where: { ...simWhere, status: { not: 'RESOLVED' }, severity: 'HIGH' } }),
      prisma.flight.count({ where: simWhere }),
      prisma.flight.count({ where: { ...simWhere, status: 'DELAYED' } }),
      prisma.flight.count({ where: { ...simWhere, status: 'CANCELLED' } }),
      prisma.train.count({ where: simWhere }),
      prisma.train.count({ where: { ...simWhere, status: 'DELAYED' } }),
      prisma.train.count({ where: { ...simWhere, status: 'CANCELLED' } }),
      prisma.booking.count({ where: { ...simWhere, status: 'AT_RISK' } }),
      prisma.booking.count({ where: { ...simWhere, status: 'DISRUPTED' } }),
      prisma.booking.count({ where: { ...simWhere, status: 'REBOOKED' } }),
      prisma.recoveryPlan.count({ where: { ...simWhere, status: 'PENDING_APPROVAL' } }),
      prisma.workOrder.count({ where: { ...simWhere, status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
      prisma.asset.count({ where: { ...simWhere, status: 'FAULTED' } }),
      prisma.asset.count({ where: { ...simWhere, status: 'DEGRADED' } }),
      prisma.disruption.findMany({
        where: { ...simWhere, status: { not: 'RESOLVED' } },
        orderBy: [{ priority: 'asc' }, { detectedAt: 'desc' }],
        take: 5,
        include: { rootAsset: { select: { code: true, type: true } } },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
    ]);

    const avgDelayResult = await prisma.flight.aggregate({
      where: { ...simWhere, delayMinutes: { gt: 0 } },
      _avg: { delayMinutes: true },
    });

    const totalImpactedBookings = atRiskBookings + disruptedBookings + rebookedBookings;
    const recoveryRate =
      totalImpactedBookings > 0
        ? Math.round((rebookedBookings / totalImpactedBookings) * 100)
        : isSim === false
        ? 0
        : 100;

    return {
      isSimulated: isSim ?? true,
      kpis: {
        activeDisruptions,
        criticalDisruptions,
        highDisruptions,
        totalFlights,
        flightsAffected: delayedFlights + cancelledFlights,
        delayedFlights,
        cancelledFlights,
        totalTrains,
        trainsAffected: delayedTrains + cancelledTrains,
        delayedTrains,
        cancelledTrains,
        passengersAtRisk: atRiskBookings + disruptedBookings,
        disruptedBookings,
        rebookedBookings,
        avgDelayMinutes: Math.round(avgDelayResult._avg.delayMinutes ?? 0),
        recoveryRate,
        pendingApprovals,
        openWorkOrders,
        faultedAssets,
        degradedAssets,
      },
      recentDisruptions,
      recentAuditLogs,
    };
  },
};
