import { describe, it, expect, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';
import {
  evaluateWeatherRisk,
  setWeatherFetcherForTest,
  weatherService,
} from '../src/services/weather.service.js';

const app = createApp();

describe('Step 11 – Live Weather Data Integration (Open-Meteo)', () => {
  const createdDisruptionIds: string[] = [];

  afterEach(() => {
    setWeatherFetcherForTest(null);
    weatherService.configure({ autoRefreshEnabled: false, staleAfterMs: 900_000 });
  });

  afterAll(async () => {
    for (const id of createdDisruptionIds) {
      await prisma.auditLog.deleteMany({ where: { disruptionId: id } });
      await prisma.agentRun.deleteMany({ where: { disruptionId: id } });
      await prisma.workOrder.deleteMany({ where: { disruptionId: id } });
      await prisma.disruptionImpact.deleteMany({ where: { disruptionId: id } });
      await prisma.disruption.deleteMany({ where: { id } });
    }
    await prisma.weatherAdvisory.deleteMany({ where: { locationCode: { in: ['BOM', 'CSMT'] } } });
    await prisma.weatherObservation.deleteMany({ where: { locationCode: { in: ['BOM', 'CSMT'] } } });
  });

  it('1. Weather risk classification is deterministic across rain, wind, visibility, and WMO codes', () => {
    const clear = evaluateWeatherRisk({
      locationCode: 'DEL',
      locationType: 'AIRPORT',
      precipitationMm: 0,
      rainMm: 0,
      windSpeedKmh: 12,
      windGustsKmh: 18,
      visibilityMeters: 10000,
      weatherCode: 0,
      weatherCondition: 'Clear Sky',
    });
    expect(clear.riskLevel).toBe('LOW');
    expect(clear.shouldCreateAdvisory).toBe(false);

    const storm = evaluateWeatherRisk({
      locationCode: 'BOM',
      locationType: 'AIRPORT',
      precipitationMm: 32,
      rainMm: 30,
      windSpeedKmh: 68,
      windGustsKmh: 92,
      visibilityMeters: 350,
      weatherCode: 95,
      weatherCondition: 'Thunderstorm',
    });
    expect(storm.riskLevel).toBe('SEVERE');
    expect(storm.shouldCreateAdvisory).toBe(true);
    expect(storm.hazardTypes).toContain('HEAVY_RAINFALL');
    expect(storm.hazardTypes).toContain('STRONG_WINDS');
    expect(storm.hazardTypes).toContain('POOR_VISIBILITY');
  });

  it('2. Successful multi-location Open-Meteo fetch stores LIVE observations and prevents duplicate advisories', async () => {
    const nowIso = new Date().toISOString().slice(0, 16);
    setWeatherFetcherForTest(async () => [
      {
        latitude: 19.0896,
        longitude: 72.8656,
        current: {
          time: nowIso,
          temperature_2m: 28.4,
          relative_humidity_2m: 92,
          precipitation: 18.5,
          rain: 18.5,
          wind_speed_10m: 48,
          wind_gusts_10m: 68,
          wind_direction_10m: 240,
          cloud_cover: 95,
          weather_code: 65,
          visibility: 900,
        },
      },
      {
        latitude: 18.9398,
        longitude: 72.8355,
        current: {
          time: nowIso,
          temperature_2m: 29.1,
          relative_humidity_2m: 65,
          precipitation: 0,
          rain: 0,
          wind_speed_10m: 14,
          wind_gusts_10m: 22,
          wind_direction_10m: 210,
          cloud_cover: 20,
          weather_code: 1,
          visibility: 10000,
        },
      },
    ]);

    const res1 = await request(app)
      .post('/api/v1/weather/refresh')
      .send({ force: true, locationCodes: ['BOM', 'CSMT'] });
    expect(res1.status).toBe(200);
    expect(res1.body.data.source).toBe('LIVE');
    expect(res1.body.data.refreshedCount).toBe(2);
    expect(res1.body.data.advisoriesCreated).toBe(1);

    // Second refresh in same hour must NOT create duplicate advisory
    const res2 = await request(app)
      .post('/api/v1/weather/refresh')
      .send({ force: true, locationCodes: ['BOM', 'CSMT'] });
    expect(res2.status).toBe(200);
    expect(res2.body.data.advisoriesCreated).toBe(0);

    const obsRes = await request(app).get('/api/v1/weather/observations');
    expect(obsRes.status).toBe(200);
    const bom = obsRes.body.data.observations.find((o: { locationCode: string }) => o.locationCode === 'BOM');
    const csmt = obsRes.body.data.observations.find((o: { locationCode: string }) => o.locationCode === 'CSMT');
    expect(bom.dataStatus).toBe('LIVE');
    expect(bom.provider).toBe('Open-Meteo');
    expect(csmt.dataStatus).toBe('LIVE');
    expect(Array.isArray(obsRes.body.data.missingLocations)).toBe(true);
  });

  it('3. API timeout falls back to CACHED data and never labels cached data as LIVE', async () => {
    setWeatherFetcherForTest(async () => {
      throw new Error('The operation was aborted due to timeout');
    });

    const res = await request(app)
      .post('/api/v1/weather/refresh')
      .send({ force: true, locationCodes: ['BOM', 'CSMT'] });
    expect(res.status).toBe(200);
    expect(res.body.data.fallbackUsed).toBe(true);
    expect(res.body.data.source).toBe('CACHED');

    const obsRes = await request(app).get('/api/v1/weather/observations');
    const bom = obsRes.body.data.observations.find((o: { locationCode: string }) => o.locationCode === 'BOM');
    expect(bom.isLive).toBe(false);
    expect(bom.dataStatus).toBe('CACHED');
  });

  it('4. API unavailable and stale age threshold accurately mark data as STALE', async () => {
    setWeatherFetcherForTest(async () => {
      throw new Error('Open-Meteo HTTP 503');
    });

    // Backdate BOM observation fetchedAt by 30 minutes
    await prisma.weatherObservation.update({
      where: { locationCode: 'BOM' },
      data: { fetchedAt: new Date(Date.now() - 30 * 60_000) },
    });

    const res = await request(app)
      .post('/api/v1/weather/refresh')
      .send({ force: true, locationCodes: ['BOM'] });
    expect(res.status).toBe(200);
    expect(res.body.data.fallbackUsed).toBe(true);
    expect(res.body.data.source).toBe('STALE');

    const obsRes = await request(app).get('/api/v1/weather/observations');
    const bom = obsRes.body.data.observations.find((o: { locationCode: string }) => o.locationCode === 'BOM');
    expect(bom.dataStatus).toBe('STALE');
    expect(bom.isLive).toBe(false);
  });

  it('5. Weather advisory does NOT auto-execute recovery; controller initiation creates DisruptionDetection AgentRun', async () => {
    const advRes = await request(app).get('/api/v1/weather/advisories');
    expect(advRes.status).toBe(200);
    const bomAdv = advRes.body.data.find((a: { locationCode: string }) => a.locationCode === 'BOM');
    expect(bomAdv).toBeDefined();
    expect(bomAdv.disruptionId).toBeNull();

    // No automatic recovery plans or cancellations were created by the weather advisory alone
    const plansBefore = await prisma.recoveryPlan.count({ where: { status: 'EXECUTED' } });

    // Controller explicitly initiates disruption analysis from the advisory
    const initRes = await request(app)
      .post(`/api/v1/weather/advisories/${bomAdv.id}/initiate-analysis`)
      .send({});
    expect(initRes.status).toBe(200);
    const disruptionId = initRes.body.data.disruption.id as string;
    createdDisruptionIds.push(disruptionId);

    const agentRuns = await prisma.agentRun.findMany({ where: { disruptionId } });
    expect(agentRuns.length).toBe(1);
    expect(agentRuns[0].agentName).toBe('DisruptionDetection');
    const input = JSON.parse(agentRuns[0].inputJson);
    const output = JSON.parse(agentRuns[0].outputJson);
    expect(input.source).toBe('Open-Meteo');
    expect(output.analysisType).toBe('DETERMINISTIC_WEATHER_DETECTION');

    // Still no automatic recovery execution
    const plansAfter = await prisma.recoveryPlan.count({ where: { status: 'EXECUTED' } });
    expect(plansAfter).toBe(plansBefore);
  });

  it('6. Demo mode scenarios continue to work alongside live weather integration', async () => {
    const res = await request(app).get('/api/v1/demo/scenarios');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(3);
  });
});
