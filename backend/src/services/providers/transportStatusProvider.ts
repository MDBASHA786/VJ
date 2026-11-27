import { env } from '../../config/env.js';

export interface LiveFlightItem {
  flightNumber: string;
  airline: string;
  origin: string;
  destination: string;
  scheduledDeparture: string | null;
  estimatedDeparture: string | null;
  actualDeparture: string | null;
  scheduledArrival: string | null;
  estimatedArrival: string | null;
  actualArrival: string | null;
  status: string;
  delayMinutes: number;
  terminal: string | null;
  gate: string | null;
}

export interface LiveTrainItem {
  trainNumber: string;
  trainName: string;
  origin: string;
  destination: string;
  scheduledArrival: string | null;
  scheduledDeparture: string | null;
  estimatedArrival: string | null;
  estimatedDeparture: string | null;
  runningStatus: string;
  delayMinutes: number;
  platform: string | null;
}

export interface LiveTransportResult {
  locationCode: string;
  transportType: 'AIRPORT' | 'RAILWAY';
  providerName: string;
  providerStatus: 'LIVE' | 'CACHED' | 'UNCONFIGURED' | 'UNAVAILABLE';
  requiredConfig: string | null;
  fetchedAt: string | null;
  errorMessage: string | null;
  flights: LiveFlightItem[];
  trains: LiveTrainItem[];
}

const flightCache = new Map<string, { result: LiveTransportResult; fetchedAtMs: number }>();
const railwayCache = new Map<string, { result: LiveTransportResult; fetchedAtMs: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

async function fetchWithTimeout(url: string, headers: Record<string, string>, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (res.status === 429) {
      throw new Error('Rate limit exceeded by external transport provider (HTTP 429)');
    }
    if (!res.ok) {
      throw new Error(`External transport provider HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export const transportStatusProvider = {
  async getLiveFlights(airportCode: string, force = false): Promise<LiveTransportResult> {
    const code = airportCode.toUpperCase();
    if (!env.flightStatusApiKey || !env.flightStatusBaseUrl) {
      return {
        locationCode: code,
        transportType: 'AIRPORT',
        providerName: env.flightStatusProvider || 'Live Aviation Data Provider',
        providerStatus: 'UNCONFIGURED',
        requiredConfig: 'Set FLIGHT_STATUS_PROVIDER, FLIGHT_STATUS_BASE_URL, and FLIGHT_STATUS_API_KEY in backend .env to retrieve live airline schedules and delays.',
        fetchedAt: null,
        errorMessage: null,
        flights: [],
        trains: [],
      };
    }

    const cached = flightCache.get(code);
    if (!force && cached && Date.now() - cached.fetchedAtMs < CACHE_TTL_MS) {
      return { ...cached.result, providerStatus: 'CACHED' };
    }

    try {
      const base = env.flightStatusBaseUrl.replace(/\/$/, '');
      const url = `${base}/flights?access_key=${encodeURIComponent(env.flightStatusApiKey)}&dep_iata=${encodeURIComponent(code)}&limit=15`;
      const payload = (await fetchWithTimeout(url, {}, env.externalApiTimeoutMs)) as { data?: Array<Record<string, unknown>> };
      const rows = Array.isArray(payload?.data) ? payload.data : [];

      const flights: LiveFlightItem[] = rows.map((row) => {
        const dep = (row.departure as Record<string, unknown> | undefined) ?? {};
        const arr = (row.arrival as Record<string, unknown> | undefined) ?? {};
        const airline = (row.airline as Record<string, unknown> | undefined) ?? {};
        const flight = (row.flight as Record<string, unknown> | undefined) ?? {};
        return {
          flightNumber: String(flight.iata ?? flight.number ?? 'UNKNOWN'),
          airline: String(airline.name ?? 'Unknown Airline'),
          origin: String(dep.iata ?? code),
          destination: String(arr.iata ?? 'UNKNOWN'),
          scheduledDeparture: typeof dep.scheduled === 'string' ? dep.scheduled : null,
          estimatedDeparture: typeof dep.estimated === 'string' ? dep.estimated : null,
          actualDeparture: typeof dep.actual === 'string' ? dep.actual : null,
          scheduledArrival: typeof arr.scheduled === 'string' ? arr.scheduled : null,
          estimatedArrival: typeof arr.estimated === 'string' ? arr.estimated : null,
          actualArrival: typeof arr.actual === 'string' ? arr.actual : null,
          status: String(row.flight_status ?? 'scheduled').toUpperCase(),
          delayMinutes: Number(dep.delay ?? 0),
          terminal: typeof dep.terminal === 'string' ? dep.terminal : null,
          gate: typeof dep.gate === 'string' ? dep.gate : null,
        };
      });

      const result: LiveTransportResult = {
        locationCode: code,
        transportType: 'AIRPORT',
        providerName: env.flightStatusProvider || 'AviationStack',
        providerStatus: 'LIVE',
        requiredConfig: null,
        fetchedAt: new Date().toISOString(),
        errorMessage: null,
        flights,
        trains: [],
      };
      flightCache.set(code, { result, fetchedAtMs: Date.now() });
      return result;
    } catch (err) {
      if (cached) {
        return {
          ...cached.result,
          providerStatus: 'CACHED',
          errorMessage: err instanceof Error ? err.message : 'Live flight API error; showing cached data.',
        };
      }
      return {
        locationCode: code,
        transportType: 'AIRPORT',
        providerName: env.flightStatusProvider || 'Live Aviation Data Provider',
        providerStatus: 'UNAVAILABLE',
        requiredConfig: null,
        fetchedAt: null,
        errorMessage: err instanceof Error ? err.message : 'Live flight provider unavailable.',
        flights: [],
        trains: [],
      };
    }
  },

  async getLiveTrains(stationCode: string, force = false): Promise<LiveTransportResult> {
    const code = stationCode.toUpperCase();
    if (!env.railwayStatusApiKey || !env.railwayStatusBaseUrl) {
      return {
        locationCode: code,
        transportType: 'RAILWAY',
        providerName: env.railwayStatusProvider || 'Authorized Railway Data Provider',
        providerStatus: 'UNCONFIGURED',
        requiredConfig: 'Set RAILWAY_STATUS_PROVIDER, RAILWAY_STATUS_BASE_URL, and RAILWAY_STATUS_API_KEY in backend .env to retrieve live train running status and platform assignments.',
        fetchedAt: null,
        errorMessage: null,
        flights: [],
        trains: [],
      };
    }

    const cached = railwayCache.get(code);
    if (!force && cached && Date.now() - cached.fetchedAtMs < CACHE_TTL_MS) {
      return { ...cached.result, providerStatus: 'CACHED' };
    }

    try {
      const base = env.railwayStatusBaseUrl.replace(/\/$/, '');
      const url = `${base}/stations/${encodeURIComponent(code)}/trains`;
      const payload = (await fetchWithTimeout(
        url,
        { Authorization: `Bearer ${env.railwayStatusApiKey}` },
        env.externalApiTimeoutMs
      )) as { data?: Array<Record<string, unknown>> };
      const rows = Array.isArray(payload?.data) ? payload.data : [];

      const trains: LiveTrainItem[] = rows.map((row) => ({
        trainNumber: String(row.trainNumber ?? row.number ?? 'UNKNOWN'),
        trainName: String(row.trainName ?? row.name ?? 'Express Service'),
        origin: String(row.origin ?? code),
        destination: String(row.destination ?? 'UNKNOWN'),
        scheduledArrival: typeof row.scheduledArrival === 'string' ? row.scheduledArrival : null,
        scheduledDeparture: typeof row.scheduledDeparture === 'string' ? row.scheduledDeparture : null,
        estimatedArrival: typeof row.estimatedArrival === 'string' ? row.estimatedArrival : null,
        estimatedDeparture: typeof row.estimatedDeparture === 'string' ? row.estimatedDeparture : null,
        runningStatus: String(row.status ?? 'ON_TIME').toUpperCase(),
        delayMinutes: Number(row.delayMinutes ?? 0),
        platform: typeof row.platform === 'string' ? row.platform : null,
      }));

      const result: LiveTransportResult = {
        locationCode: code,
        transportType: 'RAILWAY',
        providerName: env.railwayStatusProvider || 'Railway Live API',
        providerStatus: 'LIVE',
        requiredConfig: null,
        fetchedAt: new Date().toISOString(),
        errorMessage: null,
        flights: [],
        trains,
      };
      railwayCache.set(code, { result, fetchedAtMs: Date.now() });
      return result;
    } catch (err) {
      if (cached) {
        return {
          ...cached.result,
          providerStatus: 'CACHED',
          errorMessage: err instanceof Error ? err.message : 'Live railway API error; showing cached data.',
        };
      }
      return {
        locationCode: code,
        transportType: 'RAILWAY',
        providerName: env.railwayStatusProvider || 'Authorized Railway Data Provider',
        providerStatus: 'UNAVAILABLE',
        requiredConfig: null,
        fetchedAt: null,
        errorMessage: err instanceof Error ? err.message : 'Live railway provider unavailable.',
        flights: [],
        trains: [],
      };
    }
  },

  getHealth() {
    return {
      flightStatus: {
        provider: env.flightStatusProvider || 'Unconfigured (AviationStack / AeroDataBox compatible)',
        configured: Boolean(env.flightStatusApiKey && env.flightStatusBaseUrl),
        requiresApiKey: true,
        cachedLocations: flightCache.size,
      },
      railwayStatus: {
        provider: env.railwayStatusProvider || 'Unconfigured (Authorized Railway API compatible)',
        configured: Boolean(env.railwayStatusApiKey && env.railwayStatusBaseUrl),
        requiresApiKey: true,
        cachedLocations: railwayCache.size,
      },
    };
  },
};
