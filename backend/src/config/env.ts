import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL ?? 'file:./dev.db',
  aiProvider: process.env.AI_PROVIDER ?? 'gemini',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 8000),
  aviationWeatherEnabled: process.env.AVIATION_WEATHER_ENABLED !== 'false',
  aviationWeatherBaseUrl: process.env.AVIATION_WEATHER_BASE_URL ?? 'https://aviationweather.gov/api/data',
  flightStatusProvider: process.env.FLIGHT_STATUS_PROVIDER ?? '',
  flightStatusApiKey: process.env.FLIGHT_STATUS_API_KEY ?? '',
  flightStatusBaseUrl: process.env.FLIGHT_STATUS_BASE_URL ?? '',
  railwayStatusProvider: process.env.RAILWAY_STATUS_PROVIDER ?? '',
  railwayStatusApiKey: process.env.RAILWAY_STATUS_API_KEY ?? '',
  railwayStatusBaseUrl: process.env.RAILWAY_STATUS_BASE_URL ?? '',
  externalApiTimeoutMs: Number(process.env.EXTERNAL_API_TIMEOUT_MS ?? 6000),
};
