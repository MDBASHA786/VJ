import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  getConfiguredWeatherLocations,
  registerCustomWeatherLocation,
  type WeatherLocationConfig,
} from '../config/weatherLocations.js';
import { auditService } from './audit.service.js';
import { impactAnalysisService } from './impactAnalysis.service.js';

export type WeatherDataStatus = 'LIVE' | 'CACHED' | 'STALE';
export type WeatherRiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE';

export interface WeatherForecastSlot {
  time: string;
  temperatureC: number;
  precipitationProbabilityPct: number;
  precipitationMm: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  visibilityMeters: number;
  weatherCode: number;
  weatherCondition: string;
}

export interface WeatherRiskEvaluation {
  riskLevel: WeatherRiskLevel;
  hazardTypes: string[];
  impactExplanation: string;
  shouldCreateAdvisory: boolean;
}

interface WeatherServiceState {
  provider: string;
  autoRefreshEnabled: boolean;
  refreshIntervalMs: number;
  staleAfterMs: number;
  minRefreshGapMs: number;
  timeoutMs: number;
  lastRefreshAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  isRefreshing: boolean;
}

const state: WeatherServiceState = {
  provider: 'Open-Meteo',
  autoRefreshEnabled: false,
  refreshIntervalMs: 300_000, // 5 minutes default
  staleAfterMs: 900_000, // 15 minutes default
  minRefreshGapMs: 15_000, // prevent unnecessary repeated calls within 15s unless forced
  timeoutMs: 8_000,
  lastRefreshAttemptAt: null,
  lastSuccessAt: null,
  lastError: null,
  isRefreshing: false,
};

let timerHandle: NodeJS.Timeout | null = null;
let inFlightRefresh: Promise<Awaited<ReturnType<typeof executeRefresh>>> | null = null;

export type WeatherFetcher = (url: string, timeoutMs: number) => Promise<unknown>;

async function defaultFetcher(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

let activeFetcher: WeatherFetcher = defaultFetcher;

export function setWeatherFetcherForTest(fetcher: WeatherFetcher | null) {
  activeFetcher = fetcher ?? defaultFetcher;
}

/**
 * WMO Weather interpretation codes (WW) -> Human-readable condition.
 */
export function describeWmoCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / Depositing Rime Fog';
  if (code >= 51 && code <= 55) return 'Drizzle';
  if (code === 56 || code === 57) return 'Freezing Drizzle';
  if (code >= 61 && code <= 65) return code === 65 ? 'Heavy Rain' : 'Rain';
  if (code === 66 || code === 67) return 'Freezing Rain';
  if (code >= 71 && code <= 77) return code === 75 ? 'Heavy Snowfall' : 'Snowfall';
  if (code >= 80 && code <= 82) return code === 82 ? 'Violent Rain Showers' : 'Rain Showers';
  if (code === 85 || code === 86) return 'Snow Showers';
  if (code === 95) return 'Thunderstorm';
  if (code === 96 || code === 99) return 'Thunderstorm with Hail';
  return `Weather Code ${code}`;
}

/**
 * Deterministic weather risk evaluation using configurable operational thresholds.
 * Never uses AI or randomness to decide operational weather risk.
 */
export function evaluateWeatherRisk(obs: {
  locationCode: string;
  locationType: string;
  precipitationMm: number;
  rainMm: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  visibilityMeters: number;
  weatherCode: number;
  weatherCondition: string;
}): WeatherRiskEvaluation {
  const hazards: string[] = [];
  let riskLevel: WeatherRiskLevel = 'LOW';

  const bump = (level: WeatherRiskLevel) => {
    const order: Record<WeatherRiskLevel, number> = { LOW: 0, MODERATE: 1, HIGH: 2, SEVERE: 3 };
    if (order[level] > order[riskLevel]) riskLevel = level;
  };

  // Heavy rainfall
  if (obs.rainMm >= 25 || obs.precipitationMm >= 25) {
    hazards.push('HEAVY_RAINFALL');
    bump('SEVERE');
  } else if (obs.rainMm >= 8 || obs.precipitationMm >= 8) {
    hazards.push('HEAVY_RAINFALL');
    bump('HIGH');
  } else if (obs.rainMm >= 2 || obs.precipitationMm >= 2) {
    hazards.push('MODERATE_RAINFALL');
    bump('MODERATE');
  }

  // Strong winds & gusts
  if (obs.windSpeedKmh >= 65 || obs.windGustsKmh >= 85) {
    hazards.push('STRONG_WINDS');
    bump('SEVERE');
  } else if (obs.windSpeedKmh >= 40 || obs.windGustsKmh >= 60) {
    hazards.push('STRONG_WINDS');
    bump('HIGH');
  } else if (obs.windSpeedKmh >= 28 || obs.windGustsKmh >= 45) {
    hazards.push('GUSTY_WINDS');
    bump('MODERATE');
  }

  // Poor visibility
  if (obs.visibilityMeters <= 400) {
    hazards.push('POOR_VISIBILITY');
    bump('SEVERE');
  } else if (obs.visibilityMeters <= 1200) {
    hazards.push('POOR_VISIBILITY');
    bump('HIGH');
  } else if (obs.visibilityMeters <= 3000) {
    hazards.push('REDUCED_VISIBILITY');
    bump('MODERATE');
  }

  // Severe WMO weather codes
  if ([95, 96, 99, 65, 82, 75].includes(obs.weatherCode)) {
    hazards.push('SEVERE_WEATHER_CONDITION');
    bump(obs.weatherCode >= 95 ? 'SEVERE' : 'HIGH');
  } else if ([45, 48, 56, 57, 63, 66, 67, 81].includes(obs.weatherCode)) {
    hazards.push('ADVERSE_WEATHER');
    bump('MODERATE');
  }

  const modeNote =
    obs.locationType === 'AIRPORT'
      ? 'may restrict runway arrival/departure minima, crosswind limits, and turnaround operations'
      : 'may require speed restrictions, block signaling caution, or overhead traction monitoring';

  const impactExplanation =
    hazards.length === 0
      ? `${obs.locationCode}: ${obs.weatherCondition} within normal operating limits.`
      : `${obs.locationCode} (${obs.locationType}): ${obs.weatherCondition} (${hazards.join(', ')}) ${modeNote}. Advisory only — requires controller review before initiating disruption analysis.`;

  return {
    riskLevel,
    hazardTypes: hazards,
    impactExplanation,
    shouldCreateAdvisory: (riskLevel as WeatherRiskLevel) !== 'LOW',
  };
}

function computeStatusFromAge(fetchedAt: Date, wasLiveFetch: boolean): { dataStatus: WeatherDataStatus; isLive: boolean } {
  const ageMs = Date.now() - fetchedAt.getTime();
  if (ageMs > state.staleAfterMs) {
    return { dataStatus: 'STALE', isLive: false };
  }
  if (wasLiveFetch) {
    return { dataStatus: 'LIVE', isLive: true };
  }
  return { dataStatus: 'CACHED', isLive: false };
}

interface OpenMeteoLocationPayload {
  latitude: number;
  longitude: number;
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    rain?: number;
    wind_speed_10m?: number;
    wind_gusts_10m?: number;
    wind_direction_10m?: number;
    cloud_cover?: number;
    weather_code?: number;
    visibility?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    precipitation_probability?: number[];
    precipitation?: number[];
    wind_speed_10m?: number[];
    wind_gusts_10m?: number[];
    visibility?: number[];
    weather_code?: number[];
  };
}

function buildOpenMeteoUrl(locations: WeatherLocationConfig[]): string {
  const lats = locations.map((l) => l.latitude).join(',');
  const lons = locations.map((l) => l.longitude).join(',');
  const params = new URLSearchParams({
    latitude: lats,
    longitude: lons,
    current:
      'temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,weather_code,visibility',
    hourly:
      'temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,visibility,weather_code',
    forecast_days: '1',
    timezone: 'UTC',
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

async function upsertObservationAndAdvisory(loc: WeatherLocationConfig, payload: OpenMeteoLocationPayload) {
  const cur = payload.current ?? {};
  const weatherCode = Number(cur.weather_code ?? 0);
  const weatherCondition = describeWmoCode(weatherCode);
  const observedAt = cur.time ? new Date(cur.time.endsWith('Z') ? cur.time : `${cur.time}Z`) : new Date();
  const fetchedAt = new Date();

  const hourly = payload.hourly;
  const forecast: WeatherForecastSlot[] = [];
  if (hourly?.time && Array.isArray(hourly.time)) {
    const limit = Math.min(hourly.time.length, 8);
    for (let i = 0; i < limit; i++) {
      const wCode = Number(hourly.weather_code?.[i] ?? 0);
      forecast.push({
        time: hourly.time[i],
        temperatureC: Number(hourly.temperature_2m?.[i] ?? 0),
        precipitationProbabilityPct: Number(hourly.precipitation_probability?.[i] ?? 0),
        precipitationMm: Number(hourly.precipitation?.[i] ?? 0),
        windSpeedKmh: Number(hourly.wind_speed_10m?.[i] ?? 0),
        windGustsKmh: Number(hourly.wind_gusts_10m?.[i] ?? 0),
        visibilityMeters: Number(hourly.visibility?.[i] ?? 10000),
        weatherCode: wCode,
        weatherCondition: describeWmoCode(wCode),
      });
    }
  }

  const obsData = {
    locationCode: loc.code,
    locationName: loc.name,
    locationType: loc.type,
    latitude: loc.latitude,
    longitude: loc.longitude,
    provider: state.provider,
    dataStatus: 'LIVE',
    isLive: true,
    temperatureC: Number(cur.temperature_2m ?? 0),
    relativeHumidityPct: Number(cur.relative_humidity_2m ?? 0),
    precipitationMm: Number(cur.precipitation ?? 0),
    rainMm: Number(cur.rain ?? 0),
    windSpeedKmh: Number(cur.wind_speed_10m ?? 0),
    windGustsKmh: Number(cur.wind_gusts_10m ?? 0),
    windDirectionDeg: Number(cur.wind_direction_10m ?? 0),
    visibilityMeters: Number(cur.visibility ?? 10000),
    cloudCoverPct: Number(cur.cloud_cover ?? 0),
    weatherCode,
    weatherCondition,
    forecastJson: JSON.stringify(forecast),
    rawJson: JSON.stringify(payload),
    observedAt,
    fetchedAt,
  };

  const saved = await prisma.weatherObservation.upsert({
    where: { locationCode: loc.code },
    create: obsData,
    update: obsData,
  });

  const risk = evaluateWeatherRisk(saved);
  let advisoryCreated = false;
  if (risk.shouldCreateAdvisory) {
    const hourBucket = observedAt.toISOString().slice(0, 13);
    const dedupKey = `${loc.code}:${risk.riskLevel}:${hourBucket}`;
    try {
      await prisma.weatherAdvisory.create({
        data: {
          locationCode: loc.code,
          locationName: loc.name,
          locationType: loc.type,
          riskLevel: risk.riskLevel,
          hazardTypesJson: JSON.stringify(risk.hazardTypes),
          weatherCondition,
          observedValuesJson: JSON.stringify({
            temperatureC: saved.temperatureC,
            relativeHumidityPct: saved.relativeHumidityPct,
            precipitationMm: saved.precipitationMm,
            rainMm: saved.rainMm,
            windSpeedKmh: saved.windSpeedKmh,
            windGustsKmh: saved.windGustsKmh,
            windDirectionDeg: saved.windDirectionDeg,
            visibilityMeters: saved.visibilityMeters,
            cloudCoverPct: saved.cloudCoverPct,
          }),
          dataSource: state.provider,
          dataStatus: 'LIVE',
          observedAt,
          impactExplanation: risk.impactExplanation,
          dedupKey,
          status: 'ACTIVE',
        },
      });
      advisoryCreated = true;
    } catch (err: unknown) {
      // Unique dedupKey conflict is expected and prevents duplicate advisories
      if (!(typeof err === 'object' && err !== null && 'code' in err && (err as { code: string }).code === 'P2002')) {
        throw err;
      }
    }
  }

  return { observation: saved, risk, advisoryCreated };
}

async function executeRefresh(locations?: WeatherLocationConfig[]) {
  const targets = locations && locations.length > 0 ? locations : getConfiguredWeatherLocations();
  state.isRefreshing = true;
  state.lastRefreshAttemptAt = new Date().toISOString();

  try {
    const url = buildOpenMeteoUrl(targets);
    const raw = await activeFetcher(url, state.timeoutMs);
    const payloads: OpenMeteoLocationPayload[] = Array.isArray(raw)
      ? (raw as OpenMeteoLocationPayload[])
      : [raw as OpenMeteoLocationPayload];

    if (payloads.length === 0 || !payloads[0]?.current) {
      throw new Error('Open-Meteo response missing current weather payload');
    }

    const results = [];
    let advisoriesCreated = 0;
    for (let i = 0; i < targets.length; i++) {
      const payload = payloads[i];
      if (!payload?.current) continue;
      const item = await upsertObservationAndAdvisory(targets[i], payload);
      results.push(item);
      if (item.advisoryCreated) advisoriesCreated++;
    }

    state.lastSuccessAt = new Date().toISOString();
    state.lastError = null;

    return {
      source: 'LIVE' as WeatherDataStatus,
      provider: state.provider,
      refreshedCount: results.length,
      advisoriesCreated,
      fallbackUsed: false,
      error: null,
      fetchedAt: state.lastSuccessAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Weather provider unavailable';
    state.lastError = message;

    // Mark existing cached observations accurately as CACHED or STALE (never LIVE)
    const cached = await prisma.weatherObservation.findMany({
      where: { locationCode: { in: targets.map((t) => t.code) } },
    });

    for (const row of cached) {
      const computed = computeStatusFromAge(row.fetchedAt, false);
      await prisma.weatherObservation.update({
        where: { id: row.id },
        data: { dataStatus: computed.dataStatus, isLive: false },
      });
    }

    return {
      source: (cached.some((c) => computeStatusFromAge(c.fetchedAt, false).dataStatus === 'STALE')
        ? 'STALE'
        : 'CACHED') as WeatherDataStatus,
      provider: state.provider,
      refreshedCount: 0,
      advisoriesCreated: 0,
      fallbackUsed: true,
      error: message,
      fetchedAt: state.lastSuccessAt,
    };
  } finally {
    state.isRefreshing = false;
  }
}

export const weatherService = {
  getStatus() {
    return { ...state };
  },

  configure(config: { autoRefreshEnabled?: boolean; refreshIntervalMs?: number; staleAfterMs?: number }) {
    if (config.refreshIntervalMs !== undefined) {
      state.refreshIntervalMs = Math.max(30_000, Math.min(3_600_000, config.refreshIntervalMs));
    }
    if (config.staleAfterMs !== undefined) {
      state.staleAfterMs = Math.max(60_000, Math.min(7_200_000, config.staleAfterMs));
    }
    if (config.autoRefreshEnabled !== undefined) {
      state.autoRefreshEnabled = config.autoRefreshEnabled;
    }

    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }

    if (state.autoRefreshEnabled) {
      timerHandle = setInterval(() => {
        void this.refreshWeather({ force: false }).catch(() => {
          // Never crash server on background weather refresh failure
        });
      }, state.refreshIntervalMs);
      timerHandle.unref?.();
    }

    return this.getStatus();
  },

  /**
   * Refreshes weather from Open-Meteo, deduplicating concurrent or overly frequent calls.
   */
  async refreshWeather(options?: { force?: boolean; locationCodes?: string[] }) {
    if (!options?.force && state.lastSuccessAt) {
      const elapsed = Date.now() - new Date(state.lastSuccessAt).getTime();
      if (elapsed < state.minRefreshGapMs && !options?.locationCodes?.length) {
        return {
          source: 'CACHED' as WeatherDataStatus,
          provider: state.provider,
          refreshedCount: 0,
          advisoriesCreated: 0,
          fallbackUsed: false,
          skippedThrottle: true,
          error: null,
          fetchedAt: state.lastSuccessAt,
        };
      }
    }

    if (inFlightRefresh) {
      return inFlightRefresh;
    }

    const allLocs = getConfiguredWeatherLocations();
    const filtered = options?.locationCodes?.length
      ? allLocs.filter((l) => options.locationCodes!.includes(l.code))
      : allLocs;

    inFlightRefresh = executeRefresh(filtered).finally(() => {
      inFlightRefresh = null;
    });

    return inFlightRefresh;
  },

  /**
   * Lists stored weather observations with accurate LIVE / CACHED / STALE status
   * plus any operational locations missing coordinates.
   */
  async getObservations(params?: { locationType?: string; riskOnly?: boolean }) {
    const rows = await prisma.weatherObservation.findMany({
      where: params?.locationType ? { locationType: params.locationType } : undefined,
      orderBy: [{ locationType: 'asc' }, { locationCode: 'asc' }],
    });

    const observations = rows.map((row) => {
      const ageCheck = computeStatusFromAge(row.fetchedAt, row.isLive);
      const risk = evaluateWeatherRisk(row);
      return {
        id: row.id,
        locationCode: row.locationCode,
        locationName: row.locationName,
        locationType: row.locationType,
        latitude: row.latitude,
        longitude: row.longitude,
        provider: row.provider,
        dataStatus: ageCheck.dataStatus,
        isLive: ageCheck.isLive,
        temperatureC: row.temperatureC,
        relativeHumidityPct: row.relativeHumidityPct,
        precipitationMm: row.precipitationMm,
        rainMm: row.rainMm,
        windSpeedKmh: row.windSpeedKmh,
        windGustsKmh: row.windGustsKmh,
        windDirectionDeg: row.windDirectionDeg,
        visibilityMeters: row.visibilityMeters,
        cloudCoverPct: row.cloudCoverPct,
        weatherCode: row.weatherCode,
        weatherCondition: row.weatherCondition,
        forecast: JSON.parse(row.forecastJson) as WeatherForecastSlot[],
        observedAt: row.observedAt,
        fetchedAt: row.fetchedAt,
        riskLevel: risk.riskLevel,
        hazardTypes: risk.hazardTypes,
        impactExplanation: risk.impactExplanation,
      };
    });

    const filtered = params?.riskOnly
      ? observations.filter((o) => o.riskLevel !== 'LOW')
      : observations;

    const missingLocations = await this.getMissingLocations();

    return {
      observations: filtered,
      total: filtered.length,
      missingLocations,
      status: this.getStatus(),
    };
  },

  /**
   * Identifies operational locations from flights, trains, and assets that do not have
   * configured latitude/longitude coordinates (never guesses coordinates).
   */
  async getMissingLocations(): Promise<string[]> {
    const configuredCodes = new Set(getConfiguredWeatherLocations().map((l) => l.code));
    const [flights, trains, assets] = await Promise.all([
      prisma.flight.findMany({ select: { origin: true, destination: true } }),
      prisma.train.findMany({ select: { originStation: true, destStation: true } }),
      prisma.asset.findMany({ select: { location: true } }),
    ]);

    const missing = new Set<string>();
    const check = (loc: string) => {
      const code = loc.trim().toUpperCase();
      if (code && !configuredCodes.has(code)) missing.add(loc);
    };

    flights.forEach((f) => {
      check(f.origin);
      check(f.destination);
    });
    trains.forEach((t) => {
      check(t.originStation);
      check(t.destStation);
    });
    assets.forEach((a) => check(a.location));

    return Array.from(missing).sort();
  },

  registerLocation(config: WeatherLocationConfig) {
    return registerCustomWeatherLocation(config);
  },

  async listAdvisories(params?: { status?: string; riskLevel?: string }) {
    const rows = await prisma.weatherAdvisory.findMany({
      where: {
        ...(params?.status ? { status: params.status } : {}),
        ...(params?.riskLevel ? { riskLevel: params.riskLevel } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 50,
    });

    return rows.map((a) => ({
      ...a,
      hazardTypes: JSON.parse(a.hazardTypesJson) as string[],
      observedValues: JSON.parse(a.observedValuesJson) as Record<string, number>,
    }));
  },

  /**
   * Controller-initiated conversion of a Weather Advisory into a Disruption + Impact Analysis
   * + DisruptionDetection AgentRun (keeping raw weather observations separate from agent analysis).
   */
  async initiateDisruptionAnalysis(advisoryId: string) {
    const advisory = await prisma.weatherAdvisory.findUnique({ where: { id: advisoryId } });
    if (!advisory) {
      throw new AppError(404, 'WEATHER_ADVISORY_NOT_FOUND', `WeatherAdvisory ${advisoryId} not found`);
    }

    if (advisory.disruptionId) {
      const existing = await prisma.disruption.findUnique({ where: { id: advisory.disruptionId } });
      if (existing) {
        const impact = await impactAnalysisService.analyzeDisruption(existing.id);
        return { advisory, disruption: existing, impact, alreadyInitiated: true };
      }
    }

    const severity =
      advisory.riskLevel === 'SEVERE' ? 'CRITICAL' : advisory.riskLevel === 'HIGH' ? 'HIGH' : 'MEDIUM';
    const priority = severity === 'CRITICAL' ? 1 : severity === 'HIGH' ? 2 : 3;
    const code = `WX-${advisory.locationCode}-${Date.now().toString().slice(-4)}`;

    const rootAsset = await prisma.asset.findFirst({
      where: { location: advisory.locationCode, type: advisory.locationType === 'AIRPORT' ? 'RUNWAY' : 'SIGNAL' },
    });

    const disruption = await prisma.disruption.create({
      data: {
        code,
        title: `[WEATHER ADVISORY] ${advisory.weatherCondition} – ${advisory.locationCode}`,
        description: advisory.impactExplanation,
        category: 'WEATHER',
        scenarioType: 'SEVERE_WEATHER',
        severity,
        priority,
        status: 'TRIAGING',
        location: advisory.locationCode,
        expectedDurationMin: severity === 'CRITICAL' ? 120 : 90,
        rootAssetId: rootAsset?.id ?? null,
        isSimulated: false,
      },
    });

    const startedAt = new Date();
    const impact = await impactAnalysisService.analyzeDisruption(disruption.id);
    const completedAt = new Date();

    // Persist DisruptionDetection AgentRun with raw weather data separated from agent analysis
    await prisma.agentRun.create({
      data: {
        workflowRunId: `WF-WX-${Date.now().toString(36).toUpperCase()}`,
        disruptionId: disruption.id,
        agentName: 'DisruptionDetection',
        status: 'COMPLETED',
        inputJson: JSON.stringify({
          source: advisory.dataSource,
          dataStatus: advisory.dataStatus,
          location: advisory.locationCode,
          observedAt: advisory.observedAt,
          weatherCondition: advisory.weatherCondition,
          observedValues: JSON.parse(advisory.observedValuesJson),
        }),
        outputJson: JSON.stringify({
          analysisType: 'DETERMINISTIC_WEATHER_DETECTION',
          disruptionCode: disruption.code,
          riskLevel: advisory.riskLevel,
          severity,
          impactExplanation: advisory.impactExplanation,
          affectedFlights: impact.summary.totalAffectedFlights,
          affectedTrains: impact.summary.totalAffectedTrains,
          affectedPassengers: impact.summary.totalAffectedPassengers,
        }),
        nextAgent: 'ImpactAnalysis',
        confidence: 0.92,
        durationMs: Math.max(1, completedAt.getTime() - startedAt.getTime()),
        executionMode: 'DETERMINISTIC',
        providerUsed: 'weather-rule-engine',
        fallbackUsed: false,
        startedAt,
        completedAt,
        isSimulated: false,
      },
    });

    const updatedAdvisory = await prisma.weatherAdvisory.update({
      where: { id: advisory.id },
      data: { status: 'ANALYZED', disruptionId: disruption.id },
    });

    await auditService.log({
      disruptionId: disruption.id,
      actorType: 'CONTROLLER',
      actorId: 'weather-advisory-gate',
      action: 'WEATHER_ADVISORY_INITIATED',
      entityType: 'WeatherAdvisory',
      entityId: advisory.id,
      details: {
        locationCode: advisory.locationCode,
        riskLevel: advisory.riskLevel,
        provider: advisory.dataSource,
        dataStatus: advisory.dataStatus,
      },
    });

    return {
      advisory: updatedAdvisory,
      disruption,
      impact,
      alreadyInitiated: false,
    };
  },
};
