import { env } from '../../config/env.js';
import { locationProvider } from './locationProvider.js';

export interface AviationWeatherReport {
  icaoCode: string | null;
  provider: string;
  dataStatus: 'LIVE' | 'CACHED' | 'UNAVAILABLE' | 'NOT_APPLICABLE';
  metarRaw: string | null;
  tafRaw: string | null;
  flightCategory: string | null; // VFR, MVFR, IFR, LIFR
  visibilityStatuteMiles: number | null;
  windDirDegrees: number | null;
  windSpeedKt: number | null;
  windGustKt: number | null;
  observedAt: string | null;
  errorMessage: string | null;
}

const cache = new Map<string, { report: AviationWeatherReport; fetchedAtMs: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

async function fetchJsonWithRetry(url: string, timeoutMs: number, retries = 1): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'RESQ-AI-Ops/1.0' },
      });
      if (res.status === 429) {
        throw new Error('Aviation weather rate limit exceeded (HTTP 429)');
      }
      if (!res.ok) {
        throw new Error(`Aviation weather HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Aviation weather fetch failed');
}

export const aviationWeatherProvider = {
  async getForLocation(locationCode: string, locationType: 'AIRPORT' | 'RAILWAY', force = false): Promise<AviationWeatherReport> {
    if (locationType !== 'AIRPORT') {
      return {
        icaoCode: null,
        provider: 'NOAA Aviation Weather Center',
        dataStatus: 'NOT_APPLICABLE',
        metarRaw: null,
        tafRaw: null,
        flightCategory: null,
        visibilityStatuteMiles: null,
        windDirDegrees: null,
        windSpeedKt: null,
        windGustKt: null,
        observedAt: null,
        errorMessage: null,
      };
    }

    const icao = locationProvider.getIcaoCode(locationCode);
    if (!icao || !env.aviationWeatherEnabled) {
      return {
        icaoCode: icao ?? null,
        provider: 'NOAA Aviation Weather Center',
        dataStatus: 'UNAVAILABLE',
        metarRaw: null,
        tafRaw: null,
        flightCategory: null,
        visibilityStatuteMiles: null,
        windDirDegrees: null,
        windSpeedKt: null,
        windGustKt: null,
        observedAt: null,
        errorMessage: !icao ? `No ICAO mapping configured for ${locationCode}.` : 'Aviation weather provider disabled.',
      };
    }

    const cached = cache.get(icao);
    if (!force && cached && Date.now() - cached.fetchedAtMs < CACHE_TTL_MS) {
      return {
        ...cached.report,
        dataStatus: 'CACHED',
      };
    }

    try {
      const base = env.aviationWeatherBaseUrl.replace(/\/$/, '');
      const [metarRes, tafRes] = await Promise.all([
        fetchJsonWithRetry(`${base}/metar?ids=${encodeURIComponent(icao)}&format=json`, env.externalApiTimeoutMs, 1).catch(() => []),
        fetchJsonWithRetry(`${base}/taf?ids=${encodeURIComponent(icao)}&format=json`, env.externalApiTimeoutMs, 0).catch(() => []),
      ]);

      const metarList = Array.isArray(metarRes) ? (metarRes as Array<Record<string, unknown>>) : [];
      const tafList = Array.isArray(tafRes) ? (tafRes as Array<Record<string, unknown>>) : [];
      const metar = metarList[0];
      const taf = tafList[0];

      if (!metar && !taf) {
        if (cached) {
          return { ...cached.report, dataStatus: 'CACHED', errorMessage: 'Live METAR/TAF unavailable; serving cached report.' };
        }
        return {
          icaoCode: icao,
          provider: 'NOAA Aviation Weather Center',
          dataStatus: 'UNAVAILABLE',
          metarRaw: null,
          tafRaw: null,
          flightCategory: null,
          visibilityStatuteMiles: null,
          windDirDegrees: null,
          windSpeedKt: null,
          windGustKt: null,
          observedAt: null,
          errorMessage: `No METAR/TAF returned for ${icao}.`,
        };
      }

      const report: AviationWeatherReport = {
        icaoCode: icao,
        provider: 'NOAA Aviation Weather Center',
        dataStatus: 'LIVE',
        metarRaw: typeof metar?.rawOb === 'string' ? metar.rawOb : null,
        tafRaw: typeof taf?.rawTAF === 'string' ? taf.rawTAF : null,
        flightCategory: typeof metar?.fltCat === 'string' ? metar.fltCat : null,
        visibilityStatuteMiles: typeof metar?.visib === 'number' ? metar.visib : null,
        windDirDegrees: typeof metar?.wdir === 'number' ? metar.wdir : null,
        windSpeedKt: typeof metar?.wspd === 'number' ? metar.wspd : null,
        windGustKt: typeof metar?.wgst === 'number' ? metar.wgst : null,
        observedAt: typeof metar?.reportTime === 'string' ? metar.reportTime : new Date().toISOString(),
        errorMessage: null,
      };

      cache.set(icao, { report, fetchedAtMs: Date.now() });
      return report;
    } catch (err) {
      if (cached) {
        return {
          ...cached.report,
          dataStatus: 'CACHED',
          errorMessage: err instanceof Error ? err.message : 'Live METAR fetch failed; serving cached report.',
        };
      }
      return {
        icaoCode: icao,
        provider: 'NOAA Aviation Weather Center',
        dataStatus: 'UNAVAILABLE',
        metarRaw: null,
        tafRaw: null,
        flightCategory: null,
        visibilityStatuteMiles: null,
        windDirDegrees: null,
        windSpeedKt: null,
        windGustKt: null,
        observedAt: null,
        errorMessage: err instanceof Error ? err.message : 'Aviation weather provider unavailable.',
      };
    }
  },

  getHealth() {
    return {
      provider: 'NOAA Aviation Weather Center (METAR/TAF)',
      configured: env.aviationWeatherEnabled,
      requiresApiKey: false,
      cachedLocations: cache.size,
    };
  },
};
