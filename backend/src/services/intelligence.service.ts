import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { getRelatedLocations } from '../rules/disruptionRules.js';
import { validateRecoveryOption, type StrategyType } from './recoveryValidation.service.js';
import { simulateRecoveryOption } from './recoverySimulation.service.js';
import { weatherService } from './weather.service.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';

// Deterministic emission factors (kg CO2 per passenger-km, clearly documented assumptions)
const EMISSION_FACTORS_KG_PER_PAX_KM = {
  FLIGHT: 0.158,
  RAIL: 0.035,
  BUS: 0.068,
};

export interface RippleNode {
  id: string;
  type: 'DISRUPTION' | 'INFRASTRUCTURE' | 'FLIGHT' | 'TRAIN' | 'CREW' | 'PASSENGER' | 'RECOVERY';
  label: string;
  sublabel: string;
  status: 'DISRUPTED' | 'IMPACTED' | 'RECOVERED' | 'UNRESOLVED' | 'INFO';
  details: Record<string, unknown>;
}

export interface RippleEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  animated: boolean;
  status: 'IMPACTED' | 'RECOVERED';
}

export const intelligenceService = {
  /**
   * Part 1: Live Disruption Ripple Map built strictly from actual DB relationships.
   */
  async getRippleGraph(disruptionId: string) {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        rootAsset: true,
        impacts: {
          include: {
            flight: {
              include: {
                bookings: { include: { passenger: true }, take: 8 },
                crewMembers: { take: 4 },
              },
            },
            train: {
              include: {
                bookings: { include: { passenger: true }, take: 8 },
                crewMembers: { take: 4 },
              },
            },
          },
        },
        recoveryPlans: {
          orderBy: { version: 'desc' },
          take: 1,
          include: { options: true },
        },
      },
    });

    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const latestPlan = disruption.recoveryPlans[0] ?? null;
    const planExecuted = latestPlan?.status === 'EXECUTED';
    const nodes: RippleNode[] = [];
    const edges: RippleEdge[] = [];
    const seenNodes = new Set<string>();

    const addNode = (node: RippleNode) => {
      if (!seenNodes.has(node.id)) {
        seenNodes.add(node.id);
        nodes.push(node);
      }
    };

    const rootNodeId = `disruption-${disruption.id}`;
    addNode({
      id: rootNodeId,
      type: 'DISRUPTION',
      label: `${disruption.code} (${disruption.severity})`,
      sublabel: disruption.title,
      status: disruption.status === 'RESOLVED' ? 'RECOVERED' : 'DISRUPTED',
      details: {
        code: disruption.code,
        category: disruption.category,
        location: disruption.location,
        expectedDurationMin: disruption.expectedDurationMin,
        status: disruption.status,
      },
    });

    let infraNodeId = rootNodeId;
    if (disruption.rootAsset) {
      infraNodeId = `asset-${disruption.rootAsset.id}`;
      const assetRecovered = disruption.rootAsset.status === 'OPERATIONAL';
      addNode({
        id: infraNodeId,
        type: 'INFRASTRUCTURE',
        label: disruption.rootAsset.code,
        sublabel: `${disruption.rootAsset.type} · ${disruption.rootAsset.status} (${disruption.rootAsset.healthScore}%)`,
        status: assetRecovered && planExecuted ? 'RECOVERED' : 'IMPACTED',
        details: {
          name: disruption.rootAsset.name,
          type: disruption.rootAsset.type,
          location: disruption.rootAsset.location,
          healthScore: disruption.rootAsset.healthScore,
          status: disruption.rootAsset.status,
        },
      });
      edges.push({
        id: `e-${rootNodeId}-${infraNodeId}`,
        source: rootNodeId,
        target: infraNodeId,
        label: 'triggers',
        animated: !(assetRecovered && planExecuted),
        status: assetRecovered && planExecuted ? 'RECOVERED' : 'IMPACTED',
      });
    }

    let totalImpacted = 0;
    let totalRecovered = 0;

    for (const imp of disruption.impacts.slice(0, 8)) {
      if (imp.flight) {
        const f = imp.flight;
        const fId = `flight-${f.id}`;
        const fRecovered = planExecuted && !['CANCELLED', 'DELAYED'].includes(f.status);
        totalImpacted++;
        if (fRecovered) totalRecovered++;

        addNode({
          id: fId,
          type: 'FLIGHT',
          label: `${f.flightNumber} (${f.origin}→${f.destination})`,
          sublabel: `${f.status} · +${f.delayMinutes}m`,
          status: fRecovered ? 'RECOVERED' : 'IMPACTED',
          details: {
            airline: f.airline,
            status: f.status,
            delayMinutes: f.delayMinutes,
            passengerCount: f.bookings.length,
          },
        });
        edges.push({
          id: `e-${infraNodeId}-${fId}`,
          source: infraNodeId,
          target: fId,
          label: imp.impactType,
          animated: !fRecovered,
          status: fRecovered ? 'RECOVERED' : 'IMPACTED',
        });

        for (const c of f.crewMembers.slice(0, 2)) {
          const cId = `crew-${c.id}`;
          const cRecovered = planExecuted && c.status !== 'LIMIT_RISK';
          addNode({
            id: cId,
            type: 'CREW',
            label: `${c.name} (${c.role})`,
            sublabel: `${c.status} · ${c.dutyHoursUsed}/${c.maxDutyHours}h`,
            status: cRecovered ? 'RECOVERED' : 'IMPACTED',
            details: { employeeCode: c.employeeCode, role: c.role, dutyHoursUsed: c.dutyHoursUsed, maxDutyHours: c.maxDutyHours },
          });
          edges.push({
            id: `e-${fId}-${cId}`,
            source: fId,
            target: cId,
            label: 'crew',
            animated: !cRecovered,
            status: cRecovered ? 'RECOVERED' : 'IMPACTED',
          });
        }

        if (f.bookings.length > 0) {
          const pGroupId = `pax-flight-${f.id}`;
          const rebooked = f.bookings.filter((b) => b.status === 'REBOOKED').length;
          const pRecovered = planExecuted && rebooked === f.bookings.length;
          addNode({
            id: pGroupId,
            type: 'PASSENGER',
            label: `${f.bookings.length} Passengers (${f.flightNumber})`,
            sublabel: pRecovered ? `All ${rebooked} rebooked` : `${rebooked}/${f.bookings.length} rebooked`,
            status: pRecovered ? 'RECOVERED' : 'UNRESOLVED',
            details: {
              totalShown: f.bookings.length,
              rebooked,
              specialNeeds: f.bookings.filter((b) => Boolean(b.passenger.specialNeeds)).length,
            },
          });
          edges.push({
            id: `e-${fId}-${pGroupId}`,
            source: fId,
            target: pGroupId,
            label: 'affects',
            animated: !pRecovered,
            status: pRecovered ? 'RECOVERED' : 'IMPACTED',
          });
        }
      }

      if (imp.train) {
        const t = imp.train;
        const tId = `train-${t.id}`;
        const tRecovered = planExecuted && !['CANCELLED', 'DELAYED'].includes(t.status);
        totalImpacted++;
        if (tRecovered) totalRecovered++;

        addNode({
          id: tId,
          type: 'TRAIN',
          label: `${t.trainNumber} (${t.originStation}→${t.destStation})`,
          sublabel: `${t.status} · +${t.delayMinutes}m`,
          status: tRecovered ? 'RECOVERED' : 'IMPACTED',
          details: { operator: t.operator, status: t.status, delayMinutes: t.delayMinutes, passengerCount: t.bookings.length },
        });
        edges.push({
          id: `e-${infraNodeId}-${tId}`,
          source: infraNodeId,
          target: tId,
          label: imp.impactType,
          animated: !tRecovered,
          status: tRecovered ? 'RECOVERED' : 'IMPACTED',
        });

        if (t.bookings.length > 0) {
          const pGroupId = `pax-train-${t.id}`;
          const rebooked = t.bookings.filter((b) => b.status === 'REBOOKED').length;
          const pRecovered = planExecuted && rebooked === t.bookings.length;
          addNode({
            id: pGroupId,
            type: 'PASSENGER',
            label: `${t.bookings.length} Rail Pax (${t.trainNumber})`,
            sublabel: pRecovered ? `All ${rebooked} rebooked` : `${rebooked}/${t.bookings.length} rebooked`,
            status: pRecovered ? 'RECOVERED' : 'UNRESOLVED',
            details: { totalShown: t.bookings.length, rebooked },
          });
          edges.push({
            id: `e-${tId}-${pGroupId}`,
            source: tId,
            target: pGroupId,
            label: 'affects',
            animated: !pRecovered,
            status: pRecovered ? 'RECOVERED' : 'IMPACTED',
          });
        }
      }
    }

    if (latestPlan) {
      const recId = `recovery-${latestPlan.id}`;
      addNode({
        id: recId,
        type: 'RECOVERY',
        label: `${latestPlan.code} (${latestPlan.status})`,
        sublabel: planExecuted ? 'Recovery Executed' : 'Awaiting Approval / Execution',
        status: planExecuted ? 'RECOVERED' : 'INFO',
        details: { version: latestPlan.version, status: latestPlan.status, summary: latestPlan.recommendationSummary },
      });
      edges.push({
        id: `e-${rootNodeId}-${recId}`,
        source: rootNodeId,
        target: recId,
        label: 'recovery plan',
        animated: !planExecuted,
        status: planExecuted ? 'RECOVERED' : 'IMPACTED',
      });
    }

    return {
      disruptionId: disruption.id,
      disruptionCode: disruption.code,
      planStatus: latestPlan?.status ?? null,
      summary: { totalNodes: nodes.length, totalEdges: edges.length, totalImpacted, totalRecovered },
      nodes,
      edges,
      isSimulated: disruption.isSimulated,
    };
  },

  /**
   * Part 2: Digital Twin What-If Simulator (purely read-only — never mutates operational DB records).
   */
  async simulateWhatIf(disruptionId: string, params: { durationMin: number; cancelFlightId?: string }) {
    const disruption = await prisma.disruption.findUnique({
      where: { id: disruptionId },
      include: {
        impacts: {
          include: {
            flight: { include: { bookings: { include: { passenger: true } } } },
            train: { include: { bookings: { include: { passenger: true } } } },
          },
        },
      },
    });
    if (!disruption) {
      throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    }

    const durationFactor = Math.max(0.5, params.durationMin / Math.max(30, disruption.expectedDurationMin));
    const relatedLocations = getRelatedLocations(disruption.location);
    const [assets, standbyCrew, altFlights, altTrains] = await Promise.all([
      prisma.asset.findMany({ where: { isSimulated: disruption.isSimulated, location: { in: relatedLocations } } }),
      prisma.crewMember.findMany({ where: { isSimulated: disruption.isSimulated, baseLocation: { in: relatedLocations }, status: 'STANDBY' } }),
      prisma.flight.findMany({ where: { isSimulated: disruption.isSimulated, status: { in: ['SCHEDULED', 'BOARDING'] }, OR: [{ origin: { in: relatedLocations } }, { destination: { in: relatedLocations } }] } }),
      prisma.train.findMany({ where: { isSimulated: disruption.isSimulated, status: { in: ['SCHEDULED', 'RUNNING'] }, OR: [{ originStation: { in: relatedLocations } }, { destStation: { in: relatedLocations } }] } }),
    ]);

    const extraCancelledFlight = params.cancelFlightId
      ? disruption.impacts.find((i) => i.flightId === params.cancelFlightId)?.flight
      : null;

    const baseServices = disruption.impacts.length;
    const simulatedServicesAffected = Math.round(baseServices * Math.min(2.0, 0.75 + durationFactor * 0.25)) + (extraCancelledFlight ? 1 : 0);

    const paxIds = new Set<string>();
    let baseConnections = 0;
    let specialNeeds = 0;
    let totalDelayAcc = 0;
    for (const imp of disruption.impacts) {
      const delay = imp.estimatedDelayMin || 45;
      totalDelayAcc += delay;
      for (const b of imp.flight?.bookings ?? []) {
        paxIds.add(b.passengerId);
        if (b.connectionBookingId) baseConnections++;
        if (b.passenger.specialNeeds) specialNeeds++;
      }
      for (const b of imp.train?.bookings ?? []) {
        paxIds.add(b.passengerId);
        if (b.connectionBookingId) baseConnections++;
        if (b.passenger.specialNeeds) specialNeeds++;
      }
    }

    const avgBaseDelay = baseServices > 0 ? Math.round(totalDelayAcc / baseServices) : 45;
    const simulatedDelayMin = Math.round(avgBaseDelay * durationFactor) + (extraCancelledFlight ? 35 : 0);
    const simulatedPassengers = Math.round(paxIds.size * Math.min(1.8, 0.8 + durationFactor * 0.2));
    const simulatedConnectionFailures = Math.min(
      simulatedPassengers,
      Math.round(baseConnections * durationFactor) + (extraCancelledFlight ? extraCancelledFlight.bookings.length : 0)
    );

    const ctx = {
      affectedFlightsCount: disruption.impacts.filter((i) => Boolean(i.flightId)).length,
      affectedTrainsCount: disruption.impacts.filter((i) => Boolean(i.trainId)).length,
      affectedPassengersCount: simulatedPassengers,
      connectingJourneysCount: simulatedConnectionFailures,
      specialNeedsPassengersCount: specialNeeds,
      crewAtRiskCount: disruption.impacts.reduce((s, i) => s + i.crewAtRisk, 0) + (params.durationMin >= 240 ? 2 : 0),
      standbyCrewAvailableCount: standbyCrew.length,
      operationalSpareAircraftCount: assets.filter((a) => a.type === 'AIRCRAFT' && a.status === 'OPERATIONAL').length,
      operationalSpareTrainsetCount: assets.filter((a) => a.type === 'TRAINSET' && a.status === 'OPERATIONAL').length,
      faultedRunwayOrTrackCount: assets.filter((a) => ['RUNWAY', 'TRACK', 'SIGNAL', 'POWER'].includes(a.type) && a.status === 'FAULTED').length,
      alternativeScheduledServicesCount: altFlights.length + altTrains.length,
      estimatedAlternativeSeatCapacity: altFlights.length * 45 + altTrains.length * 90,
    };

    const strategies: StrategyType[] = ['ASSET_SWAP', 'REROUTE', 'REBOOK_AND_BRIDGE'];
    const simulatedStrategies = strategies.map((st) => {
      const val = validateRecoveryOption({
        strategyType: st,
        disruptionCategory: disruption.category,
        scenarioType: disruption.scenarioType,
        expectedDurationMin: params.durationMin,
        ...ctx,
      });
      const sim = simulateRecoveryOption({
        strategyType: st,
        validationStatus: val.validationStatus,
        expectedDurationMin: params.durationMin,
        ...ctx,
      });
      return {
        strategyType: st,
        validationStatus: val.validationStatus,
        constraints: val.constraints,
        estimatedCost: sim.estimatedCost,
        expectedDelayMinutes: sim.expectedDelayMinutes,
        estimatedRecoveryTimeMin: sim.estimatedRecoveryTimeMin,
        passengersRecoveredCount: sim.passengersRecoveredCount,
        passengersRemainingCount: sim.passengersRemainingCount,
        connectionSuccessRate: sim.connectionSuccessRate,
      };
    });

    const recommended = simulatedStrategies.find((s) => s.validationStatus === 'VALID')
      ?? simulatedStrategies.find((s) => s.validationStatus === 'WARNING')
      ?? simulatedStrategies[0];

    return {
      isSimulatedFuture: true,
      readOnlyNotice: 'Digital Twin simulation only — zero operational records, bookings, or notifications modified.',
      disruptionId: disruption.id,
      disruptionCode: disruption.code,
      input: {
        durationMin: params.durationMin,
        cancelFlightId: params.cancelFlightId ?? null,
        cancelledFlightNumber: extraCancelledFlight?.flightNumber ?? null,
      },
      metrics: {
        estimatedDelayMinutes: simulatedDelayMin,
        affectedServicesCount: simulatedServicesAffected,
        affectedPassengersCount: simulatedPassengers,
        connectionFailuresCount: simulatedConnectionFailures,
        estimatedRecoveryTimeMin: recommended?.estimatedRecoveryTimeMin ?? params.durationMin,
        estimatedTotalCost: recommended?.estimatedCost ?? 0,
      },
      strategies: simulatedStrategies,
    };
  },

  /**
   * Parts 3, 4, 5, 8: AI War Room (4 agents), Fairness Meter, Explainable Confidence, Cost & Carbon Ticker.
   */
  async getPlanIntelligence(planId: string) {
    const plan = await prisma.recoveryPlan.findUnique({
      where: { id: planId },
      include: {
        disruption: {
          include: {
            impacts: {
              include: {
                flight: { include: { bookings: { include: { passenger: true } } } },
                train: { include: { bookings: { include: { passenger: true } } } },
              },
            },
          },
        },
        options: { orderBy: [{ isRecommended: 'desc' }, { confidenceScore: 'desc' }] },
      },
    });
    if (!plan) {
      throw new AppError(404, 'RECOVERY_PLAN_NOT_FOUND', `RecoveryPlan ${planId} not found`);
    }

    // Gather actual passenger categories from DB
    const paxMap = new Map<string, { tier: string; specialNeeds: string | null; hasConnection: boolean }>();
    for (const imp of plan.disruption.impacts) {
      for (const b of [...(imp.flight?.bookings ?? []), ...(imp.train?.bookings ?? [])]) {
        paxMap.set(b.passengerId, {
          tier: b.passenger.tier,
          specialNeeds: b.passenger.specialNeeds,
          hasConnection: Boolean(b.connectionBookingId),
        });
      }
    }
    const totalPax = paxMap.size;
    const priorityPaxCount = Array.from(paxMap.values()).filter(
      (p) => Boolean(p.specialNeeds) || p.tier === 'VIP' || p.tier === 'GOLD'
    ).length;
    const connectingPaxCount = Array.from(paxMap.values()).filter((p) => p.hasConnection).length;

    // Weather freshness & forecast uncertainty from actual WeatherObservation
    const weatherRes = await weatherService.getObservations();
    const locUpper = plan.disruption.location.toUpperCase();
    const matchedWx = weatherRes.observations.find((w) => locUpper === w.locationCode || locUpper.includes(w.locationCode));

    const freshnessScore = !matchedWx ? 0.78 : matchedWx.dataStatus === 'LIVE' ? 0.96 : matchedWx.dataStatus === 'CACHED' ? 0.8 : 0.62;
    const forecastUncertaintyPenalty = matchedWx && matchedWx.riskLevel !== 'LOW' ? 0.12 : 0.04;

    // Enrich options with Fairness Meter & Carbon Footprint
    const enrichedOptions = plan.options.map((opt) => {
      const recoveryRatio = opt.passengersAffectedCount > 0 ? opt.passengersRecoveredCount / opt.passengersAffectedCount : 0;
      const priorityProtected = Math.round(priorityPaxCount * recoveryRatio);
      const stranded = opt.passengersRemainingCount;
      const connPct = Math.round(opt.connectionSuccessRate);
      const fairnessScore =
        opt.validationStatus === 'BLOCKED'
          ? Math.min(35, Math.round(recoveryRatio * 40))
          : Math.min(100, Math.round(recoveryRatio * 55 + (connPct / 100) * 30 + (priorityPaxCount > 0 ? (priorityProtected / priorityPaxCount) * 15 : 15)));

      const fairnessExplanation =
        opt.validationStatus === 'BLOCKED'
          ? 'Option is BLOCKED by deterministic operational rules and cannot protect passengers.'
          : `Protects ${priorityProtected}/${priorityPaxCount} priority/special-needs passengers and maintains ${connPct}% connection feasibility (${stranded} passengers remaining).`;

      // CO2 assumptions: ~550km avg leg
      const paxCountForCo2 = Math.max(1, opt.passengersRecoveredCount || opt.passengersAffectedCount || 50);
      const avgDistKm = 550;
      const modeFactor =
        opt.strategyType === 'REBOOK_AND_BRIDGE'
          ? EMISSION_FACTORS_KG_PER_PAX_KM.RAIL
          : opt.strategyType === 'REROUTE'
            ? EMISSION_FACTORS_KG_PER_PAX_KM.BUS
            : EMISSION_FACTORS_KG_PER_PAX_KM.FLIGHT;
      const estimatedCo2Kg = Math.round(paxCountForCo2 * avgDistKm * modeFactor);
      const baselineFlightCo2Kg = Math.round(paxCountForCo2 * avgDistKm * EMISSION_FACTORS_KG_PER_PAX_KM.FLIGHT);

      // Confidence breakdown
      const slackScore = opt.validationStatus === 'VALID' ? 0.94 : opt.validationStatus === 'WARNING' ? 0.76 : 0.35;
      const weatherScore = Number((1 - forecastUncertaintyPenalty).toFixed(2));
      const overallConf = Number(((freshnessScore * 0.3 + slackScore * 0.45 + weatherScore * 0.25)).toFixed(2));

      return {
        id: opt.id,
        code: opt.code,
        label: opt.label,
        strategyType: opt.strategyType,
        validationStatus: opt.validationStatus,
        estimatedCost: opt.estimatedCost,
        expectedDelayMinutes: opt.expectedDelayMinutes,
        estimatedRecoveryTimeMin: opt.estimatedRecoveryTimeMin,
        passengersRecoveredCount: opt.passengersRecoveredCount,
        passengersRemainingCount: opt.passengersRemainingCount,
        connectionSuccessRate: connPct,
        fairness: {
          score: fairnessScore,
          priorityProtected,
          totalPriorityPassengers: priorityPaxCount,
          connectingPassengers: connectingPaxCount,
          strandedPassengers: stranded,
          connectionSuccessPct: connPct,
          explanation: fairnessExplanation,
        },
        carbon: {
          estimatedCo2Kg,
          baselineFlightCo2Kg,
          co2DeltaKg: estimatedCo2Kg - baselineFlightCo2Kg,
          assumption: `${paxCountForCo2} pax × ${avgDistKm} km avg leg (${modeFactor} kg CO2/pax-km)`,
        },
        confidenceBreakdown: {
          overall: overallConf,
          dataFreshness: freshnessScore,
          constraintSlack: slackScore,
          weatherCertainty: weatherScore,
          weatherDataStatus: matchedWx?.dataStatus ?? 'NOT_MAPPED',
          sourceTimestamp: matchedWx?.observedAt ?? plan.createdAt,
          sensitivityNote:
            plan.disruption.expectedDurationMin >= 150
              ? 'If disruption extends beyond 4 hours, multimodal rail bridge outperforms hold/swap strategies.'
              : 'If disruption extends beyond 3 hours, verify crew FDTL slack before final execution.',
        },
      };
    });

    // Part 3: AI War Room Debate (strictly from actual options — BLOCKED never wins)
    const nonBlocked = enrichedOptions.filter((o) => o.validationStatus !== 'BLOCKED');
    const cheapestValid = [...nonBlocked].sort((a, b) => a.estimatedCost - b.estimatedCost)[0] ?? null;
    const bestPaxValid = [...nonBlocked].sort((a, b) => b.fairness.score - a.fairness.score)[0] ?? null;
    const safestValid = [...nonBlocked].sort((a, b) => {
      if (a.validationStatus === 'VALID' && b.validationStatus !== 'VALID') return -1;
      if (b.validationStatus === 'VALID' && a.validationStatus !== 'VALID') return 1;
      return b.confidenceBreakdown.constraintSlack - a.confidenceBreakdown.constraintSlack;
    })[0] ?? null;

    // Judge selects best valid option balancing safety > fairness > cost
    const judgeWinner = safestValid && bestPaxValid
      ? (safestValid.validationStatus === 'VALID' ? safestValid : bestPaxValid)
      : nonBlocked[0] ?? null;

    const disagreements: string[] = [];
    if (cheapestValid && bestPaxValid && cheapestValid.id !== bestPaxValid.id) {
      disagreements.push(
        `Cost Saver prefers ${cheapestValid.label} (₹${cheapestValid.estimatedCost.toLocaleString('en-IN')}), whereas Passenger Experience prefers ${bestPaxValid.label} (Fairness ${bestPaxValid.fairness.score}/100).`
      );
    }
    const blockedCount = enrichedOptions.filter((o) => o.validationStatus === 'BLOCKED').length;
    if (blockedCount > 0) {
      disagreements.push(
        `Safety & Regulation Agent disqualified ${blockedCount} BLOCKED option(s) from consideration.`
      );
    }

    // Part 8: Cost Ticker Breakdown
    const primaryOpt = judgeWinner ?? enrichedOptions[0];
    const delayCost = Math.round((primaryOpt?.expectedDelayMinutes ?? 60) * Math.max(10, totalPax) * 18);
    const assistanceCost = Math.round(priorityPaxCount * 1200 + (primaryOpt?.passengersRemainingCount ?? 0) * 650);
    const rebookingCost = Math.round((primaryOpt?.passengersRecoveredCount ?? 0) * 450);
    const operationalCost = primaryOpt?.estimatedCost ?? 0;

    return {
      planId: plan.id,
      planCode: plan.code,
      planStatus: plan.status,
      controllerApprovalMandatory: true,
      options: enrichedOptions,
      warRoom: {
        costSaver: cheapestValid
          ? {
              recommendedOptionId: cheapestValid.id,
              recommendedLabel: cheapestValid.label,
              argument: `Lowest valid operational cost at ₹${cheapestValid.estimatedCost.toLocaleString('en-IN')} with ${cheapestValid.estimatedRecoveryTimeMin} min recovery time.`,
            }
          : { recommendedOptionId: null, recommendedLabel: 'None', argument: 'No non-blocked option available.' },
        passengerExperience: bestPaxValid
          ? {
              recommendedOptionId: bestPaxValid.id,
              recommendedLabel: bestPaxValid.label,
              argument: `Highest fairness score (${bestPaxValid.fairness.score}/100), protecting ${bestPaxValid.fairness.priorityProtected}/${bestPaxValid.fairness.totalPriorityPassengers} priority passengers with ${bestPaxValid.fairness.connectionSuccessPct}% connection feasibility.`,
            }
          : { recommendedOptionId: null, recommendedLabel: 'None', argument: 'No non-blocked option available.' },
        safetyRegulation: safestValid
          ? {
              recommendedOptionId: safestValid.id,
              recommendedLabel: safestValid.label,
              argument: `Status ${safestValid.validationStatus} with ${Math.round(safestValid.confidenceBreakdown.constraintSlack * 100)}% operational constraint slack. BLOCKED options excluded.`,
            }
          : { recommendedOptionId: null, recommendedLabel: 'None', argument: 'All options blocked by operational safety rules.' },
        judge: {
          advisoryOnly: true,
          recommendedOptionId: judgeWinner?.id ?? null,
          recommendedLabel: judgeWinner?.label ?? 'Manual Controller Modification Required',
          disagreements,
          rationale: judgeWinner
            ? `Recommends ${judgeWinner.label} (${judgeWinner.validationStatus}) because it satisfies hard safety rules while delivering ${judgeWinner.fairness.score}/100 passenger fairness at ₹${judgeWinner.estimatedCost.toLocaleString('en-IN')}.`
            : 'No valid automated strategy exists; controller intervention required.',
          whyOthersNotSelected: enrichedOptions
            .filter((o) => o.id !== judgeWinner?.id)
            .map((o) => ({
              label: o.label,
              status: o.validationStatus,
              reason:
                o.validationStatus === 'BLOCKED'
                  ? 'Disqualified: violates hard business/safety rules (BLOCKED).'
                  : `Lower combined safety/fairness score (${o.fairness.score}/100, ₹${o.estimatedCost.toLocaleString('en-IN')}).`,
            })),
        },
      },
      costTicker: {
        isEstimated: true,
        delayCost,
        passengerAssistanceCost: assistanceCost,
        rebookingCost,
        operationalRecoveryCost: operationalCost,
        totalEstimatedCost: delayCost + assistanceCost + rebookingCost + operationalCost,
        assumption: 'Estimated INR cost model combining delay minutes, priority care, rebooking fees, and simulated recovery cost.',
      },
    };
  },

  /**
   * Part 6: Predictive Disruption Radar (30–60 min early-warning advisories, never confirmed disruptions).
   */
  async getPredictiveRadar() {
    const isSim = getIsSimulatedFilter();
    const simWhere = isSim !== undefined ? { isSimulated: isSim } : {};
    const [wxData, degradedAssets, activeFlights, activeTrains] = await Promise.all([
      weatherService.getObservations(),
      prisma.asset.findMany({ where: { ...simWhere, status: { in: ['DEGRADED', 'FAULTED'] } }, take: 15 }),
      prisma.flight.findMany({ where: { ...simWhere, status: { in: ['SCHEDULED', 'BOARDING', 'DELAYED'] } }, select: { origin: true, destination: true, flightNumber: true } }),
      prisma.train.findMany({ where: { ...simWhere, status: { in: ['SCHEDULED', 'RUNNING', 'DELAYED'] } }, select: { originStation: true, destStation: true, trainNumber: true } }),
    ]);

    const predictions: Array<{
      id: string;
      location: string;
      predictedRisk: string;
      severity: 'MODERATE' | 'HIGH';
      expectedWindow: string;
      isConfirmedDisruption: false;
      evidence: string[];
      atRiskServices: string[];
    }> = [];

    for (const wx of wxData.observations) {
      if (wx.riskLevel !== 'LOW') {
        const atRisk = [
          ...activeFlights.filter((f) => f.origin === wx.locationCode || f.destination === wx.locationCode).map((f) => f.flightNumber),
          ...activeTrains.filter((t) => t.originStation === wx.locationCode || t.destStation === wx.locationCode).map((t) => t.trainNumber),
        ].slice(0, 6);
        predictions.push({
          id: `radar-wx-${wx.locationCode}`,
          location: wx.locationCode,
          predictedRisk: `Weather-Induced Throughput Risk (${wx.weatherCondition})`,
          severity: wx.riskLevel === 'SEVERE' || wx.riskLevel === 'HIGH' ? 'HIGH' : 'MODERATE',
          expectedWindow: 'Next 30–60 minutes',
          isConfirmedDisruption: false,
          evidence: [`${wx.provider} (${wx.dataStatus}): ${wx.impactExplanation}`],
          atRiskServices: atRisk,
        });
      }
    }

    for (const asset of degradedAssets) {
      const atRisk = [
        ...activeFlights.filter((f) => f.origin === asset.location || f.destination === asset.location).map((f) => f.flightNumber),
        ...activeTrains.filter((t) => t.originStation === asset.location || t.destStation === asset.location).map((t) => t.trainNumber),
      ].slice(0, 5);
      predictions.push({
        id: `radar-asset-${asset.id}`,
        location: asset.location,
        predictedRisk: `${asset.type} Degradation Warning (${asset.code})`,
        severity: asset.healthScore < 50 ? 'HIGH' : 'MODERATE',
        expectedWindow: 'Next 30–60 minutes',
        isConfirmedDisruption: false,
        evidence: [`Asset ${asset.code} health at ${asset.healthScore}% (status: ${asset.status}).`],
        atRiskServices: atRisk,
      });
    }

    return {
      advisoryOnly: true,
      generatedAt: new Date().toISOString(),
      predictions,
      total: predictions.length,
    };
  },

  /**
   * Part 7: Passenger Compensation & Rights Engine (DGCA India + EU261 separated).
   */
  async assessPassengerCompensation(passengerId: string) {
    const passenger = await prisma.passenger.findUnique({
      where: { id: passengerId },
      include: {
        bookings: {
          include: { flight: true, train: true },
        },
      },
    });
    if (!passenger) {
      throw new AppError(404, 'PASSENGER_NOT_FOUND', `Passenger ${passengerId} not found`);
    }

    const assessments = passenger.bookings.map((b) => {
      const origin = b.flight?.origin ?? b.train?.originStation ?? 'BOM';
      const dest = b.flight?.destination ?? b.train?.destStation ?? 'DEL';
      const delayMin = b.flight?.delayMinutes ?? b.train?.delayMinutes ?? 0;
      const cancelled = (b.flight?.status ?? b.train?.status) === 'CANCELLED';
      const isEuUkRoute = ['LHR', 'FRA', 'PAD'].includes(origin) || ['LHR', 'FRA', 'PAD'].includes(dest);

      if (isEuUkRoute) {
        const eligibleMeals = delayMin >= 120 || cancelled;
        const eligibleHotel = delayMin >= 300 || cancelled;
        const eligibleRefundOrRebook = cancelled || delayMin >= 300;
        return {
          bookingId: b.id,
          pnr: b.pnr,
          route: `${origin} → ${dest}`,
          jurisdiction: 'EU261 / UK261',
          ruleVersion: 'EU261-2004-v1',
          requiresHumanReview: true,
          eligibility: {
            meals: eligibleMeals,
            hotel: eligibleHotel,
            refund: eligibleRefundOrRebook,
            rebookingAssistance: delayMin >= 60 || cancelled,
          },
          explanation:
            eligibleMeals || eligibleRefundOrRebook
              ? `EU261/UK261 care-duty threshold met (${delayMin}m delay${cancelled ? ', cancelled' : ''}). Extraordinary circumstances (severe weather) may exempt cash compensation; care & rebooking still apply pending human review.`
              : `Current delay (${delayMin}m) is below EU261 care threshold.`,
        };
      }

      const eligibleMeals = delayMin >= 120 || cancelled;
      const eligibleHotel = delayMin >= 360 || (cancelled && delayMin >= 240);
      const eligibleRefundOrRebook = cancelled || delayMin >= 180;
      return {
        bookingId: b.id,
        pnr: b.pnr,
        route: `${origin} → ${dest}`,
        jurisdiction: 'DGCA (India)',
        ruleVersion: 'DGCA-CAR-S3-M-IV-v1',
        requiresHumanReview: true,
        eligibility: {
          meals: eligibleMeals,
          hotel: eligibleHotel,
          refund: eligibleRefundOrRebook,
          rebookingAssistance: delayMin >= 60 || cancelled,
        },
        explanation:
          eligibleMeals || eligibleRefundOrRebook
            ? `DGCA CAR Section 3 Series M Part IV threshold met (${delayMin}m delay${cancelled ? ', cancelled' : ''}). Subject to controller confirmation.`
            : `Current delay (${delayMin}m) is below DGCA assistance threshold.`,
      };
    });

    return {
      passengerId: passenger.id,
      passengerName: passenger.fullName,
      requiresHumanReview: true,
      assessments,
    };
  },

  /**
   * Part 9: Passenger AI Assistant (strictly authenticated by PNR + email, no cross-passenger leak).
   */
  async askPassengerAssistant(pnr: string, email: string, question: string) {
    const booking = await prisma.booking.findFirst({
      where: {
        pnr: pnr.trim().toUpperCase(),
        passenger: { email: email.trim().toLowerCase() },
      },
      include: {
        passenger: true,
        flight: true,
        train: true,
        notifications: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });
    if (!booking) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'No booking matched that PNR and email address.');
    }

    const comp = await this.assessPassengerCompensation(booking.passengerId);
    const matchingComp = comp.assessments.find((a) => a.pnr === booking.pnr);
    const svc = booking.flight
      ? `${booking.flight.flightNumber} (${booking.flight.origin}→${booking.flight.destination}, ${booking.flight.status}, +${booking.flight.delayMinutes}m)`
      : booking.train
        ? `${booking.train.trainNumber} (${booking.train.originStation}→${booking.train.destStation}, ${booking.train.status}, +${booking.train.delayMinutes}m)`
        : 'Unknown service';

    const q = question.toLowerCase();
    let answer = '';
    if (q.includes('rebook')) {
      answer =
        booking.status === 'REBOOKED'
          ? `Yes — your booking ${booking.pnr} is REBOOKED on ${svc}. Check your latest notification for gate/seat details.`
          : `Your booking ${booking.pnr} is currently in status ${booking.status} on ${svc}. No confirmed rebooking has been finalized yet.`;
    } else if (q.includes('connection')) {
      answer = booking.connectionBookingId
        ? `Your itinerary ${booking.pnr} has a linked connecting booking (${booking.connectionBookingId}). Current service status: ${svc}.`
        : `No downstream connecting booking is linked to ${booking.pnr} (${svc}).`;
    } else if (q.includes('hotel') || q.includes('meal') || q.includes('assist') || q.includes('comp')) {
      const el = matchingComp?.eligibility;
      answer = el
        ? `Under ${matchingComp.jurisdiction} (${matchingComp.ruleVersion}): Meals: ${el.meals ? 'Eligible' : 'Not triggered'}, Hotel: ${el.hotel ? 'Eligible' : 'Not triggered'}, Rebooking/Refund: ${el.rebookingAssistance ? 'Eligible' : 'Not triggered'}. ${matchingComp.explanation}`
        : `Assistance eligibility is currently under review for ${booking.pnr}.`;
    } else {
      answer = `Booking ${booking.pnr} (${booking.status}) is on ${svc}. Latest notifications: ${booking.notifications.length}. Ask about rebooking, connections, hotel, or assistance.`;
    }

    return {
      pnr: booking.pnr,
      passengerName: booking.passenger.fullName,
      bookingStatus: booking.status,
      serviceSummary: svc,
      answer,
      notificationsCount: booking.notifications.length,
      compensationSummary: matchingComp ?? null,
    };
  },

  /**
   * Part 10: Learning from Controller Overrides (transparent pattern analysis, never overrides safety rules).
   */
  async getOverridePatterns() {
    const isSim = getIsSimulatedFilter();
    const decisions = await prisma.controllerDecision.findMany({
      where: isSim !== undefined ? { recoveryPlan: { isSimulated: isSim } } : undefined,
      orderBy: { decidedAt: 'desc' },
      take: 100,
      include: {
        recoveryPlan: {
          include: { disruption: { select: { category: true, severity: true, code: true } } },
        },
      },
    });

    const modifications = decisions.filter((d) => d.decision === 'MODIFY');
    const rejections = decisions.filter((d) => d.decision === 'REJECT');

    const patterns: string[] = [];
    if (rejections.length > 0) {
      patterns.push(
        `Controllers rejected ${rejections.length} recommendation(s) in recent history. Latest rationale: "${rejections[0].rationale}".`
      );
    }
    if (modifications.length > 0) {
      patterns.push(
        `Controllers modified ${modifications.length} option(s) prior to approval. Latest adjustment: "${modifications[0].rationale}".`
      );
    }
    if (patterns.length === 0) {
      patterns.push('No controller overrides or rejections recorded yet; baseline deterministic ranking applies.');
    }

    return {
      totalDecisions: decisions.length,
      modificationsCount: modifications.length,
      rejectionsCount: rejections.length,
      patterns,
      recentOverrides: [...modifications, ...rejections].slice(0, 10).map((d) => ({
        id: d.id,
        decisionType: d.decision,
        controllerName: d.controllerName,
        rationale: d.rationale,
        disruptionCode: d.recoveryPlan.disruption.code,
        decidedAt: d.decidedAt,
      })),
    };
  },

  /**
   * Part 11B: Multi-Modal Rebooking Suggestions (never claims a ticket is booked).
   */
  async getMultimodalAlternatives(disruptionId: string) {
    const disruption = await prisma.disruption.findUnique({ where: { id: disruptionId } });
    if (!disruption) throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    const related = getRelatedLocations(disruption.location);
    const trains = await prisma.train.findMany({
      where: {
        isSimulated: disruption.isSimulated,
        status: { in: ['SCHEDULED', 'RUNNING'] },
        OR: [{ originStation: { in: related } }, { destStation: { in: related } }],
      },
      take: 6,
    });

    const alternatives = trains.map((t) => ({
      id: t.id,
      mode: 'RAIL',
      serviceCode: t.trainNumber,
      route: `${t.originStation} → ${t.destStation}`,
      departureTime: t.scheduledDep,
      arrivalTime: t.scheduledArr,
      estimatedTravelMin: Math.max(30, Math.round((t.scheduledArr.getTime() - t.scheduledDep.getTime()) / 60_000)),
      suitability: 'High capacity intermodal rail bridge',
      bookingStatus: 'SUGGESTED_NOT_BOOKED',
    }));

    return {
      disruptionId: disruption.id,
      note: 'Advisory alternatives only — no external ticketing integration; tickets are not automatically booked.',
      alternatives,
    };
  },

  /**
   * Part 11C: Crew Re-Roster Recommendations (strictly validated against FDTL & location).
   */
  async getCrewRerosterRecommendations(disruptionId: string) {
    const disruption = await prisma.disruption.findUnique({ where: { id: disruptionId } });
    if (!disruption) throw new AppError(404, 'DISRUPTION_NOT_FOUND', `Disruption ${disruptionId} not found`);
    const related = getRelatedLocations(disruption.location);

    const standby = await prisma.crewMember.findMany({
      where: { isSimulated: disruption.isSimulated, baseLocation: { in: related }, status: 'STANDBY' },
      take: 10,
    });

    const recommendations = standby
      .filter((c) => c.dutyHoursUsed + 2 <= c.maxDutyHours)
      .map((c) => ({
        crewId: c.id,
        employeeCode: c.employeeCode,
        name: c.name,
        role: c.role,
        baseLocation: c.baseLocation,
        remainingDutyHours: Number((c.maxDutyHours - c.dutyHoursUsed).toFixed(1)),
        validation: 'VALID_STANDBY',
        feasibilityNote: `Meets ${c.maxDutyHours}h FDTL limit at ${c.baseLocation}.`,
      }));

    return { disruptionId: disruption.id, recommendations };
  },

  /**
   * Part 11D: Simulated Crowd & Queue Density Demonstration (clearly labelled simulated).
   */
  getSimulatedCrowdDensity() {
    return {
      isSimulated: true,
      disclaimer: 'Simulated terminal crowd & queue density data for demonstration only (no live camera feed connected).',
      zones: [
        { zone: 'BOM T2 Check-in Row D', densityPct: 84, status: 'HIGH', suggestedAlternative: 'Redirect economy rebooking to Row F & Mobile Self-Service' },
        { zone: 'BOM Transfer Desk 2', densityPct: 76, status: 'MODERATE', suggestedAlternative: 'Open Priority/Medical Counter 1A' },
        { zone: 'DEL T3 Gate 04 Holding', densityPct: 48, status: 'NORMAL', suggestedAlternative: 'Normal boarding flow' },
        { zone: 'CSMT Main Concourse', densityPct: 68, status: 'MODERATE', suggestedAlternative: 'Use Platform 14–16 Express Concourse' },
      ],
    };
  },
};
