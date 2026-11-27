import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { setWeatherFetcherForTest } from '../src/services/weather.service.js';

const app = createApp();

describe('Step 11 – User-Driven Live Disruption Intelligence & Location Analysis', () => {
  beforeAll(() => {
    setWeatherFetcherForTest(async (url: string) => {
      const isChennai = url.includes('12.99') || url.includes('13.08');
      return {
        current: {
          time: new Date().toISOString(),
          temperature_2m: isChennai ? 29.4 : 23.1,
          relative_humidity_2m: isChennai ? 88 : 65,
          precipitation: isChennai ? 14.5 : 0.2,
          rain: isChennai ? 14.5 : 0.2,
          wind_speed_10m: isChennai ? 42 : 14,
          wind_gusts_10m: isChennai ? 62 : 22,
          wind_direction_10m: 120,
          cloud_cover: isChennai ? 95 : 30,
          weather_code: isChennai ? 65 : 2,
          visibility: isChennai ? 1400 : 10000,
        },
        hourly: {
          time: [new Date(Date.now() + 3600_000).toISOString()],
          temperature_2m: [isChennai ? 28.8 : 22.5],
          precipitation_probability: [isChennai ? 90 : 15],
          precipitation: [isChennai ? 11.2 : 0],
          wind_speed_10m: [isChennai ? 40 : 12],
          wind_gusts_10m: [isChennai ? 58 : 20],
          visibility: [isChennai ? 1600 : 10000],
          weather_code: [isChennai ? 65 : 2],
        },
      };
    });
  });

  afterAll(() => {
    setWeatherFetcherForTest(null);
  });

  it('1. Searches airports and railway stations and resolves nearest hub from coordinates', async () => {
    const airRes = await request(app).get('/api/v1/locations/search?q=MAA&type=AIRPORT');
    expect(airRes.status).toBe(200);
    expect(airRes.body.data.some((l: { code: string }) => l.code === 'MAA')).toBe(true);

    const railRes = await request(app).get('/api/v1/locations/search?q=MAS&type=RAILWAY');
    expect(railRes.status).toBe(200);
    expect(railRes.body.data.some((l: { code: string }) => l.code === 'MAS')).toBe(true);

    const nearRes = await request(app).get('/api/v1/locations/nearest?lat=13.00&lon=80.18');
    expect(nearRes.status).toBe(200);
    expect(nearRes.body.data.nearest.code).toBe('MAA');
  });

  it('2. Analyzes 2 airports (MAA, BLR) and 2 railway stations (MAS, SBC) with separated confirmed vs potential risks', async () => {
    const maaRes = await request(app).get('/api/v1/locations/MAA/analysis?refresh=true');
    expect(maaRes.status).toBe(200);
    expect(maaRes.body.data.selectedLocation.code).toBe('MAA');
    expect(maaRes.body.data.weatherRisk.riskLevel).toBe('HIGH');
    expect(maaRes.body.data.potentialDisruptions.length).toBeGreaterThan(0);
    expect(maaRes.body.data.potentialDisruptions[0].note).toContain('does NOT confirm');

    const blrRes = await request(app).get('/api/v1/locations/BLR/analysis?refresh=true');
    expect(blrRes.status).toBe(200);
    expect(blrRes.body.data.weatherRisk.riskLevel).toBe('LOW');

    const masRes = await request(app).get('/api/v1/locations/MAS/analysis?refresh=true');
    expect(masRes.status).toBe(200);
    expect(masRes.body.data.selectedLocation.type).toBe('RAILWAY');
    expect(masRes.body.data.aviationWeather.dataStatus).toBe('NOT_APPLICABLE');

    const sbcRes = await request(app).get('/api/v1/locations/SBC/analysis?refresh=true');
    expect(sbcRes.status).toBe(200);
    expect(sbcRes.body.data.selectedLocation.code).toBe('SBC');
  });

  it('3. Extracts structured problem from natural language & flags missing information', async () => {
    const res = await request(app)
      .post('/api/v1/disruptions/analyze-natural-language')
      .send({ description: 'Heavy rainfall is expected at Chennai Airport for the next three hours.' });

    expect(res.status).toBe(200);
    expect(res.body.data.locationCode).toBe('MAA');
    expect(res.body.data.category).toBe('WEATHER');
    expect(res.body.data.expectedDurationMin).toBe(180);

    const incomplete = await request(app)
      .post('/api/v1/disruptions/analyze-natural-language')
      .send({ description: 'There is a signal delay right now.' });

    expect(incomplete.status).toBe(200);
    expect(incomplete.body.data.missingInformation.length).toBeGreaterThan(0);
  });

  it('4. Runs read-only user-driven What-If simulation without mutating DB or sending notifications', async () => {
    const baseRes = await request(app)
      .post('/api/v1/disruptions/user-driven/simulate')
      .send({
        title: 'Heavy rain at MAA',
        locationCode: 'MAA',
        category: 'WEATHER',
        expectedDurationMin: 120,
      });

    expect(baseRes.status).toBe(200);
    expect(baseRes.body.data.isSimulated).toBe(true);
    expect(baseRes.body.data.dbMutated).toBe(false);
    expect(baseRes.body.data.notificationsSent).toBe(false);
    expect(baseRes.body.data.options.length).toBe(4);

    const extRes = await request(app)
      .post('/api/v1/disruptions/user-driven/simulate')
      .send({
        title: 'Heavy rain at MAA',
        locationCode: 'MAA',
        category: 'WEATHER',
        expectedDurationMin: 120,
        whatIf: { stormExtensionMin: 120, useAlternativeAsset: true },
      });

    expect(extRes.status).toBe(200);
    expect(extRes.body.data.assumptions.effectiveDurationMin).toBe(240);
  });

  it('5. Returns provider health status without exposing secrets', async () => {
    const res = await request(app).get('/api/v1/providers/health');
    expect(res.status).toBe(200);
    expect(res.body.data.locationSearch.configured).toBe(true);
    expect(res.body.data.weather.configured).toBe(true);
    expect(JSON.stringify(res.body.data)).not.toContain('API_KEY');
  });
});
