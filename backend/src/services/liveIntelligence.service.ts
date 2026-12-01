import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { env } from '../config/env.js';
import { getIsSimulatedFilter } from '../middleware/modeContext.js';
import { weatherService, type WeatherForecastSlot } from './weather.service.js';
import { locationProvider, type LocationSearchResult } from './providers/locationProvider.js';
import { aviationWeatherProvider } from './providers/aviationWeatherProvider.js';
import { transportStatusProvider } from './providers/transportStatusProvider.js';
import { impactAnalysisService } from './impactAnalysis.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';
import { validateRecoveryOption, type StrategyType } from './recoveryValidation.service.js';
import { simulateRecoveryOption } from './recoverySimulation.service.js';
import { aiProviderService } from './aiProvider.service.js';
import { getImpactScope } from '../rules/disruptionRules.js';

export type DataTag = 'LIVE DATA' | 'CACHED DATA' | 'STALE DATA' | 'SIMULATED RESULT' | 'USER PROVIDED' | 'AI-GENERATED ANALYSIS' | 'UNAVAILABLE';

export interface ExtractedProblem {
  title: string;
  description: string;
  locationCode: string | null;
  locationName: string | null;
  transportType: 'AIRPORT' | 'RAILWAY' | 'MULTIMODAL';
  category: 'WEATHER' | 'RUNWAY_CLOSURE' | 'SIGNAL_FAILURE' | 'AIRCRAFT_FAULT' | 'CREW_SHORTAGE' | 'POWER_FAILURE' | 'OPERATIONAL';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  expectedDurationMin: number;
  startTime: string;
  affectedServiceCode: string | null;
  additionalConstraints: string[];
  missingInformation: string[];
  assumptions: string[];
  extractionSource: 'AI-GENERATED ANALYSIS' | 'DETERMINISTIC_PARSER';
}

function mapCategoryToScenario(category: ExtractedProblem['category']): string {
  switch (category) {
    case 'RUNWAY_CLOSURE':
      return 'RUNWAY_CLOSURE';
    case 'SIGNAL_FAILURE':
      return 'SIGNAL_FAILURE';
    case 'AIRCRAFT_FAULT':
      return 'AIRCRAFT_FAULT';
    case 'CREW_SHORTAGE':
      return 'CREW_SHORTAGE';
    case 'POWER_FAILURE':
      return 'TRACK_POWER_FAILURE';
    case 'WEATHER':
      return 'SEVERE_WEATHER';
    default:
      return 'OPERATIONAL_DISRUPTION';
  }
}

function deterministicExtractProblem(input: {
  description: string;
  locationCode?: string;
  category?: string;
  startTime?: string;
  expectedDurationMin?: number;
  affectedServiceCode?: string;
  constraints?: string;
}): ExtractedProblem {
  const text = input.description.trim();
  const lower = text.toLowerCase();

  // 1. Detect location
  let matchedLoc: LocationSearchResult | null = input.locationCode
    ? locationProvider.findByCode(input.locationCode)
    : null;

  if (!matchedLoc) {
    const allLocs = locationProvider.listAll();
    matchedLoc =
      allLocs.find(
        (loc) =>
          lower.includes(loc.code.toLowerCase()) ||
          lower.includes(loc.name.toLowerCase()) ||
          (loc.code === 'MAA' && lower.includes('chennai airport')) ||
          (loc.code === 'MAS' && lower.includes('chennai central')) ||
          (loc.code === 'BLR' && (lower.includes('bengaluru airport') || lower.includes('bangalore airport') || lower.includes('kempegowda'))) ||
          (loc.code === 'SBC' && (lower.includes('bengaluru city') || lower.includes('bangalore city'))) ||
          (loc.code === 'BOM' && lower.includes('mumbai airport')) ||
          (loc.code === 'DEL' && lower.includes('delhi airport'))
      ) ?? null;
  }

  // 2. Detect category
  let category: ExtractedProblem['category'] = 'OPERATIONAL';
  if (input.category) {
    const upper = input.category.toUpperCase();
    if (['WEATHER', 'RUNWAY_CLOSURE', 'SIGNAL_FAILURE', 'AIRCRAFT_FAULT', 'CREW_SHORTAGE', 'POWER_FAILURE', 'OPERATIONAL'].includes(upper)) {
      category = upper as ExtractedProblem['category'];
    }
  } else if (lower.includes('runway')) {
    category = 'RUNWAY_CLOSURE';
  } else if (lower.includes('signal')) {
    category = 'SIGNAL_FAILURE';
  } else if (lower.includes('power') || lower.includes('ohe') || lower.includes('overhead')) {
    category = 'POWER_FAILURE';
  } else if (lower.includes('aircraft') || lower.includes('engine') || lower.includes('technical fault') || lower.includes('breakdown')) {
    category = 'AIRCRAFT_FAULT';
  } else if (lower.includes('crew') || lower.includes('pilot') || lower.includes('fdtl') || lower.includes('shortage')) {
    category = 'CREW_SHORTAGE';
  } else if (lower.includes('rain') || lower.includes('storm') || lower.includes('fog') || lower.includes('wind') || lower.includes('weather') || lower.includes('visibility')) {
    category = 'WEATHER';
  }

  // 3. Detect transport type
  let transportType: ExtractedProblem['transportType'] = matchedLoc?.type ?? 'MULTIMODAL';
  if (!matchedLoc) {
    if (lower.includes('train') || lower.includes('rail') || lower.includes('track') || lower.includes('signal')) {
      transportType = 'RAILWAY';
    } else if (lower.includes('flight') || lower.includes('runway') || lower.includes('aircraft') || lower.includes('airport')) {
      transportType = 'AIRPORT';
    }
  }

  // 4. Detect duration in minutes
  let expectedDurationMin = input.expectedDurationMin ?? 120;
  if (!input.expectedDurationMin) {
    const hrMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)/i);
    const minMatch = lower.match(/(\d+)\s*(?:minutes?|mins?)/i);
    if (hrMatch) expectedDurationMin = Math.round(Number(hrMatch[1]) * 60);
    else if (minMatch) expectedDurationMin = Number(minMatch[1]);
    else if (lower.includes('three hours')) expectedDurationMin = 180;
    else if (lower.includes('two hours')) expectedDurationMin = 120;
  }

  // 5. Detect service code (e.g. AI-401, 12009, 6E-204)
  let affectedServiceCode = input.affectedServiceCode?.trim() || null;
  if (!affectedServiceCode) {
    const svcMatch = text.match(/\b([A-Z0-9]{2}-\d{2,4}|\d{5})\b/);
    if (svcMatch) affectedServiceCode = svcMatch[1];
  }

  // 6. Severity
  let severity: ExtractedProblem['severity'] = 'MEDIUM';
  if (category === 'RUNWAY_CLOSURE' || category === 'POWER_FAILURE' || lower.includes('severe') || lower.includes('critical') || expectedDurationMin >= 180) {
    severity = 'HIGH';
  }
  if (category === 'RUNWAY_CLOSURE' && expectedDurationMin >= 180) {
    severity = 'CRITICAL';
  }

  const missingInformation: string[] = [];
  const assumptions: string[] = [];

  if (!matchedLoc) {
    missingInformation.push('Specific airport or railway station code was not identified; please confirm the target location.');
  }
  if (!affectedServiceCode) {
    missingInformation.push('No specific flight or train number provided; impact will be evaluated across hub services where records exist.');
  }
  if (!input.expectedDurationMin && !lower.match(/hour|hr|min/)) {
    assumptions.push(`Assumed default disruption duration of ${expectedDurationMin} minutes because none was specified.`);
  }
  assumptions.push('Passenger and crew impacts are verified only against internal RESQ AI records unless an external operator feed is connected.');

  const titlePrefix = category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const title = matchedLoc ? `${titlePrefix} – ${matchedLoc.code} (${matchedLoc.name})` : `${titlePrefix} – User Reported`;

  const additionalConstraints = input.constraints
    ? input.constraints.split(/[;\n]/).map((s) => s.trim()).filter(Boolean)
    : [];

  return {
    title,
    description: text,
    locationCode: matchedLoc?.code ?? null,
    locationName: matchedLoc?.name ?? null,
    transportType,
    category,
    severity,
    expectedDurationMin,
    startTime: input.startTime || new Date().toISOString(),
    affectedServiceCode,
    additionalConstraints,
    missingInformation,
    assumptions,
    extractionSource: 'DETERMINISTIC_PARSER',
  };
}

export const liveIntelligenceService = {
  searchLocations(query: string, type?: 'AIRPORT' | 'RAILWAY') {
    return locationProvider.search(query, type);
  },

  findNearestLocation(lat: number, lon: number, type?: 'AIRPORT' | 'RAILWAY') {
    return locationProvider.findNearest(lat, lon, type);
  },

  async analyzeLocation(code: string, refresh = true) {
    const loc = locationProvider.findByCode(code);
    if (!loc) {
      throw new AppError(404, `Location ${code} not found in supported airports/stations.`, 'LOCATION_NOT_FOUND');
    }

    // 1. Trigger Open-Meteo weather refresh for this location if requested
    if (refresh) {
      await weatherService.refreshWeather({ force: true, locationCodes: [loc.code] }).catch(() => null);
    }

    const wxBundle = await weatherService.getObservations({ riskOnly: false });
    const observation = wxBundle.observations.find((o) => o.locationCode === loc.code) ?? null;

    const isSim = getIsSimulatedFilter();
    const simWhere = isSim !== undefined ? { isSimulated: isSim } : {};

    // 2. Fetch METAR/TAF for airports + live transport status in parallel
    const [aviationWeather, liveTransport, activeDisruptions, internalFlights, internalTrains] = await Promise.all([
      aviationWeatherProvider.getForLocation(loc.code, loc.type, refresh),
      loc.type === 'AIRPORT'
        ? transportStatusProvider.getLiveFlights(loc.code, refresh)
        : transportStatusProvider.getLiveTrains(loc.code, refresh),
      prisma.disruption.findMany({
        where: {
          ...simWhere,
          location: { contains: loc.code },
          status: { in: ['ACTIVE', 'MITIGATING', 'DETECTED', 'TRIAGING', 'PLANNING', 'PENDING_APPROVAL'] },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      loc.type === 'AIRPORT'
        ? prisma.flight.findMany({
            where: { ...simWhere, OR: [{ origin: loc.code }, { destination: loc.code }] },
            take: 12,
            orderBy: { scheduledDep: 'asc' },
          })
        : Promise.resolve([]),
      loc.type === 'RAILWAY'
        ? prisma.train.findMany({
            where: { ...simWhere, OR: [{ originStation: loc.code }, { destStation: loc.code }] },
            take: 12,
            orderBy: { scheduledDep: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    const forecast: WeatherForecastSlot[] = observation?.forecast ?? [];
    const nearTermRiskSlots = forecast.filter(
      (slot) => slot.precipitationMm >= 2 || slot.windGustsKmh >= 45 || slot.visibilityMeters < 2000 || slot.weatherCode >= 95
    );

    const weatherRiskLevel = observation?.riskLevel ?? 'LOW';
    const dataFreshnessTag: DataTag = !observation
      ? 'UNAVAILABLE'
      : observation.dataStatus === 'LIVE'
      ? 'LIVE DATA'
      : observation.dataStatus === 'CACHED'
      ? 'CACHED DATA'
      : 'STALE DATA';

    // Separate Confirmed Disruptions vs Potential Disruptions vs Actual Delays vs Predicted Delay Risks
    const confirmedDisruptions = activeDisruptions.map((d) => ({
      id: d.id,
      code: d.code,
      title: d.title,
      severity: d.severity,
      status: d.status,
      scenarioType: d.scenarioType,
      sourceTag: 'INTERNAL_DB' as const,
      reportedAt: d.createdAt.toISOString(),
    }));

    const potentialDisruptions: Array<{
      title: string;
      riskLevel: string;
      expectedWindow: string;
      evidence: string;
      note: string;
      sourceTag: DataTag;
    }> = [];

    if (observation && weatherRiskLevel !== 'LOW') {
      const windowStart = nearTermRiskSlots[0]?.time ?? observation.observedAt;
      const windowEnd = nearTermRiskSlots[nearTermRiskSlots.length - 1]?.time ?? 'Next 3 hours';
      potentialDisruptions.push({
        title: `${observation.weatherCondition} risk at ${loc.code}`,
        riskLevel: weatherRiskLevel,
        expectedWindow: `${windowStart} → ${windowEnd}`,
        evidence: observation.impactExplanation,
        note: 'Weather risk is advisory only and does NOT confirm a flight/train delay without operational reports.',
        sourceTag: dataFreshnessTag,
      });
    } else if (nearTermRiskSlots.length > 0) {
      potentialDisruptions.push({
        title: `Forecast weather deterioration at ${loc.code}`,
        riskLevel: 'MODERATE',
        expectedWindow: `${nearTermRiskSlots[0].time} → ${nearTermRiskSlots[nearTermRiskSlots.length - 1].time}`,
        evidence: `${nearTermRiskSlots.length} upcoming hourly slots show elevated rain, wind gusts, or reduced visibility.`,
        note: 'Forecast risk only — no confirmed service delay.',
        sourceTag: dataFreshnessTag,
      });
    }

    const actualReportedDelays = [
      ...liveTransport.flights
        .filter((f) => f.delayMinutes > 0 || f.status === 'DELAYED' || f.status === 'CANCELLED')
        .map((f) => ({
          serviceCode: f.flightNumber,
          operator: f.airline,
          status: f.status,
          delayMinutes: f.delayMinutes,
          sourceTag: liveTransport.providerStatus === 'LIVE' ? ('LIVE DATA' as const) : ('CACHED DATA' as const),
          provider: liveTransport.providerName,
        })),
      ...liveTransport.trains
        .filter((t) => t.delayMinutes > 0 || t.runningStatus === 'DELAYED' || t.runningStatus === 'CANCELLED')
        .map((t) => ({
          serviceCode: t.trainNumber,
          operator: t.trainName,
          status: t.runningStatus,
          delayMinutes: t.delayMinutes,
          sourceTag: liveTransport.providerStatus === 'LIVE' ? ('LIVE DATA' as const) : ('CACHED DATA' as const),
          provider: liveTransport.providerName,
        })),
    ];

    const predictedDelayRisks =
      weatherRiskLevel === 'LOW'
        ? []
        : [
            {
              scope: loc.type === 'AIRPORT' ? `Departures/Arrivals at ${loc.code}` : `Rail corridor at ${loc.code}`,
              estimatedDelayBandMin: weatherRiskLevel === 'SEVERE' ? '45–120 min' : weatherRiskLevel === 'HIGH' ? '25–60 min' : '10–25 min',
              confidenceNote: 'Estimated by RESQ AI weather-impact rules; not an airline/railway confirmed delay.',
              sourceTag: 'AI-GENERATED ANALYSIS' as const,
            },
          ];

    const recommendedActions: string[] = [];
    if (weatherRiskLevel === 'HIGH' || weatherRiskLevel === 'SEVERE') {
      recommendedActions.push(`Run RESQ AI Impact & Recovery Orchestration for ${loc.code} to pre-stage standby crew/assets.`);
      recommendedActions.push('Monitor hourly Open-Meteo precipitation, wind gusts, and visibility thresholds.');
    } else if (confirmedDisruptions.length > 0) {
      recommendedActions.push(`Review active disruption ${confirmedDisruptions[0].code} in Recovery Planning & Controller Approval.`);
    } else {
      recommendedActions.push(`Conditions at ${loc.code} are currently nominal; continue automated monitoring.`);
    }
    if (liveTransport.providerStatus === 'UNCONFIGURED') {
      recommendedActions.push(
        `Connect ${loc.type === 'AIRPORT' ? 'FLIGHT_STATUS_API_KEY' : 'RAILWAY_STATUS_API_KEY'} in backend .env to enable live carrier schedule & delay feeds.`
      );
    }

    const missingInformation: string[] = [];
    if (liveTransport.providerStatus === 'UNCONFIGURED') {
      missingInformation.push(liveTransport.requiredConfig ?? 'External live transport provider not configured.');
    }
    if (internalFlights.length === 0 && internalTrains.length === 0) {
      missingInformation.push(`No internal operator schedule/passenger records seeded for ${loc.code}; passenger and crew counts cannot be verified without operator records.`);
    }

    return {
      selectedLocation: loc,
      currentWeather: observation
        ? {
            temperatureC: observation.temperatureC,
            relativeHumidityPct: observation.relativeHumidityPct,
            precipitationMm: observation.precipitationMm,
            rainMm: observation.rainMm,
            windSpeedKmh: observation.windSpeedKmh,
            windGustsKmh: observation.windGustsKmh,
            windDirectionDeg: observation.windDirectionDeg,
            visibilityMeters: observation.visibilityMeters,
            cloudCoverPct: observation.cloudCoverPct,
            weatherCondition: observation.weatherCondition,
            observedAt: observation.observedAt,
            dataStatus: observation.dataStatus,
            dataTag: dataFreshnessTag,
            forecast: forecast.slice(0, 12),
          }
        : null,
      weatherRisk: {
        riskLevel: weatherRiskLevel,
        hazardTypes: observation?.hazardTypes ?? [],
        impactExplanation: observation?.impactExplanation ?? 'Weather observation unavailable.',
        expectedWindow:
          nearTermRiskSlots.length > 0
            ? `${nearTermRiskSlots[0].time} → ${nearTermRiskSlots[nearTermRiskSlots.length - 1].time}`
            : 'No elevated near-term weather risk window',
      },
      aviationWeather,
      transportStatus: {
        liveProvider: liveTransport,
        internalSimulatedServices: {
          sourceTag: 'SIMULATED RESULT' as const,
          note: 'Internal RESQ AI operational database records (clearly separated from live carrier feeds).',
          flights: internalFlights.map((f) => ({
            id: f.id,
            flightNumber: f.flightNumber,
            airline: f.airline,
            origin: f.origin,
            destination: f.destination,
            status: f.status,
            delayMinutes: f.delayMinutes,
          })),
          trains: internalTrains.map((t) => ({
            id: t.id,
            trainNumber: t.trainNumber,
            trainName: `${t.operator} (${t.line})`,
            origin: t.originStation,
            destination: t.destStation,
            status: t.status,
            delayMinutes: t.delayMinutes,
          })),
        },
      },
      confirmedDisruptions,
      potentialDisruptions,
      actualReportedDelays,
      predictedDelayRisks,
      impactSummary: {
        internalServicesCount: internalFlights.length + internalTrains.length,
        activeDisruptionsCount: confirmedDisruptions.length,
        hasOperatorRecords: internalFlights.length + internalTrains.length > 0,
        missingInformation,
      },
      recommendedActions,
      dataSources: [
        {
          name: 'Open-Meteo Weather & Forecast',
          status: dataFreshnessTag,
          timestamp: observation?.observedAt ?? null,
        },
        ...(loc.type === 'AIRPORT'
          ? [
              {
                name: aviationWeather.provider,
                status: aviationWeather.dataStatus === 'LIVE' ? 'LIVE DATA' : aviationWeather.dataStatus === 'CACHED' ? 'CACHED DATA' : 'UNAVAILABLE',
                timestamp: aviationWeather.observedAt,
              },
            ]
          : []),
        {
          name: liveTransport.providerName,
          status: liveTransport.providerStatus,
          timestamp: liveTransport.fetchedAt,
        },
      ],
    };
  },

  async extractProblemFromText(input: {
    description: string;
    locationCode?: string;
    category?: string;
    startTime?: string;
    expectedDurationMin?: number;
    affectedServiceCode?: string;
    constraints?: string;
  }): Promise<ExtractedProblem> {
    const base = deterministicExtractProblem(input);

    // If Gemini is configured, optionally refine title/assumptions while keeping deterministic validation
    if (env.geminiApiKey && env.aiProvider !== 'deterministic') {
      const advisory = await aiProviderService.generateAdvisory({
        agentName: 'Disruption Intake Extractor',
        facts: { userDescription: input.description, parsed: base },
        deterministicFallback: {
          summary: base.title,
          explanation: base.description,
          keyInsights: base.assumptions.length > 0 ? base.assumptions : ['Structured from user description.'],
        },
      });
      if (advisory.executionMode === 'AI_ENHANCED') {
        return {
          ...base,
          title: advisory.advisory.summary.slice(0, 120),
          extractionSource: 'AI-GENERATED ANALYSIS',
        };
      }
    }

    return base;
  },

  /**
   * Read-only user-driven what-if recovery simulation.
   * Never modifies operational records or sends notifications.
   */
  async simulateUserProblem(input: {
    title: string;
    locationCode?: string | null;
    category: ExtractedProblem['category'];
    expectedDurationMin: number;
    affectedServiceCode?: string | null;
    whatIf?: {
      stormExtensionMin?: number;
      cancelService?: boolean;
      useAlternativeAsset?: boolean;
      rerouteTrain?: boolean;
      rebookPassengers?: boolean;
    };
  }) {
    const loc = input.locationCode ? locationProvider.findByCode(input.locationCode) : null;
    const effectiveDuration = Math.max(15, input.expectedDurationMin + (input.whatIf?.stormExtensionMin ?? 0));

    const isSim = getIsSimulatedFilter();
    const simWhere = isSim !== undefined ? { isSimulated: isSim } : {};
    const scenarioType = mapCategoryToScenario(input.category);
    const scope = loc
      ? getImpactScope({ location: loc.code, scenarioType, category: input.category })
      : null;
    const svcCode = input.affectedServiceCode?.trim().toUpperCase() || null;

    // Check real DB services scoped by service code / modality / location / duration window
    const [rawFlights, rawTrains, spareAssets] = await Promise.all([
      loc && (!scope || scope.includeFlights)
        ? prisma.flight.findMany({
            where: {
              ...simWhere,
              ...(svcCode
                ? { flightNumber: svcCode }
                : {
                    OR: [
                      { origin: { in: scope?.airLocations ?? [loc.code] } },
                      { destination: { in: scope?.airLocations ?? [loc.code] } },
                    ],
                  }),
            },
            include: { _count: { select: { bookings: true, crewMembers: true } } },
            orderBy: { scheduledDep: 'asc' },
            take: 16,
          })
        : Promise.resolve([]),
      loc && (!scope || scope.includeTrains)
        ? prisma.train.findMany({
            where: {
              ...simWhere,
              ...(svcCode
                ? { trainNumber: svcCode }
                : {
                    OR: [
                      { originStation: { in: scope?.railLocations ?? [loc.code] } },
                      { destStation: { in: scope?.railLocations ?? [loc.code] } },
                    ],
                  }),
            },
            include: { _count: { select: { bookings: true, crewMembers: true } } },
            orderBy: { scheduledDep: 'asc' },
            take: 16,
          })
        : Promise.resolve([]),
      prisma.asset.findMany({ where: { ...simWhere, status: 'OPERATIONAL' }, take: 8 }),
    ]);

    const sliceByDuration = <T extends { scheduledDep: Date; status: string }>(rows: T[]) => {
      if (svcCode || rows.length <= 1) return rows;
      const anchor = (rows.find((r) => r.status === 'DELAYED' || r.status === 'CANCELLED') ?? rows[0]).scheduledDep.getTime();
      const cutoff = anchor + effectiveDuration * 60_000;
      const filtered = rows.filter((r) => r.scheduledDep.getTime() <= cutoff);
      return filtered.length > 0 ? filtered : [rows[0]];
    };

    const flights = sliceByDuration(rawFlights);
    const trains = sliceByDuration(rawTrains);

    const affectedFlightsCount = flights.length;
    const affectedTrainsCount = trains.length;
    const affectedPassengersCount =
      flights.reduce((sum, f) => sum + f._count.bookings, 0) +
      trains.reduce((sum, t) => sum + t._count.bookings, 0);
    const crewCount =
      flights.reduce((sum, f) => sum + f._count.crewMembers, 0) +
      trains.reduce((sum, t) => sum + t._count.crewMembers, 0);
    const passengerImpactKnown = affectedPassengersCount > 0;
    const crewImpactKnown = crewCount > 0;

    const strategies: Array<{ type: StrategyType; label: string }> = [
      { type: 'ASSET_SWAP', label: input.whatIf?.useAlternativeAsset ? 'Alternative Asset / Standby Swap (Selected)' : 'Standby Asset / Crew Swap' },
      { type: 'REROUTE', label: input.whatIf?.rerouteTrain ? 'Corridor Reroute / Diversion (Selected)' : 'Corridor Reroute / Diversion' },
      { type: 'HOLD_FOR_CONNECTIONS', label: 'Protected Connection Hold' },
      { type: 'REBOOK_AND_BRIDGE', label: input.whatIf?.rebookPassengers || input.whatIf?.cancelService ? 'Cancel & Rebook / Multimodal Bridge (Selected)' : 'Rebook & Multimodal Bridge' },
    ];

    const spareAircraftCount = input.whatIf?.useAlternativeAsset
      ? Math.max(1, spareAssets.filter((a) => a.type === 'AIRCRAFT').length)
      : spareAssets.filter((a) => a.type === 'AIRCRAFT').length;
    const spareTrainsetCount = spareAssets.filter((a) => a.type === 'TRAINSET').length;
    const altServicesCount = Math.max(1, flights.length + trains.length);
    const altSeatCapacity = Math.max(120, altServicesCount * 140);

    const options = strategies.map((s) => {
      const validation = validateRecoveryOption({
        strategyType: s.type,
        disruptionCategory: input.category,
        scenarioType,
        expectedDurationMin: effectiveDuration,
        affectedFlightsCount,
        affectedTrainsCount,
        affectedPassengersCount,
        connectingJourneysCount: 0,
        specialNeedsPassengersCount: 0,
        crewAtRiskCount: Math.max(0, crewCount),
        standbyCrewAvailableCount: 2,
        operationalSpareAircraftCount: spareAircraftCount,
        operationalSpareTrainsetCount: spareTrainsetCount,
        faultedRunwayOrTrackCount: input.category === 'RUNWAY_CLOSURE' || input.category === 'POWER_FAILURE' ? 1 : 0,
        alternativeScheduledServicesCount: altServicesCount,
        estimatedAlternativeSeatCapacity: altSeatCapacity,
      });

      const sim = simulateRecoveryOption({
        strategyType: s.type,
        validationStatus: validation.validationStatus,
        expectedDurationMin: effectiveDuration,
        affectedFlightsCount,
        affectedTrainsCount,
        affectedPassengersCount,
        connectingJourneysCount: 0,
        crewAtRiskCount: Math.max(0, crewCount),
        standbyCrewAvailableCount: 2,
        operationalSpareAircraftCount: spareAircraftCount,
        operationalSpareTrainsetCount: spareTrainsetCount,
        estimatedAlternativeSeatCapacity: altSeatCapacity,
      });

      return {
        strategyType: s.type,
        label: s.label,
        validationStatus: validation.validationStatus,
        constraints: validation.constraints,
        estimatedCost: sim.estimatedCost,
        expectedDelayMinutes: sim.expectedDelayMinutes,
        estimatedRecoveryTimeMin: sim.estimatedRecoveryTimeMin,
        passengersRecoveredCount: sim.passengersRecoveredCount,
        passengersRemainingCount: sim.passengersRemainingCount,
        advantages: [`Recovery rate ${sim.simulationDetails.recoveryRatePct}%`, sim.crewImpactSummary],
        disadvantages: validation.constraints.length > 0 ? validation.constraints : ['Requires human controller approval before execution.'],
        isExecutable: validation.validationStatus !== 'BLOCKED',
      };
    });

    return {
      isSimulated: true,
      sourceTag: 'SIMULATED RESULT' as const,
      dbMutated: false,
      notificationsSent: false,
      assumptions: {
        locationCode: loc?.code ?? null,
        effectiveDurationMin: effectiveDuration,
        hasOperatorRecords: flights.length + trains.length > 0,
        passengerImpactKnown,
        crewImpactKnown,
        passengerImpactLabel: passengerImpactKnown ? `${affectedPassengersCount} known` : 'UNKNOWN (No passenger records uploaded)',
        crewImpactLabel: crewImpactKnown ? `${crewCount} crew records available` : 'UNKNOWN (No crew records uploaded)',
        affectedServicesEvaluated: affectedFlightsCount + affectedTrainsCount,
        affectedPassengersEvaluated: affectedPassengersCount,
        whatIfApplied: input.whatIf ?? {},
      },
      options,
    };
  },

  /**
   * Creates a USER_PROVIDED disruption record and runs the existing Impact Analysis + 6-Agent Pipeline.
   * Does NOT auto-approve or auto-execute any recovery plan.
   */
  async createAndAnalyzeUserDisruption(input: {
    title: string;
    description: string;
    locationCode: string;
    category: ExtractedProblem['category'];
    severity: ExtractedProblem['severity'];
    expectedDurationMin: number;
    affectedServiceCode?: string | null;
  }) {
    const loc = locationProvider.findByCode(input.locationCode);
    if (!loc) {
      throw new AppError(404, `Location ${input.locationCode} not found.`, 'LOCATION_NOT_FOUND');
    }

    const code = `USR-${Date.now().toString().slice(-5)}`;
    const dbCategory =
      input.category === 'WEATHER'
        ? 'WEATHER'
        : input.category === 'CREW_SHORTAGE'
        ? 'CREW'
        : 'INFRASTRUCTURE';

    const isSim = getIsSimulatedFilter();
    const isSimulatedFlag = isSim === true;

    let rootAssetId: string | null = null;
    if (input.affectedServiceCode) {
      const refCode = input.affectedServiceCode.trim().toUpperCase();
      const [matchedAsset, matchedFlight, matchedTrain] = await Promise.all([
        prisma.asset.findFirst({ where: { code: refCode, isSimulated: isSimulatedFlag } }),
        prisma.flight.findFirst({ where: { flightNumber: refCode, isSimulated: isSimulatedFlag } }),
        prisma.train.findFirst({ where: { trainNumber: refCode, isSimulated: isSimulatedFlag } }),
      ]);
      rootAssetId = matchedAsset?.id ?? matchedFlight?.aircraftAssetId ?? matchedTrain?.trainsetAssetId ?? null;
    }

    const disruption = await prisma.disruption.create({
      data: {
        code,
        title: input.title,
        description: `[USER PROVIDED] ${input.description}`,
        category: dbCategory,
        severity: input.severity,
        status: 'DETECTED',
        location: loc.code,
        scenarioType: mapCategoryToScenario(input.category),
        expectedDurationMin: input.expectedDurationMin,
        rootAssetId,
        isSimulated: isSimulatedFlag,
      },
    });

    const impact = await impactAnalysisService.analyzeDisruption(disruption.id);
    const plan = await agentOrchestrator.orchestrateDisruption(disruption.id);

    return {
      sourceTag: 'USER PROVIDED' as const,
      disruption,
      impact,
      recoveryPlan: plan.recoveryPlan,
      controllerApprovalMandatory: true,
    };
  },

  getProvidersHealth() {
    const wx = weatherService.getStatus();
    const av = aviationWeatherProvider.getHealth();
    const tr = transportStatusProvider.getHealth();
    return {
      locationSearch: {
        provider: 'RESQ AI Curated Transport Hubs + Haversine Geolocation',
        configured: true,
        supportedCount: locationProvider.listAll().length,
      },
      weather: {
        provider: wx.provider,
        configured: true,
        requiresApiKey: false,
        lastSuccessAt: wx.lastSuccessAt,
        lastError: wx.lastError,
      },
      aviationWeather: av,
      flightStatus: tr.flightStatus,
      railwayStatus: tr.railwayStatus,
      aiExtractor: {
        provider: env.geminiApiKey ? `Gemini (${env.geminiModel})` : 'Deterministic NLP Extractor (Fallback)',
        configured: Boolean(env.geminiApiKey),
        requiresApiKey: true,
      },
    };
  },
};
