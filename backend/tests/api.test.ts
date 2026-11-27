import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();

describe('RESQ AI Backend API & Database Integrity', () => {
  it('GET /api/v1/health returns ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.isSimulated).toBe(true);
  });

  it('Database contains 50-100 combined flights and trains with valid relationships', async () => {
    const [flightCount, trainCount, orphanBookings, crewCount, assetCount] = await Promise.all([
      prisma.flight.count(),
      prisma.train.count(),
      prisma.booking.count({ where: { flightId: null, trainId: null } }),
      prisma.crewMember.count(),
      prisma.asset.count(),
    ]);

    const combinedTrips = flightCount + trainCount;
    expect(combinedTrips).toBeGreaterThanOrEqual(50);
    expect(combinedTrips).toBeLessThanOrEqual(100);
    expect(orphanBookings).toBe(0);
    expect(crewCount).toBeGreaterThanOrEqual(50);
    expect(assetCount).toBeGreaterThanOrEqual(40);
  });

  it('GET /api/v1/command-center/overview returns KPIs and active disruptions', async () => {
    const res = await request(app).get('/api/v1/command-center/overview');
    expect(res.status).toBe(200);
    expect(res.body.data.kpis.totalFlights).toBeGreaterThanOrEqual(30);
    expect(res.body.data.kpis.totalTrains).toBeGreaterThanOrEqual(20);
    expect(Array.isArray(res.body.data.recentDisruptions)).toBe(true);
  });

  it('GET list endpoints return data for all 12 core resources', async () => {
    const endpoints = [
      '/api/v1/flights',
      '/api/v1/trains',
      '/api/v1/passengers',
      '/api/v1/bookings',
      '/api/v1/crew',
      '/api/v1/assets',
      '/api/v1/work-orders',
      '/api/v1/disruptions',
      '/api/v1/recovery-plans',
      '/api/v1/notifications',
      '/api/v1/agent-runs',
      '/api/v1/audit-logs',
    ];

    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.isSimulated).toBe(true);
    }
  });

  it('GET /:id endpoints return single records and 404 for unknown IDs', async () => {
    const listRes = await request(app).get('/api/v1/disruptions');
    const firstId = listRes.body.data[0].id as string;

    const getRes = await request(app).get(`/api/v1/disruptions/${firstId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.id).toBe(firstId);

    const notFoundRes = await request(app).get('/api/v1/disruptions/nonexistent-id');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('DISRUPTION_NOT_FOUND');
  });

  it('POST /api/v1/disruptions validates input with Zod and rejects invalid payloads', async () => {
    const invalidRes = await request(app)
      .post('/api/v1/disruptions')
      .send({ title: 'X', category: 'INVALID_CAT', severity: 'CRITICAL' });

    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST & PATCH /api/v1/disruptions creates, updates, and records audit logs', async () => {
    const createRes = await request(app)
      .post('/api/v1/disruptions')
      .send({
        title: 'Test Signal Outage at NDLS',
        description: 'Automated test disruption record',
        category: 'INFRASTRUCTURE',
        severity: 'HIGH',
        location: 'NDLS',
      });

    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.id as string;

    const patchRes = await request(app)
      .patch(`/api/v1/disruptions/${createdId}`)
      .send({ status: 'RESOLVED' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.status).toBe('RESOLVED');

    const auditLogs = await prisma.auditLog.findMany({
      where: { entityType: 'Disruption', entityId: createdId },
    });
    expect(auditLogs.length).toBeGreaterThanOrEqual(2);

    // Clean up test record
    await prisma.auditLog.deleteMany({ where: { entityId: createdId } });
    await prisma.disruption.delete({ where: { id: createdId } });
  });
});
