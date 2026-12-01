import { prisma } from '../db/prisma.js';
import { auditService } from './audit.service.js';
import { assetIntelligenceService } from './assetIntelligence.service.js';
import {
  evaluateCrewDutyImpact,
  getRelatedLocations,
  type ScenarioType,
} from '../rules/disruptionRules.js';
import { AppError } from '../middleware/errorHandler.js';

export interface ImpactSummary {
  totalAffectedFlights: number;
  totalAffectedTrains: number;
  totalAffectedPassengers: number;
  totalConnectingJourneys: number;
  totalAffectedCrew: number;
  totalAffectedAssets: number;
  criticalPassengerCount: number;
  estimatedDurationMin: number;
  overallImpactSeverity: string;
  analyzedAt: string;
}

export const impactAnalysisService = {
  /**
   * Runs deterministic network impact analysis for a disruption using live DB relationships.
   * Idempotent: replaces existing DisruptionImpact rows for this disruption so re-runs never duplicate records.
   */
  async analyzeDisruption(disruptionId: string) {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: { rootAsset: true },
    });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const scenarioType = (disruption.scenarioType ?? 'INFRASTRUCTURE_FAILURE') as ScenarioType;
    const relatedLocations = getRelatedLocations(disruption.location);
    const rootAssetId = disruption.rootAssetId;

    // 1. Identify impacted Flights
    const impactedFlights = await prisma.flight.findMany({
      where: {
        isSimulated: disruption.isSimulated,
        OR: [
          { origin: { in: relatedLocations } },
          { destination: { in: relatedLocations } },
          ...(rootAssetId ? [{ aircraftAssetId: rootAssetId }, { gateAssetId: rootAssetId }] : []),
        ],
      },
      include: {
        aircraftAsset: true,
        gateAsset: true,
        bookings: {
          include: {
            passenger: true,
            connectionBooking: true,
            nextConnections: true,
          },
        },
        crewMembers: true,
      },
      orderBy: { scheduledDep: 'asc' },
    });

    // 2. Identify impacted Trains
    const impactedTrains = await prisma.train.findMany({
      where: {
        isSimulated: disruption.isSimulated,
        OR: [
          { originStation: { in: relatedLocations } },
          { destStation: { in: relatedLocations } },
          ...(rootAssetId ? [{ trainsetAssetId: rootAssetId }, { trackAssetId: rootAssetId }] : []),
        ],
      },
      include: {
        trainsetAsset: true,
        trackAsset: true,
        bookings: {
          include: {
            passenger: true,
            connectionBooking: true,
            nextConnections: true,
          },
        },
        crewMembers: true,
      },
      orderBy: { scheduledDep: 'asc' },
    });

    // 3. Deduplicate Passengers & calculate Connecting Journeys
    const uniquePassengerIds = new Set<string>();
    const criticalPassengerIds = new Set<string>();
    const connectingBookingIds = new Set<string>();

    const collectBookingStats = (bookings: typeof impactedFlights[number]['bookings']) => {
      for (const b of bookings) {
        uniquePassengerIds.add(b.passengerId);
        const isCritical =
          b.passenger.tier === 'VIP' ||
          b.passenger.tier === 'GOLD' ||
          Boolean(b.passenger.specialNeeds);
        if (isCritical) {
          criticalPassengerIds.add(b.passengerId);
        }
        if (b.connectionBookingId || b.nextConnections.length > 0) {
          connectingBookingIds.add(b.id);
        }
      }
    };

    for (const f of impactedFlights) collectBookingStats(f.bookings);
    for (const t of impactedTrains) collectBookingStats(t.bookings);

    // 4. Evaluate Crew Impact (without auto-reassigning)
    const uniqueCrewIds = new Set<string>();
    let crewRequiringReplacement = 0;

    for (const f of impactedFlights) {
      const delayMin = Math.max(f.delayMinutes, Math.min(disruption.expectedDurationMin, 90));
      for (const c of f.crewMembers) {
        if (!uniqueCrewIds.has(c.id)) {
          uniqueCrewIds.add(c.id);
          const evalCrew = evaluateCrewDutyImpact({
            dutyHoursUsed: c.dutyHoursUsed,
            maxDutyHours: c.maxDutyHours,
            estimatedDelayMin: delayMin,
          });
          if (evalCrew.requiresReplacement) crewRequiringReplacement++;
        }
      }
    }
    for (const t of impactedTrains) {
      const delayMin = Math.max(t.delayMinutes, Math.min(disruption.expectedDurationMin, 75));
      for (const c of t.crewMembers) {
        if (!uniqueCrewIds.has(c.id)) {
          uniqueCrewIds.add(c.id);
          const evalCrew = evaluateCrewDutyImpact({
            dutyHoursUsed: c.dutyHoursUsed,
            maxDutyHours: c.maxDutyHours,
            estimatedDelayMin: delayMin,
          });
          if (evalCrew.requiresReplacement) crewRequiringReplacement++;
        }
      }
    }

    // 5. Asset Intelligence Evaluation (updates condition only when justified, drafts WorkOrder)
    const assetResult = await assetIntelligenceService.evaluateImpactedAssets({
      disruptionId: disruption.id,
      scenarioType,
      location: disruption.location,
      rootAssetId,
      expectedDurationMin: disruption.expectedDurationMin,
      relatedServiceCount: impactedFlights.length + impactedTrains.length,
      isSimulated: disruption.isSimulated,
    });

    // 6. Store DisruptionImpact records idempotently inside a transaction
    const analyzedAt = new Date();
    const summary: ImpactSummary = {
      totalAffectedFlights: impactedFlights.length,
      totalAffectedTrains: impactedTrains.length,
      totalAffectedPassengers: uniquePassengerIds.size,
      totalConnectingJourneys: connectingBookingIds.size,
      totalAffectedCrew: uniqueCrewIds.size,
      totalAffectedAssets: assetResult.evaluatedAssets.length,
      criticalPassengerCount: criticalPassengerIds.size,
      estimatedDurationMin: disruption.expectedDurationMin,
      overallImpactSeverity: disruption.severity,
      analyzedAt: analyzedAt.toISOString(),
    };

    await prisma.$transaction(async (tx) => {
      // Clear previous impacts for this disruption to guarantee zero duplicates on re-run
      await tx.disruptionImpact.deleteMany({ where: { disruptionId: disruption.id } });

      const impactRows: Array<{
        disruptionId: string;
        flightId?: string;
        trainId?: string;
        impactType: string;
        serviceAction: string;
        estimatedDelayMin: number;
        passengersAffected: number;
        connectionsAtRisk: number;
        crewAtRisk: number;
        isSimulated: boolean;
      }> = [];

      for (const f of impactedFlights) {
        const isPrimary =
          f.origin.toUpperCase() === disruption.location.toUpperCase() ||
          f.aircraftAssetId === rootAssetId ||
          f.gateAssetId === rootAssetId;
        const serviceAction =
          f.status === 'CANCELLED'
            ? 'CANCELLED'
            : scenarioType === 'RUNWAY_CLOSURE' && f.destination.toUpperCase() === disruption.location.toUpperCase()
            ? 'REROUTED'
            : 'DELAYED';
        const delayMin = f.delayMinutes > 0 ? f.delayMinutes : Math.min(disruption.expectedDurationMin, isPrimary ? 90 : 45);
        const connRisk = f.bookings.filter((b) => b.connectionBookingId || b.nextConnections.length > 0).length;
        const crewRisk = f.crewMembers.filter((c) =>
          evaluateCrewDutyImpact({ dutyHoursUsed: c.dutyHoursUsed, maxDutyHours: c.maxDutyHours, estimatedDelayMin: delayMin }).dutyViolationRisk
        ).length;

        impactRows.push({
          disruptionId: disruption.id,
          flightId: f.id,
          impactType: isPrimary ? 'PRIMARY' : 'CASCADING',
          serviceAction,
          estimatedDelayMin: delayMin,
          passengersAffected: new Set(f.bookings.map((b) => b.passengerId)).size,
          connectionsAtRisk: connRisk,
          crewAtRisk: crewRisk,
          isSimulated: disruption.isSimulated,
        });
      }

      for (const t of impactedTrains) {
        const isPrimary =
          t.trainsetAssetId === rootAssetId ||
          t.trackAssetId === rootAssetId ||
          relatedLocations.includes(t.originStation.toUpperCase());
        const serviceAction = t.status === 'CANCELLED' ? 'CANCELLED' : 'DELAYED';
        const delayMin = t.delayMinutes > 0 ? t.delayMinutes : Math.min(disruption.expectedDurationMin, isPrimary ? 60 : 30);
        const connRisk = t.bookings.filter((b) => b.connectionBookingId || b.nextConnections.length > 0).length;
        const crewRisk = t.crewMembers.filter((c) =>
          evaluateCrewDutyImpact({ dutyHoursUsed: c.dutyHoursUsed, maxDutyHours: c.maxDutyHours, estimatedDelayMin: delayMin }).dutyViolationRisk
        ).length;

        impactRows.push({
          disruptionId: disruption.id,
          trainId: t.id,
          impactType: isPrimary ? 'PRIMARY' : 'CASCADING',
          serviceAction,
          estimatedDelayMin: delayMin,
          passengersAffected: new Set(t.bookings.map((b) => b.passengerId)).size,
          connectionsAtRisk: connRisk,
          crewAtRisk: crewRisk,
          isSimulated: disruption.isSimulated,
        });
      }

      if (impactRows.length > 0) {
        await tx.disruptionImpact.createMany({ data: impactRows });
      }

      // Advance lifecycle status from DETECTED/TRIAGING -> PLANNING (never EXECUTING/RESOLVED)
      const nextStatus =
        disruption.status === 'DETECTED' || disruption.status === 'TRIAGING'
          ? 'PLANNING'
          : disruption.status;

      await tx.disruption.update({
        where: { id: disruption.id },
        data: {
          status: nextStatus,
          lastAnalyzedAt: analyzedAt,
          impactSummaryJson: JSON.stringify(summary),
        },
      });
    });

    await auditService.log({
      disruptionId: disruption.id,
      actorType: 'SYSTEM',
      actorId: 'impact-analysis-engine',
      action: 'IMPACT_ANALYSIS_COMPLETED',
      entityType: 'Disruption',
      entityId: disruption.id,
      details: {
        ...summary,
        crewRequiringReplacement,
        suggestedWorkOrdersCount: assetResult.suggestedWorkOrders.length,
      },
    });

    return this.getDisruptionImpact(disruption.id);
  },

  /**
   * Returns complete structured impact analysis results for a disruption.
   */
  async getDisruptionImpact(disruptionId: string) {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        rootAsset: true,
        impacts: {
          include: {
            flight: { include: { aircraftAsset: true, gateAsset: true } },
            train: { include: { trainsetAsset: true, trackAsset: true } },
          },
          orderBy: [{ impactType: 'asc' }, { estimatedDelayMin: 'desc' }],
        },
        workOrders: { include: { asset: true }, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const flightIds = disruption.impacts.map((i) => i.flightId).filter((id): id is string => Boolean(id));
    const trainIds = disruption.impacts.map((i) => i.trainId).filter((id): id is string => Boolean(id));

    const bookings =
      flightIds.length > 0 || trainIds.length > 0
        ? await prisma.booking.findMany({
            where: {
              OR: [
                ...(flightIds.length > 0 ? [{ flightId: { in: flightIds } }] : []),
                ...(trainIds.length > 0 ? [{ trainId: { in: trainIds } }] : []),
              ],
            },
            include: {
              passenger: true,
              flight: { select: { id: true, flightNumber: true, origin: true, destination: true } },
              train: { select: { id: true, trainNumber: true, originStation: true, destStation: true } },
              connectionBooking: { select: { id: true, pnr: true } },
              nextConnections: { select: { id: true, pnr: true } },
            },
          })
        : [];

    // Deduplicate passengers
    const passengerMap = new Map<
      string,
      {
        id: string;
        fullName: string;
        tier: string;
        specialNeeds: string | null;
        bookingsCount: number;
        hasConnection: boolean;
        pnrs: string[];
        services: string[];
      }
    >();

    for (const b of bookings) {
      const existing = passengerMap.get(b.passengerId);
      const svcLabel = b.flight?.flightNumber ?? b.train?.trainNumber ?? 'N/A';
      const hasConn = Boolean(b.connectionBookingId || b.nextConnections.length > 0);
      if (!existing) {
        passengerMap.set(b.passengerId, {
          id: b.passenger.id,
          fullName: b.passenger.fullName,
          tier: b.passenger.tier,
          specialNeeds: b.passenger.specialNeeds,
          bookingsCount: 1,
          hasConnection: hasConn,
          pnrs: [b.pnr],
          services: [svcLabel],
        });
      } else {
        existing.bookingsCount += 1;
        existing.hasConnection = existing.hasConnection || hasConn;
        if (!existing.pnrs.includes(b.pnr)) existing.pnrs.push(b.pnr);
        if (!existing.services.includes(svcLabel)) existing.services.push(svcLabel);
      }
    }

    const crewRows =
      flightIds.length > 0 || trainIds.length > 0
        ? await prisma.crewMember.findMany({
            where: {
              OR: [
                ...(flightIds.length > 0 ? [{ assignedFlightId: { in: flightIds } }] : []),
                ...(trainIds.length > 0 ? [{ assignedTrainId: { in: trainIds } }] : []),
              ],
            },
            include: {
              assignedFlight: { select: { id: true, flightNumber: true } },
              assignedTrain: { select: { id: true, trainNumber: true } },
            },
          })
        : [];

    const affectedCrew = crewRows.map((c) => {
      const matchingImpact = disruption.impacts.find(
        (imp) => (c.assignedFlightId && imp.flightId === c.assignedFlightId) || (c.assignedTrainId && imp.trainId === c.assignedTrainId)
      );
      const delayMin = matchingImpact?.estimatedDelayMin ?? 45;
      const evalDuty = evaluateCrewDutyImpact({
        dutyHoursUsed: c.dutyHoursUsed,
        maxDutyHours: c.maxDutyHours,
        estimatedDelayMin: delayMin,
      });
      return {
        ...c,
        assignedService: c.assignedFlight?.flightNumber ?? c.assignedTrain?.trainNumber ?? 'Unassigned',
        ...evalDuty,
      };
    });

    const relatedLocations = getRelatedLocations(disruption.location);
    const affectedAssets = await prisma.asset.findMany({
      where: {
        OR: [
          ...(disruption.rootAssetId ? [{ id: disruption.rootAssetId }] : []),
          { location: { in: relatedLocations } },
        ],
      },
      orderBy: [{ status: 'asc' }, { code: 'asc' }],
    });

    const summary: ImpactSummary = disruption.impactSummaryJson
      ? (JSON.parse(disruption.impactSummaryJson) as ImpactSummary)
      : {
          totalAffectedFlights: flightIds.length,
          totalAffectedTrains: trainIds.length,
          totalAffectedPassengers: passengerMap.size,
          totalConnectingJourneys: bookings.filter((b) => b.connectionBookingId || b.nextConnections.length > 0).length,
          totalAffectedCrew: affectedCrew.length,
          totalAffectedAssets: affectedAssets.length,
          criticalPassengerCount: Array.from(passengerMap.values()).filter(
            (p) => p.tier === 'VIP' || p.tier === 'GOLD' || Boolean(p.specialNeeds)
          ).length,
          estimatedDurationMin: disruption.expectedDurationMin,
          overallImpactSeverity: disruption.severity,
          analyzedAt: (disruption.lastAnalyzedAt ?? disruption.updatedAt).toISOString(),
        };

    return {
      isSimulated: true,
      disruption: {
        id: disruption.id,
        code: disruption.code,
        title: disruption.title,
        description: disruption.description,
        category: disruption.category,
        scenarioType: disruption.scenarioType,
        severity: disruption.severity,
        status: disruption.status,
        location: disruption.location,
        expectedDurationMin: disruption.expectedDurationMin,
        detectedAt: disruption.detectedAt,
        lastAnalyzedAt: disruption.lastAnalyzedAt,
        rootAsset: disruption.rootAsset,
        isSimulated: disruption.isSimulated,
      },
      summary,
      affectedServices: disruption.impacts,
      affectedPassengers: Array.from(passengerMap.values()),
      affectedCrew,
      affectedAssets,
      workOrders: disruption.workOrders,
    };
  },
};
