export interface WeatherLocationConfig {
  code: string;
  name: string;
  type: 'AIRPORT' | 'RAILWAY';
  latitude: number;
  longitude: number;
}

/**
 * Verified coordinates for existing airport and railway locations in RESQ AI.
 * Missing or corridor-level names are NOT guessed — they are reported via
 * getMissingWeatherLocations() and can be configured via WEATHER_CUSTOM_LOCATIONS
 * or POST /api/v1/weather/locations.
 */
export const DEFAULT_WEATHER_LOCATIONS: WeatherLocationConfig[] = [
  // Major Airports
  { code: 'BOM', name: 'Mumbai Chhatrapati Shivaji Maharaj Intl', type: 'AIRPORT', latitude: 19.0896, longitude: 72.8656 },
  { code: 'DEL', name: 'Delhi Indira Gandhi Intl', type: 'AIRPORT', latitude: 28.5562, longitude: 77.1000 },
  { code: 'BLR', name: 'Bengaluru Kempegowda Intl', type: 'AIRPORT', latitude: 13.1986, longitude: 77.7066 },
  { code: 'HYD', name: 'Hyderabad Rajiv Gandhi Intl', type: 'AIRPORT', latitude: 17.2403, longitude: 78.4294 },
  { code: 'MAA', name: 'Chennai International Airport', type: 'AIRPORT', latitude: 12.9941, longitude: 80.1709 },
  { code: 'CCU', name: 'Kolkata Netaji Subhas Chandra Bose Intl', type: 'AIRPORT', latitude: 22.6547, longitude: 88.4467 },
  { code: 'AMD', name: 'Ahmedabad Sardar Vallabhbhai Patel Intl', type: 'AIRPORT', latitude: 23.0772, longitude: 72.6347 },
  { code: 'LHR', name: 'London Heathrow Airport', type: 'AIRPORT', latitude: 51.4700, longitude: -0.4543 },
  { code: 'DXB', name: 'Dubai International Airport', type: 'AIRPORT', latitude: 25.2532, longitude: 55.3657 },
  { code: 'SIN', name: 'Singapore Changi Airport', type: 'AIRPORT', latitude: 1.3644, longitude: 103.9915 },
  { code: 'FRA', name: 'Frankfurt Airport', type: 'AIRPORT', latitude: 50.0379, longitude: 8.5622 },

  // Major Railway Stations
  { code: 'CSMT', name: 'Mumbai Chhatrapati Shivaji Terminus', type: 'RAILWAY', latitude: 18.9398, longitude: 72.8355 },
  { code: 'MMCT', name: 'Mumbai Central Railway Station', type: 'RAILWAY', latitude: 18.9696, longitude: 72.8194 },
  { code: 'NDLS', name: 'New Delhi Railway Station', type: 'RAILWAY', latitude: 28.6429, longitude: 77.2191 },
  { code: 'PUNE', name: 'Pune Junction Railway Station', type: 'RAILWAY', latitude: 18.5289, longitude: 73.8744 },
  { code: 'SBC', name: 'KSR Bengaluru City Junction', type: 'RAILWAY', latitude: 12.9781, longitude: 77.5697 },
  { code: 'MAS', name: 'Chennai Central Railway Station', type: 'RAILWAY', latitude: 13.0827, longitude: 80.2755 },
  { code: 'ADI', name: 'Ahmedabad Junction Railway Station', type: 'RAILWAY', latitude: 23.0265, longitude: 72.6009 },
  { code: 'AGC', name: 'Agra Cantt Railway Station', type: 'RAILWAY', latitude: 27.1579, longitude: 77.9896 },
  { code: 'MYS', name: 'Mysuru Junction Railway Station', type: 'RAILWAY', latitude: 12.3168, longitude: 76.6453 },
  { code: 'PAD', name: 'London Paddington Station', type: 'RAILWAY', latitude: 51.5154, longitude: -0.1755 },
];

const customLocations = new Map<string, WeatherLocationConfig>();

function loadEnvCustomLocations() {
  const raw = process.env.WEATHER_CUSTOM_LOCATIONS;
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as WeatherLocationConfig[];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item?.code && typeof item.latitude === 'number' && typeof item.longitude === 'number') {
          customLocations.set(item.code.toUpperCase(), {
            ...item,
            code: item.code.toUpperCase(),
            type: item.type === 'RAILWAY' ? 'RAILWAY' : 'AIRPORT',
          });
        }
      }
    }
  } catch {
    // Ignore malformed optional env JSON
  }
}

loadEnvCustomLocations();

export function getConfiguredWeatherLocations(): WeatherLocationConfig[] {
  const merged = new Map<string, WeatherLocationConfig>();
  for (const loc of DEFAULT_WEATHER_LOCATIONS) {
    merged.set(loc.code, loc);
  }
  for (const [code, loc] of customLocations.entries()) {
    merged.set(code, loc);
  }
  return Array.from(merged.values());
}

export function registerCustomWeatherLocation(config: WeatherLocationConfig): WeatherLocationConfig {
  const normalized: WeatherLocationConfig = {
    ...config,
    code: config.code.toUpperCase().trim(),
  };
  customLocations.set(normalized.code, normalized);
  return normalized;
}
