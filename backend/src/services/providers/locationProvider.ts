import {
  getConfiguredWeatherLocations,
  registerCustomWeatherLocation,
  type WeatherLocationConfig,
} from '../../config/weatherLocations.js';

export interface LocationSearchResult extends WeatherLocationConfig {
  source: 'CURATED' | 'CUSTOM' | 'GEOCODED';
  distanceKm?: number;
  icaoCode?: string;
  city?: string;
}

const ICAO_BY_IATA: Record<string, string> = {
  BOM: 'VABB',
  DEL: 'VIDP',
  BLR: 'VOBL',
  HYD: 'VOHS',
  MAA: 'VOMM',
  CCU: 'VECC',
  AMD: 'VAAH',
  LHR: 'EGLL',
  DXB: 'OMDB',
  SIN: 'WSSS',
  FRA: 'EDDF',
};

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export const locationProvider = {
  getIcaoCode(code: string): string | undefined {
    return ICAO_BY_IATA[code.toUpperCase()];
  },

  listAll(type?: 'AIRPORT' | 'RAILWAY'): LocationSearchResult[] {
    return getConfiguredWeatherLocations()
      .filter((loc) => !type || loc.type === type)
      .map((loc) => ({
        ...loc,
        source: 'CURATED' as const,
        icaoCode: ICAO_BY_IATA[loc.code],
      }));
  },

  search(query: string, type?: 'AIRPORT' | 'RAILWAY'): LocationSearchResult[] {
    const q = query.trim().toLowerCase();
    const all = this.listAll(type);
    if (!q) return all;

    return all.filter(
      (loc) =>
        loc.code.toLowerCase().includes(q) ||
        loc.name.toLowerCase().includes(q) ||
        (loc.icaoCode && loc.icaoCode.toLowerCase().includes(q))
    );
  },

  findByCode(code: string): LocationSearchResult | null {
    const upper = code.trim().toUpperCase();
    const match = getConfiguredWeatherLocations().find((l) => l.code === upper);
    if (!match) return null;
    return {
      ...match,
      source: 'CURATED',
      icaoCode: ICAO_BY_IATA[match.code],
    };
  },

  findNearest(lat: number, lon: number, type?: 'AIRPORT' | 'RAILWAY'): {
    nearest: LocationSearchResult | null;
    alternatives: LocationSearchResult[];
  } {
    const candidates = this.listAll(type)
      .map((loc) => ({
        ...loc,
        distanceKm: haversineKm(lat, lon, loc.latitude, loc.longitude),
      }))
      .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));

    return {
      nearest: candidates[0] ?? null,
      alternatives: candidates.slice(0, 5),
    };
  },

  registerCustom(input: WeatherLocationConfig): LocationSearchResult {
    const saved = registerCustomWeatherLocation(input);
    return {
      ...saved,
      source: 'CUSTOM',
      icaoCode: ICAO_BY_IATA[saved.code],
    };
  },
};
