import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import * as XLSX from 'xlsx';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';

const app = createApp();

describe('Step 11 – Real User Data Upload (CSV/XLSX) & Normal/Demo Isolation', () => {
  afterAll(async () => {
    await prisma.booking.deleteMany({ where: { isSimulated: false } });
    await prisma.passenger.deleteMany({ where: { isSimulated: false } });
    await prisma.crewMember.deleteMany({ where: { isSimulated: false } });
    await prisma.flight.deleteMany({ where: { isSimulated: false } });
    await prisma.train.deleteMany({ where: { isSimulated: false } });
    await prisma.disruption.deleteMany({ where: { isSimulated: false } });
    await prisma.asset.deleteMany({ where: { isSimulated: false } });
    await prisma.dataImportBatch.deleteMany({});
  });

  it('1. Normal Mode starts at 0 with zero seeded dummy records while Demo Mode remains intact', async () => {
    await request(app).post('/api/v1/data-import/clear-normal').send({});

    const normRes = await request(app).get('/api/v1/command-center/overview').set('X-Resq-Mode', 'normal');
    expect(normRes.status).toBe(200);
    expect(normRes.body.data.kpis.totalFlights).toBe(0);
    expect(normRes.body.data.kpis.activeDisruptions).toBe(0);

    const demoRes = await request(app).get('/api/v1/command-center/overview').set('X-Resq-Mode', 'demo');
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.data.kpis.totalFlights).toBeGreaterThan(0);
  });

  it('2. Previews CSV flight schedule, detects columns, flags invalid/duplicate rows, and imports valid rows', async () => {
    const csv = [
      'Flight Number,Carrier,From,To,Scheduled Departure,Scheduled Arrival,Aircraft ID,Aircraft Type,Status',
      'UK-901,Vistara,MAA,DEL,2026-12-01T08:00:00Z,2026-12-01T10:45:00Z,VT-USR1,A320neo,SCHEDULED',
      'UK-901,Vistara,MAA,DEL,2026-12-01T08:00:00Z,2026-12-01T10:45:00Z,VT-USR1,A320neo,SCHEDULED',
      ',Vistara,MAA,DEL,2026-12-01T09:00:00Z,2026-12-01T11:30:00Z,VT-USR2,A320neo,SCHEDULED',
    ].join('\n');

    const prevRes = await request(app)
      .post('/api/v1/data-import/preview')
      .set('X-Resq-Mode', 'normal')
      .field('entityType', 'FLIGHTS')
      .attach('file', Buffer.from(csv, 'utf-8'), 'flights.csv');

    expect(prevRes.status).toBe(200);
    expect(prevRes.body.data.fileFormat).toBe('CSV');
    expect(prevRes.body.data.acceptedCount).toBe(1);
    expect(prevRes.body.data.duplicateCount).toBe(1);
    expect(prevRes.body.data.rejectedCount).toBe(1);

    const confirmRes = await request(app)
      .post('/api/v1/data-import/confirm')
      .set('X-Resq-Mode', 'normal')
      .send({ preview: prevRes.body.data });

    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.data.importedNew).toBe(1);

    const normFlights = await request(app).get('/api/v1/flights').set('X-Resq-Mode', 'normal');
    expect(normFlights.status).toBe(200);
    expect(normFlights.body.total).toBe(1);
    expect(normFlights.body.data[0].flightNumber).toBe('UK-901');
  });

  it('3. Previews & imports Excel XLSX passenger & crew files and verifies flight-reference validation', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      { PNR: 'USRPNR1', passenger_id: 'P100', full_name: 'Asha Rao', flight_number: 'UK-901', priority: 'GOLD', special_assistance: 'WHEELCHAIR' },
      { PNR: 'USRPNR2', passenger_id: 'P101', full_name: 'Bad Ref', flight_number: 'NO-SUCH', priority: 'STANDARD', special_assistance: 'none' },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Passengers');
    const xlsxBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const prevRes = await request(app)
      .post('/api/v1/data-import/preview')
      .set('X-Resq-Mode', 'normal')
      .field('entityType', 'PASSENGERS')
      .attach('file', xlsxBuf, 'passengers.xlsx');

    expect(prevRes.status).toBe(200);
    expect(prevRes.body.data.fileFormat).toBe('XLSX');
    expect(prevRes.body.data.acceptedCount).toBe(1);
    expect(prevRes.body.data.rejectedCount).toBe(1);

    const confirmRes = await request(app)
      .post('/api/v1/data-import/confirm')
      .set('X-Resq-Mode', 'normal')
      .send({ preview: prevRes.body.data });

    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.data.importedNew).toBe(1);

    // Simulation in Normal Mode now reflects uploaded UK-901 passenger count
    const simRes = await request(app)
      .post('/api/v1/disruptions/user-driven/simulate')
      .set('X-Resq-Mode', 'normal')
      .send({
        title: 'Weather at MAA',
        locationCode: 'MAA',
        category: 'WEATHER',
        expectedDurationMin: 120,
      });

    expect(simRes.status).toBe(200);
    expect(simRes.body.data.assumptions.passengerImpactKnown).toBe(true);
    expect(simRes.body.data.assumptions.crewImpactKnown).toBe(false);
    expect(simRes.body.data.assumptions.crewImpactLabel).toContain('UNKNOWN');
  });

  it('4. Records import history and clears Normal Mode data without affecting Demo Mode', async () => {
    const histRes = await request(app).get('/api/v1/data-import/history');
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.length).toBeGreaterThanOrEqual(2);

    const clearRes = await request(app).post('/api/v1/data-import/clear-normal').send({});
    expect(clearRes.status).toBe(200);

    const normRes = await request(app).get('/api/v1/command-center/overview').set('X-Resq-Mode', 'normal');
    expect(normRes.body.data.kpis.totalFlights).toBe(0);
  });

  it('5. Bulk XLSX upload with all sheets (including DISRUPTIONS) populates every module immediately in Normal Mode', async () => {
    await request(app).post('/api/v1/data-import/clear-normal').send({});
    const xlsxPath = path.resolve(__dirname, '../../demo-data/RESQ-AI-Demo-Data.xlsx');
    const buf = fs.readFileSync(xlsxPath);

    const bulkRes = await request(app)
      .post('/api/v1/data-import/bulk')
      .set('X-Resq-Mode', 'normal')
      .attach('file', buf, 'RESQ-AI-Demo-Data.xlsx');

    expect(bulkRes.status).toBe(201);
    expect(bulkRes.body.data.ASSETS.accepted).toBe(20);
    expect(bulkRes.body.data.FLIGHTS.accepted).toBe(10);
    expect(bulkRes.body.data.RAILWAY.accepted).toBe(5);
    expect(bulkRes.body.data.CREW.accepted).toBe(12);
    expect(bulkRes.body.data.PASSENGERS.accepted).toBe(14);
    expect(bulkRes.body.data.DISRUPTIONS.accepted).toBe(2);

    const [disList, planList, wsPlans, agentRuns, paxRes, paxAffectedRes, assetRes, workOrdersRes, overviewRes, radarRes] = await Promise.all([
      request(app).get('/api/v1/disruptions').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/recovery-plans').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/approval-workspace/plans').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/agent-runs').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/passengers').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/passengers/affected').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/assets').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/work-orders').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/command-center/overview').set('X-Resq-Mode', 'normal'),
      request(app).get('/api/v1/intelligence/predictive-radar').set('X-Resq-Mode', 'normal'),
    ]);

    expect(disList.body.data.length).toBe(2);
    expect(planList.body.data.length).toBe(2);
    expect(wsPlans.body.data.length).toBe(2);
    expect(agentRuns.body.data.length).toBeGreaterThanOrEqual(12);
    expect(paxRes.body.data.length).toBe(12);
    expect(paxAffectedRes.body.items.length).toBe(12);
    expect(assetRes.body.data.length).toBe(20);
    expect(workOrdersRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(overviewRes.body.data.kpis.activeDisruptions).toBe(2);
    expect(overviewRes.body.data.kpis.totalFlights).toBe(10);
    expect(overviewRes.body.data.kpis.totalTrains).toBe(5);
    expect(overviewRes.body.data.kpis.passengersAtRisk).toBeGreaterThan(0);
    expect(overviewRes.body.data.kpis.pendingApprovals).toBe(2);
    expect(radarRes.body.data.predictions.length).toBeGreaterThan(0);

    // Verify USR-BOM-01 (Runway Closure) vs USR-PUNE-02 (Railway Signal Failure) produce distinct impact metrics
    const bomDis = disList.body.data.find((d: { code: string }) => d.code === 'USR-BOM-01');
    const puneDis = disList.body.data.find((d: { code: string }) => d.code === 'USR-PUNE-02');
    expect(bomDis).toBeTruthy();
    expect(puneDis).toBeTruthy();

    const [bomImpact, puneImpact] = await Promise.all([
      request(app).get(`/api/v1/disruptions/${bomDis.id}/impact`).set('X-Resq-Mode', 'normal'),
      request(app).get(`/api/v1/disruptions/${puneDis.id}/impact`).set('X-Resq-Mode', 'normal'),
    ]);

    expect(bomImpact.body.data.summary.totalAffectedFlights).toBeGreaterThan(0);
    expect(bomImpact.body.data.summary.totalAffectedTrains).toBe(0);
    expect(puneImpact.body.data.summary.totalAffectedFlights).toBe(0);
    expect(puneImpact.body.data.summary.totalAffectedTrains).toBeGreaterThan(0);
    expect(bomImpact.body.data.summary.totalAffectedPassengers).not.toBe(
      puneImpact.body.data.summary.totalAffectedPassengers
    );
    expect(bomImpact.body.data.summary.totalAffectedCrew).not.toBe(
      puneImpact.body.data.summary.totalAffectedCrew
    );

    // Verify Aircraft Breakdown on VT-TNA impacts fewer flights/passengers/crew than full BOM Runway Closure
    const acSim = await request(app)
      .post('/api/v1/disruptions/simulate')
      .set('X-Resq-Mode', 'normal')
      .send({ scenarioType: 'AIRCRAFT_BREAKDOWN', location: 'BOM', expectedDurationMin: 120, assetCode: 'VT-TNA' });
    expect(acSim.status).toBe(201);
    expect(acSim.body.data.summary.totalAffectedFlights).toBeLessThan(bomImpact.body.data.summary.totalAffectedFlights);
    expect(acSim.body.data.summary.totalAffectedPassengers).toBeLessThan(bomImpact.body.data.summary.totalAffectedPassengers);

    await request(app).post('/api/v1/data-import/clear-normal').send({});
  });
});
