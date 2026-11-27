import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function addMinutes(base: Date, mins: number): Date {
  return new Date(base.getTime() + mins * 60_000);
}

async function main() {
  // Guard: only reset data when --reset flag is passed explicitly.
  // This prevents accidental data loss when the seed runs on restart.
  const shouldReset = process.argv.includes('--reset');

  if (shouldReset) {
    console.log('[Seed] --reset flag detected. Clearing all data...');
    await prisma.operationalChange.deleteMany();
    await prisma.auditLog.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.controllerDecision.deleteMany();
    await prisma.recoveryOption.deleteMany();
    await prisma.recoveryPlan.deleteMany();
    await prisma.agentRun.deleteMany();
    await prisma.workOrder.deleteMany();
    await prisma.disruptionImpact.deleteMany();
    await prisma.disruption.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.crewMember.deleteMany();
    await prisma.passenger.deleteMany();
    await prisma.flight.deleteMany();
    await prisma.train.deleteMany();
    await prisma.asset.deleteMany();
  } else {
    // Check if data already exists — if so, skip seeding to protect existing data
    const existingAssets = await prisma.asset.count();
    if (existingAssets > 0) {
      console.log(`[Seed] Database already contains ${existingAssets} assets. Skipping seed.`);
      console.log('[Seed] Run with --reset flag to wipe and reseed: npx tsx prisma/seed.ts --reset');
      return;
    }
    console.log('[Seed] No existing data found. Seeding RESQ AI simulated operational database...');
  }

  console.log('Seeding RESQ AI simulated operational database...');

  const now = new Date();

  // ── 1. Assets (58 total) ────────────────────────────────────────────────────
  const assetInputs = [
    // 18 Aircraft
    { code: 'VT-ANL', name: 'Boeing 787-9 Dreamliner', type: 'AIRCRAFT', subtype: 'B787-9', location: 'BOM', healthScore: 97, status: 'OPERATIONAL' },
    { code: 'VT-ANM', name: 'Airbus A320neo', type: 'AIRCRAFT', subtype: 'A320neo', location: 'DEL', healthScore: 72, status: 'DEGRADED' },
    { code: 'VT-ANZ', name: 'Boeing 787-9 Standby', type: 'AIRCRAFT', subtype: 'B787-9', location: 'BOM', healthScore: 99, status: 'OPERATIONAL' },
    { code: 'VT-IND', name: 'Airbus A321neo', type: 'AIRCRAFT', subtype: 'A321neo', location: 'BLR', healthScore: 95, status: 'OPERATIONAL' },
    { code: 'VT-EXA', name: 'Boeing 777-300ER', type: 'AIRCRAFT', subtype: 'B777-300ER', location: 'LHR', healthScore: 89, status: 'OPERATIONAL' },
    { code: 'VT-EXB', name: 'Airbus A350-900', type: 'AIRCRAFT', subtype: 'A350-900', location: 'DXB', healthScore: 94, status: 'OPERATIONAL' },
    { code: 'VT-EXC', name: 'Boeing 737 MAX 8', type: 'AIRCRAFT', subtype: 'B737-8', location: 'HYD', healthScore: 91, status: 'OPERATIONAL' },
    { code: 'VT-EXD', name: 'Airbus A320neo', type: 'AIRCRAFT', subtype: 'A320neo', location: 'MAA', healthScore: 88, status: 'OPERATIONAL' },
    { code: 'VT-EXE', name: 'Airbus A320neo', type: 'AIRCRAFT', subtype: 'A320neo', location: 'CCU', healthScore: 92, status: 'OPERATIONAL' },
    { code: 'VT-EXF', name: 'Boeing 787-8', type: 'AIRCRAFT', subtype: 'B787-8', location: 'SIN', healthScore: 96, status: 'OPERATIONAL' },
    { code: 'VT-EXG', name: 'Airbus A321neo', type: 'AIRCRAFT', subtype: 'A321neo', location: 'DEL', healthScore: 42, status: 'FAULTED' },
    { code: 'VT-EXH', name: 'Boeing 737-800', type: 'AIRCRAFT', subtype: 'B737-800', location: 'AMD', healthScore: 90, status: 'OPERATIONAL' },
    { code: 'VT-EXI', name: 'Airbus A320neo', type: 'AIRCRAFT', subtype: 'A320neo', location: 'BOM', healthScore: 93, status: 'OPERATIONAL' },
    { code: 'VT-EXJ', name: 'Boeing 787-9', type: 'AIRCRAFT', subtype: 'B787-9', location: 'FRA', healthScore: 91, status: 'OPERATIONAL' },
    { code: 'VT-EXK', name: 'Airbus A320neo', type: 'AIRCRAFT', subtype: 'A320neo', location: 'BLR', healthScore: 85, status: 'OPERATIONAL' },
    { code: 'VT-EXL', name: 'Airbus A321neo', type: 'AIRCRAFT', subtype: 'A321neo', location: 'DEL', healthScore: 97, status: 'OPERATIONAL' },
    { code: 'VT-EXM', name: 'Boeing 777-200LR', type: 'AIRCRAFT', subtype: 'B777-200LR', location: 'BOM', healthScore: 68, status: 'DEGRADED' },
    { code: 'VT-EXN', name: 'Airbus A320neo Spare', type: 'AIRCRAFT', subtype: 'A320neo', location: 'DEL', healthScore: 98, status: 'OPERATIONAL' },

    // 12 Trainsets
    { code: 'SJ-TS01', name: 'Vande Bharat Rake 01', type: 'TRAINSET', subtype: 'VB-EMU', location: 'CSMT', healthScore: 96, status: 'OPERATIONAL' },
    { code: 'SJ-TS02', name: 'Vande Bharat Rake 02', type: 'TRAINSET', subtype: 'VB-EMU', location: 'NDLS', healthScore: 94, status: 'OPERATIONAL' },
    { code: 'SJ-TS03', name: 'Shatabdi Rake 03', type: 'TRAINSET', subtype: 'LHB-EC', location: 'SBC', healthScore: 91, status: 'OPERATIONAL' },
    { code: 'SJ-TS04', name: 'Deccan Express EMU-04', type: 'TRAINSET', subtype: 'EMU-200', location: 'PUNE', healthScore: 45, status: 'FAULTED' },
    { code: 'SJ-TS05', name: 'Western Corridor EMU-05', type: 'TRAINSET', subtype: 'EMU-200', location: 'ADI', healthScore: 92, status: 'OPERATIONAL' },
    { code: 'SJ-TS06', name: 'Gatimaan Rake 06', type: 'TRAINSET', subtype: 'WAP5-LHB', location: 'AGC', healthScore: 89, status: 'OPERATIONAL' },
    { code: 'SJ-TS07', name: 'Deccan Standby EMU-07', type: 'TRAINSET', subtype: 'EMU-200', location: 'CSMT', healthScore: 93, status: 'OPERATIONAL' },
    { code: 'SJ-TS08', name: 'Southern Express Rake 08', type: 'TRAINSET', subtype: 'VB-EMU', location: 'MAS', healthScore: 95, status: 'OPERATIONAL' },
    { code: 'SJ-TS09', name: 'Airport Express Rake 09', type: 'TRAINSET', subtype: 'HEX-387', location: 'LHR', healthScore: 90, status: 'OPERATIONAL' },
    { code: 'SJ-TS10', name: 'Airport Express Rake 10', type: 'TRAINSET', subtype: 'HEX-387', location: 'PAD', healthScore: 97, status: 'OPERATIONAL' },
    { code: 'SJ-TS11', name: 'Tejas Rake 11', type: 'TRAINSET', subtype: 'LHB-TEJAS', location: 'MMCT', healthScore: 87, status: 'OPERATIONAL' },
    { code: 'SJ-TS12', name: 'Kaveri Express Rake 12', type: 'TRAINSET', subtype: 'VB-EMU', location: 'MYS', healthScore: 94, status: 'OPERATIONAL' },

    // 6 Runways
    { code: 'BOM-RWY-27R', name: 'Mumbai Main Runway 27R', type: 'RUNWAY', subtype: 'CAT-III', location: 'BOM', healthScore: 100, status: 'OPERATIONAL' },
    { code: 'BOM-RWY-14', name: 'Mumbai Cross Runway 14', type: 'RUNWAY', subtype: 'CAT-I', location: 'BOM', healthScore: 95, status: 'OPERATIONAL' },
    { code: 'DEL-RWY-28L', name: 'Delhi Runway 28L', type: 'RUNWAY', subtype: 'CAT-IIIB', location: 'DEL', healthScore: 82, status: 'DEGRADED' },
    { code: 'BLR-RWY-09L', name: 'Bengaluru North Runway', type: 'RUNWAY', subtype: 'CAT-IIIB', location: 'BLR', healthScore: 100, status: 'OPERATIONAL' },
    { code: 'LHR-RWY-27L', name: 'Heathrow South Runway', type: 'RUNWAY', subtype: 'CAT-III', location: 'LHR', healthScore: 60, status: 'DEGRADED' },
    { code: 'DXB-RWY-30R', name: 'Dubai Runway 30R', type: 'RUNWAY', subtype: 'CAT-IIIB', location: 'DXB', healthScore: 99, status: 'OPERATIONAL' },

    // 10 Gates
    { code: 'BOM-GATE-12', name: 'BOM T2 Gate 12', type: 'GATE', subtype: 'Widebody Gate', location: 'BOM', healthScore: 100, status: 'MAINTENANCE' },
    { code: 'BOM-GATE-14', name: 'BOM T2 Gate 14', type: 'GATE', subtype: 'Widebody Gate', location: 'BOM', healthScore: 98, status: 'OPERATIONAL' },
    { code: 'BOM-GATE-18', name: 'BOM T2 Gate 18', type: 'GATE', subtype: 'Narrowbody Gate', location: 'BOM', healthScore: 97, status: 'OPERATIONAL' },
    { code: 'DEL-GATE-04', name: 'DEL T3 Gate 04', type: 'GATE', subtype: 'Widebody Gate', location: 'DEL', healthScore: 96, status: 'OPERATIONAL' },
    { code: 'DEL-GATE-09', name: 'DEL T3 Gate 09', type: 'GATE', subtype: 'Narrowbody Gate', location: 'DEL', healthScore: 95, status: 'OPERATIONAL' },
    { code: 'BLR-GATE-08', name: 'BLR T2 Gate 08', type: 'GATE', subtype: 'Narrowbody Gate', location: 'BLR', healthScore: 99, status: 'OPERATIONAL' },
    { code: 'HYD-GATE-03', name: 'HYD Gate 03', type: 'GATE', subtype: 'Narrowbody Gate', location: 'HYD', healthScore: 98, status: 'OPERATIONAL' },
    { code: 'LHR-GATE-A5', name: 'LHR T5 Gate A5', type: 'GATE', subtype: 'Widebody Gate', location: 'LHR', healthScore: 91, status: 'OPERATIONAL' },
    { code: 'DXB-GATE-B2', name: 'DXB T3 Gate B2', type: 'GATE', subtype: 'Widebody Gate', location: 'DXB', healthScore: 97, status: 'OPERATIONAL' },
    { code: 'SIN-GATE-C1', name: 'SIN T3 Gate C1', type: 'GATE', subtype: 'Widebody Gate', location: 'SIN', healthScore: 99, status: 'OPERATIONAL' },

    // 6 Tracks
    { code: 'TRK-MBP-01', name: 'Mumbai–Pune Mainline Down', type: 'TRACK', subtype: 'Broad Gauge', location: 'Mumbai-Pune', healthScore: 92, status: 'OPERATIONAL' },
    { code: 'TRK-MBP-02', name: 'Mumbai–Pune Mainline Up', type: 'TRACK', subtype: 'Broad Gauge', location: 'Mumbai-Pune', healthScore: 88, status: 'OPERATIONAL' },
    { code: 'TRK-DLG-01', name: 'Delhi–Agra High-Speed Track', type: 'TRACK', subtype: 'Broad Gauge', location: 'Delhi-Agra', healthScore: 96, status: 'OPERATIONAL' },
    { code: 'TRK-BLM-01', name: 'Bengaluru–Mysuru Track', type: 'TRACK', subtype: 'Broad Gauge', location: 'BLR-MYS', healthScore: 95, status: 'OPERATIONAL' },
    { code: 'TRK-WST-01', name: 'Mumbai–Ahmedabad Corridor', type: 'TRACK', subtype: 'Broad Gauge', location: 'MMCT-ADI', healthScore: 94, status: 'OPERATIONAL' },
    { code: 'TRK-LHR-01', name: 'Heathrow–Paddington Rail', type: 'TRACK', subtype: 'Standard Gauge', location: 'LHR-PAD', healthScore: 90, status: 'OPERATIONAL' },

    // 4 Signals
    { code: 'SIG-MBP-04', name: 'Pune Block Signal 04', type: 'SIGNAL', subtype: 'Block Signal', location: 'Pune Block 4', healthScore: 0, status: 'FAULTED' },
    { code: 'SIG-DEL-09', name: 'NDLS Approach Signal 09', type: 'SIGNAL', subtype: 'Automatic Block', location: 'NDLS North', healthScore: 95, status: 'OPERATIONAL' },
    { code: 'SIG-SBC-02', name: 'SBC Junction Signal 02', type: 'SIGNAL', subtype: 'Interlocking', location: 'SBC Yard', healthScore: 98, status: 'OPERATIONAL' },
    { code: 'SIG-LHR-03', name: 'LHR Tunnel Signal 03', type: 'SIGNAL', subtype: 'ATP Signal', location: 'LHR-PAD', healthScore: 93, status: 'OPERATIONAL' },

    // 2 Power Substations
    { code: 'PWR-MBP-01', name: 'Lonavala Traction Substation', type: 'POWER', subtype: '25kV AC OHE', location: 'Lonavala', healthScore: 94, status: 'OPERATIONAL' },
    { code: 'PWR-DEL-02', name: 'Tughlakabad Traction Grid', type: 'POWER', subtype: '25kV AC OHE', location: 'Delhi NCR', healthScore: 96, status: 'OPERATIONAL' },
  ];

  const assets = [];
  for (const a of assetInputs) {
    assets.push(await prisma.asset.create({ data: { ...a, lastTelemetryAt: now, isSimulated: true } }));
  }
  const assetByCode = Object.fromEntries(assets.map((a) => [a.code, a]));

  // ── 2. Flights (40 total) ───────────────────────────────────────────────────
  const flightRoutes = [
    ['AI-401', 'Air India', 'BOM', 'DEL', 'VT-ANL', 'BOM-GATE-14', 'CANCELLED', 120],
    ['AI-402', 'Air India', 'DEL', 'BOM', 'VT-ANM', 'DEL-GATE-04', 'DELAYED', 85],
    ['AI-510', 'Air India', 'BOM', 'CCU', 'VT-EXI', 'BOM-GATE-18', 'DELAYED', 60],
    ['AI-161', 'Air India', 'BOM', 'LHR', 'VT-EXA', 'LHR-GATE-A5', 'DELAYED', 95],
    ['AI-162', 'Air India', 'LHR', 'BOM', 'VT-EXJ', 'LHR-GATE-A5', 'DELAYED', 75],
    ['6E-201', 'IndiGo', 'DEL', 'BLR', 'VT-IND', 'DEL-GATE-09', 'SCHEDULED', 0],
    ['6E-204', 'IndiGo', 'BLR', 'BOM', 'VT-EXK', 'BLR-GATE-08', 'SCHEDULED', 0],
    ['6E-312', 'IndiGo', 'HYD', 'DEL', 'VT-EXC', 'HYD-GATE-03', 'SCHEDULED', 0],
    ['6E-418', 'IndiGo', 'MAA', 'BOM', 'VT-EXD', 'BOM-GATE-18', 'SCHEDULED', 0],
    ['AI-995', 'Air India', 'DEL', 'DXB', 'VT-EXB', 'DXB-GATE-B2', 'SCHEDULED', 0],
    ['AI-380', 'Air India', 'DEL', 'SIN', 'VT-EXF', 'SIN-GATE-C1', 'SCHEDULED', 0],
    ['UK-811', 'Air India', 'DEL', 'BLR', 'VT-EXL', 'DEL-GATE-04', 'DELAYED', 45],
    ['6E-501', 'IndiGo', 'BOM', 'AMD', 'VT-EXH', 'BOM-GATE-18', 'SCHEDULED', 0],
    ['6E-502', 'IndiGo', 'AMD', 'BOM', 'VT-EXH', 'BOM-GATE-14', 'SCHEDULED', 0],
    ['AI-601', 'Air India', 'BOM', 'BLR', 'VT-ANL', 'BOM-GATE-14', 'SCHEDULED', 0],
    ['AI-602', 'Air India', 'BLR', 'DEL', 'VT-IND', 'BLR-GATE-08', 'SCHEDULED', 0],
    ['6E-615', 'IndiGo', 'CCU', 'DEL', 'VT-EXE', 'DEL-GATE-09', 'DELAYED', 35],
    ['6E-616', 'IndiGo', 'DEL', 'CCU', 'VT-EXE', 'DEL-GATE-09', 'SCHEDULED', 0],
    ['AI-771', 'Air India', 'BOM', 'HYD', 'VT-EXC', 'HYD-GATE-03', 'SCHEDULED', 0],
    ['AI-772', 'Air India', 'HYD', 'BOM', 'VT-EXC', 'BOM-GATE-14', 'SCHEDULED', 0],
    ['6E-720', 'IndiGo', 'BLR', 'HYD', 'VT-EXK', 'BLR-GATE-08', 'SCHEDULED', 0],
    ['6E-721', 'IndiGo', 'HYD', 'MAA', 'VT-EXD', 'HYD-GATE-03', 'SCHEDULED', 0],
    ['AI-121', 'Air India', 'DEL', 'FRA', 'VT-EXJ', 'DEL-GATE-04', 'DELAYED', 50],
    ['AI-122', 'Air India', 'FRA', 'DEL', 'VT-EXJ', 'DEL-GATE-04', 'SCHEDULED', 0],
    ['6E-801', 'IndiGo', 'BOM', 'MAA', 'VT-EXD', 'BOM-GATE-18', 'SCHEDULED', 0],
    ['6E-802', 'IndiGo', 'MAA', 'BLR', 'VT-EXD', 'BLR-GATE-08', 'SCHEDULED', 0],
    ['AI-805', 'Air India', 'DEL', 'BOM', 'VT-EXM', 'DEL-GATE-04', 'DELAYED', 40],
    ['AI-806', 'Air India', 'BOM', 'DEL', 'VT-EXM', 'BOM-GATE-14', 'SCHEDULED', 0],
    ['6E-850', 'IndiGo', 'AMD', 'DEL', 'VT-EXH', 'DEL-GATE-09', 'SCHEDULED', 0],
    ['6E-851', 'IndiGo', 'DEL', 'AMD', 'VT-EXH', 'DEL-GATE-09', 'SCHEDULED', 0],
    ['AI-915', 'Air India', 'BOM', 'DXB', 'VT-EXB', 'BOM-GATE-14', 'SCHEDULED', 0],
    ['AI-916', 'Air India', 'DXB', 'BOM', 'VT-EXB', 'DXB-GATE-B2', 'SCHEDULED', 0],
    ['6E-910', 'IndiGo', 'CCU', 'BLR', 'VT-EXE', 'BLR-GATE-08', 'SCHEDULED', 0],
    ['6E-911', 'IndiGo', 'BLR', 'CCU', 'VT-EXE', 'BLR-GATE-08', 'SCHEDULED', 0],
    ['AI-342', 'Air India', 'BOM', 'SIN', 'VT-EXF', 'BOM-GATE-14', 'SCHEDULED', 0],
    ['AI-343', 'Air India', 'SIN', 'BOM', 'VT-EXF', 'SIN-GATE-C1', 'SCHEDULED', 0],
    ['6E-940', 'IndiGo', 'HYD', 'BLR', 'VT-EXC', 'HYD-GATE-03', 'SCHEDULED', 0],
    ['6E-941', 'IndiGo', 'BLR', 'DEL', 'VT-IND', 'BLR-GATE-08', 'SCHEDULED', 0],
    ['AI-455', 'Air India', 'DEL', 'HYD', 'VT-EXN', 'DEL-GATE-04', 'SCHEDULED', 0],
    ['AI-456', 'Air India', 'HYD', 'DEL', 'VT-EXN', 'HYD-GATE-03', 'SCHEDULED', 0],
  ] as const;

  const flights = [];
  for (let i = 0; i < flightRoutes.length; i++) {
    const [flightNumber, airline, origin, destination, aircraftCode, gateCode, status, delayMinutes] = flightRoutes[i];
    const schedDep = addMinutes(now, 30 + i * 20);
    const schedArr = addMinutes(schedDep, 120);
    flights.push(
      await prisma.flight.create({
        data: {
          flightNumber,
          airline,
          origin,
          destination,
          scheduledDep: schedDep,
          scheduledArr: schedArr,
          estimatedDep: addMinutes(schedDep, delayMinutes),
          estimatedArr: addMinutes(schedArr, delayMinutes),
          delayMinutes,
          status,
          aircraftAssetId: assetByCode[aircraftCode]?.id,
          gateAssetId: assetByCode[gateCode]?.id,
          isSimulated: true,
        },
      })
    );
  }

  // ── 3. Trains (30 total -> 70 combined trips) ───────────────────────────────
  const trainRoutes = [
    ['SJ-14', 'Central Railway', 'Mumbai–Pune Express', 'PUNE', 'CSMT', 'SJ-TS04', 'TRK-MBP-01', 'DELAYED', 55],
    ['SJ-18', 'Central Railway', 'Mumbai–Pune Express', 'CSMT', 'PUNE', 'SJ-TS04', 'TRK-MBP-02', 'CANCELLED', 90],
    ['VB-20901', 'Western Railway', 'Vande Bharat West', 'MMCT', 'ADI', 'SJ-TS01', 'TRK-WST-01', 'SCHEDULED', 0],
    ['VB-20902', 'Western Railway', 'Vande Bharat West', 'ADI', 'MMCT', 'SJ-TS05', 'TRK-WST-01', 'SCHEDULED', 0],
    ['VB-20171', 'Northern Railway', 'Vande Bharat North', 'NDLS', 'AGC', 'SJ-TS02', 'TRK-DLG-01', 'DELAYED', 25],
    ['VB-20172', 'Northern Railway', 'Vande Bharat North', 'AGC', 'NDLS', 'SJ-TS06', 'TRK-DLG-01', 'SCHEDULED', 0],
    ['SH-12007', 'South Western Railway', 'Shatabdi South', 'MAS', 'SBC', 'SJ-TS08', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['SH-12008', 'South Western Railway', 'Shatabdi South', 'SBC', 'MAS', 'SJ-TS03', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['VB-20607', 'South Western Railway', 'Vande Bharat South', 'SBC', 'MYS', 'SJ-TS12', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['VB-20608', 'South Western Railway', 'Vande Bharat South', 'MYS', 'SBC', 'SJ-TS12', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['HEX-101', 'Heathrow Express', 'LHR–Paddington Link', 'LHR', 'PAD', 'SJ-TS09', 'TRK-LHR-01', 'DELAYED', 30],
    ['HEX-102', 'Heathrow Express', 'LHR–Paddington Link', 'PAD', 'LHR', 'SJ-TS10', 'TRK-LHR-01', 'DELAYED', 20],
    ['TJ-82901', 'IRCTC Tejas', 'Mumbai–Ahmedabad Tejas', 'MMCT', 'ADI', 'SJ-TS11', 'TRK-WST-01', 'SCHEDULED', 0],
    ['TJ-82902', 'IRCTC Tejas', 'Mumbai–Ahmedabad Tejas', 'ADI', 'MMCT', 'SJ-TS11', 'TRK-WST-01', 'SCHEDULED', 0],
    ['DE-11007', 'Central Railway', 'Deccan Express', 'CSMT', 'PUNE', 'SJ-TS07', 'TRK-MBP-01', 'SCHEDULED', 0],
    ['DE-11008', 'Central Railway', 'Deccan Express', 'PUNE', 'CSMT', 'SJ-TS07', 'TRK-MBP-02', 'SCHEDULED', 0],
    ['GT-12050', 'Northern Railway', 'Gatimaan Express', 'NDLS', 'AGC', 'SJ-TS06', 'TRK-DLG-01', 'SCHEDULED', 0],
    ['GT-12049', 'Northern Railway', 'Gatimaan Express', 'AGC', 'NDLS', 'SJ-TS06', 'TRK-DLG-01', 'SCHEDULED', 0],
    ['HEX-103', 'Heathrow Express', 'LHR–Paddington Link', 'LHR', 'PAD', 'SJ-TS09', 'TRK-LHR-01', 'SCHEDULED', 0],
    ['HEX-104', 'Heathrow Express', 'LHR–Paddington Link', 'PAD', 'LHR', 'SJ-TS10', 'TRK-LHR-01', 'SCHEDULED', 0],
    ['VB-20903', 'Western Railway', 'Vande Bharat West', 'MMCT', 'ADI', 'SJ-TS01', 'TRK-WST-01', 'SCHEDULED', 0],
    ['VB-20904', 'Western Railway', 'Vande Bharat West', 'ADI', 'MMCT', 'SJ-TS05', 'TRK-WST-01', 'SCHEDULED', 0],
    ['SH-12027', 'South Western Railway', 'Shatabdi South', 'SBC', 'MAS', 'SJ-TS03', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['SH-12028', 'South Western Railway', 'Shatabdi South', 'MAS', 'SBC', 'SJ-TS08', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['SJ-22', 'Central Railway', 'Mumbai–Pune Intercity', 'CSMT', 'PUNE', 'SJ-TS07', 'TRK-MBP-01', 'SCHEDULED', 0],
    ['SJ-24', 'Central Railway', 'Mumbai–Pune Intercity', 'PUNE', 'CSMT', 'SJ-TS07', 'TRK-MBP-02', 'SCHEDULED', 0],
    ['VB-20609', 'South Western Railway', 'Vande Bharat South', 'SBC', 'MYS', 'SJ-TS12', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['VB-20610', 'South Western Railway', 'Vande Bharat South', 'MYS', 'SBC', 'SJ-TS12', 'TRK-BLM-01', 'SCHEDULED', 0],
    ['HEX-105', 'Heathrow Express', 'LHR–Paddington Link', 'LHR', 'PAD', 'SJ-TS09', 'TRK-LHR-01', 'SCHEDULED', 0],
    ['HEX-106', 'Heathrow Express', 'LHR–Paddington Link', 'PAD', 'LHR', 'SJ-TS10', 'TRK-LHR-01', 'SCHEDULED', 0],
  ] as const;

  const trains = [];
  for (let i = 0; i < trainRoutes.length; i++) {
    const [trainNumber, operator, line, originStation, destStation, trainsetCode, trackCode, status, delayMinutes] = trainRoutes[i];
    const schedDep = addMinutes(now, 15 + i * 22);
    const schedArr = addMinutes(schedDep, 165);
    trains.push(
      await prisma.train.create({
        data: {
          trainNumber,
          operator,
          line,
          originStation,
          destStation,
          scheduledDep: schedDep,
          scheduledArr: schedArr,
          estimatedDep: addMinutes(schedDep, delayMinutes),
          estimatedArr: addMinutes(schedArr, delayMinutes),
          delayMinutes,
          status,
          trainsetAssetId: assetByCode[trainsetCode]?.id,
          trackAssetId: assetByCode[trackCode]?.id,
          isSimulated: true,
        },
      })
    );
  }

  // ── 4. Crew Members (90 total) ──────────────────────────────────────────────
  const firstNames = ['Aarav', 'Vikram', 'Neha', 'Siddharth', 'Ananya', 'Rohan', 'Kavita', 'Manish', 'Pooja', 'Deepak', 'Oliver', 'Sophie'];
  const lastNames = ['Kulkarni', 'Sharma', 'Desai', 'Patel', 'Nair', 'Iyer', 'Mehta', 'Singh', 'Joshi', 'Reddy', 'Clarke', 'Bennett'];
  const bases = ['BOM', 'DEL', 'BLR', 'LHR', 'CSMT', 'NDLS'];

  const crewData = [];
  for (let i = 0; i < 90; i++) {
    const isRail = i >= 60;
    const role = isRail ? (i % 2 === 0 ? 'DRIVER' : 'CONDUCTOR') : (i % 3 === 0 ? 'PILOT' : 'CABIN');
    const dutyHoursUsed = Number((4 + (i % 8) + (i % 5 === 0 ? 1.5 : 0)).toFixed(1));
    const maxDutyHours = 12;
    const status = dutyHoursUsed >= 10.5 ? 'LIMIT_RISK' : i % 9 === 0 ? 'STANDBY' : 'ON_DUTY';
    const assignedFlightId = !isRail && status !== 'STANDBY' ? flights[i % flights.length].id : null;
    const assignedTrainId = isRail && status !== 'STANDBY' ? trains[(i - 60) % trains.length].id : null;

    crewData.push({
      employeeCode: `CRW-${String(1001 + i)}`,
      name: `${firstNames[i % firstNames.length]} ${lastNames[(i * 3) % lastNames.length]}`,
      role,
      baseLocation: bases[i % bases.length],
      dutyHoursUsed,
      maxDutyHours,
      status,
      assignedFlightId,
      assignedTrainId,
      isSimulated: true,
    });
  }
  await prisma.crewMember.createMany({ data: crewData });

  // ── 5. Passengers (160) & Bookings (210 with connecting journeys) ───────────
  const paxFirst = ['Riya', 'Arun', 'Priya', 'James', 'Meera', 'Rahul', 'Sneha', 'Kabir', 'Elena', 'Zoya', 'Dev', 'Nisha', 'Liam', 'Tariq', 'Anjali', 'Karan'];
  const paxLast = ['Sharma', 'Mehta', 'Nair', 'Williams', 'Pillai', 'Verma', 'Kapoor', 'Malhotra', 'Popov', 'Khan', 'Bose', 'Menon', 'Taylor', 'Al-Mansoor', 'Rao', 'Chopra'];
  const tiers = ['STANDARD', 'STANDARD', 'SILVER', 'GOLD', 'VIP'] as const;
  const needsList = [null, null, null, null, 'PRM', 'Infant', 'Medical', null];
  const channels = ['EMAIL', 'SMS', 'PUSH'] as const;

  const paxData = [];
  for (let i = 0; i < 160; i++) {
    const fn = paxFirst[i % paxFirst.length];
    const ln = paxLast[(i * 7) % paxLast.length];
    paxData.push({
      fullName: `${fn} ${ln}`,
      email: `${fn.toLowerCase()}.${ln.toLowerCase()}.${i + 1}@sim.resq.ai`,
      phone: `+91-98${String(10000000 + i * 7919).slice(0, 8)}`,
      tier: tiers[i % tiers.length],
      specialNeeds: needsList[i % needsList.length],
      preferredChannel: channels[i % channels.length],
      isSimulated: true,
    });
  }
  await prisma.passenger.createMany({ data: paxData });
  const passengers = await prisma.passenger.findMany({ orderBy: { email: 'asc' } });

  const leg1Data = [];
  for (let i = 0; i < 175; i++) {
    const pax = passengers[i % passengers.length];
    const isTrain = i % 3 === 2;
    const flight = !isTrain ? flights[i % flights.length] : null;
    const train = isTrain ? trains[i % trains.length] : null;
    const svcStatus = flight?.status ?? train?.status ?? 'SCHEDULED';
    const bookingStatus =
      svcStatus === 'CANCELLED' ? 'DISRUPTED' :
      svcStatus === 'DELAYED' ? (i % 4 === 0 ? 'REBOOKED' : 'AT_RISK') :
      'CONFIRMED';

    leg1Data.push({
      pnr: `RQ${String(800000 + i)}`,
      passengerId: pax.id,
      flightId: flight?.id ?? null,
      trainId: train?.id ?? null,
      seatClass: isTrain ? (i % 4 === 0 ? 'EXECUTIVE' : 'CHAIR_CAR') : (i % 5 === 0 ? 'BUSINESS' : 'ECONOMY'),
      seatNumber: `${1 + (i % 28)}${['A', 'B', 'C', 'D', 'E', 'F'][i % 6]}`,
      status: bookingStatus,
      isSimulated: true,
    });
  }
  await prisma.booking.createMany({ data: leg1Data });
  const createdBookings = await prisma.booking.findMany({ orderBy: { pnr: 'asc' } });

  // Create 35 connecting / intermodal bookings linked to earlier legs
  const connData = [];
  for (let i = 0; i < 35; i++) {
    const leg1 = createdBookings[i];
    const trainLeg = trains[(i * 2) % trains.length];
    const flightLeg = flights[(i * 3 + 5) % flights.length];
    const isIntermodal = i % 2 === 0;
    connData.push({
      pnr: `RQC${String(90000 + i)}`,
      passengerId: leg1.passengerId,
      flightId: isIntermodal ? null : flightLeg.id,
      trainId: isIntermodal ? trainLeg.id : null,
      seatClass: isIntermodal ? 'CHAIR_CAR' : 'ECONOMY',
      seatNumber: `${2 + (i % 20)}${['A', 'C', 'D', 'F'][i % 4]}`,
      connectionBookingId: leg1.id,
      status: leg1.status === 'DISRUPTED' || leg1.status === 'AT_RISK' ? 'AT_RISK' : 'CONFIRMED',
      isSimulated: true,
    });
  }
  await prisma.booking.createMany({ data: connData });

  // ── 6. Disruptions (5 scenarios) & Impacts ──────────────────────────────────
  const d1 = await prisma.disruption.create({
    data: {
      code: 'D-001',
      title: 'Severe Storm – LHR Hub',
      description: 'Crosswinds and low visibility at London Heathrow causing runway flow restrictions and feeder rail delays.',
      category: 'WEATHER',
      severity: 'CRITICAL',
      priority: 1,
      status: 'TRIAGING',
      location: 'LHR Hub',
      rootAssetId: assetByCode['LHR-RWY-27L'].id,
      detectedAt: addMinutes(now, -14),
      isSimulated: true,
    },
  });

  const d2 = await prisma.disruption.create({
    data: {
      code: 'D-002',
      title: 'Aircraft Breakdown – AI-401 (VT-ANL)',
      description: 'Hydraulic pressure fault reported during pre-flight inspection at BOM Terminal 2.',
      category: 'INFRASTRUCTURE',
      severity: 'HIGH',
      priority: 2,
      status: 'PENDING_APPROVAL',
      location: 'BOM Terminal 2',
      rootAssetId: assetByCode['VT-ANL'].id,
      detectedAt: addMinutes(now, -31),
      isSimulated: true,
    },
  });

  const d3 = await prisma.disruption.create({
    data: {
      code: 'D-003',
      title: 'Railway Signal Failure – Mumbai–Pune Corridor',
      description: 'Block signal relay fault at Pune Block 4 causing mainline delays and cancellations.',
      category: 'INFRASTRUCTURE',
      severity: 'HIGH',
      priority: 2,
      status: 'PLANNING',
      location: 'Pune Block 4',
      rootAssetId: assetByCode['SIG-MBP-04'].id,
      detectedAt: addMinutes(now, -52),
      isSimulated: true,
    },
  });

  const d4 = await prisma.disruption.create({
    data: {
      code: 'D-004',
      title: 'Dense Fog – DEL Domestic Operations',
      description: 'Low RVR visibility on DEL Runway 28L forcing CAT-IIIB spacing delays.',
      category: 'WEATHER',
      severity: 'MEDIUM',
      priority: 3,
      status: 'EXECUTING',
      location: 'DEL Airport',
      rootAssetId: assetByCode['DEL-RWY-28L'].id,
      detectedAt: addMinutes(now, -75),
      isSimulated: true,
    },
  });

  const d5 = await prisma.disruption.create({
    data: {
      code: 'D-005',
      title: 'Crew Duty Limit – BOM Rotation',
      description: 'Inbound delay pushed cockpit crew close to 12h FDTL limit; resolved via standby crew swap.',
      category: 'CREW',
      severity: 'MEDIUM',
      priority: 3,
      status: 'RESOLVED',
      location: 'BOM',
      rootAssetId: assetByCode['VT-EXM'].id,
      detectedAt: addMinutes(now, -160),
      resolvedAt: addMinutes(now, -45),
      isSimulated: true,
    },
  });

  // Disruption Impacts
  await prisma.disruptionImpact.createMany({
    data: [
      { disruptionId: d1.id, flightId: flights[3].id, impactType: 'PRIMARY', serviceAction: 'DELAYED', estimatedDelayMin: 95, passengersAffected: 210, connectionsAtRisk: 34, crewAtRisk: 6, isSimulated: true },
      { disruptionId: d1.id, flightId: flights[4].id, impactType: 'CASCADING', serviceAction: 'DELAYED', estimatedDelayMin: 75, passengersAffected: 195, connectionsAtRisk: 22, crewAtRisk: 4, isSimulated: true },
      { disruptionId: d1.id, trainId: trains[10].id, impactType: 'CASCADING', serviceAction: 'DELAYED', estimatedDelayMin: 30, passengersAffected: 140, connectionsAtRisk: 19, crewAtRisk: 2, isSimulated: true },
      { disruptionId: d2.id, flightId: flights[0].id, impactType: 'PRIMARY', serviceAction: 'CANCELLED', estimatedDelayMin: 120, passengersAffected: 189, connectionsAtRisk: 24, crewAtRisk: 8, isSimulated: true },
      { disruptionId: d2.id, flightId: flights[1].id, impactType: 'CASCADING', serviceAction: 'DELAYED', estimatedDelayMin: 85, passengersAffected: 203, connectionsAtRisk: 31, crewAtRisk: 8, isSimulated: true },
      { disruptionId: d3.id, trainId: trains[0].id, impactType: 'PRIMARY', serviceAction: 'DELAYED', estimatedDelayMin: 55, passengersAffected: 312, connectionsAtRisk: 47, crewAtRisk: 4, isSimulated: true },
      { disruptionId: d3.id, trainId: trains[1].id, impactType: 'PRIMARY', serviceAction: 'CANCELLED', estimatedDelayMin: 90, passengersAffected: 285, connectionsAtRisk: 39, crewAtRisk: 4, isSimulated: true },
      { disruptionId: d4.id, flightId: flights[11].id, impactType: 'PRIMARY', serviceAction: 'DELAYED', estimatedDelayMin: 45, passengersAffected: 162, connectionsAtRisk: 14, crewAtRisk: 6, isSimulated: true },
    ],
  });

  // ── 7. Work Orders ──────────────────────────────────────────────────────────
  await prisma.workOrder.createMany({
    data: [
      {
        code: 'WO-1001',
        disruptionId: d3.id,
        assetId: assetByCode['SIG-MBP-04'].id,
        title: 'Replace Pune Block 4 Signal Relay Board',
        description: 'Fault code 0xE4 detected on interlocking relay module. Dispatch rail signaling crew.',
        priority: 'URGENT',
        status: 'IN_PROGRESS',
        assignedTeam: 'Central Rail Signal Team B',
        estimatedResolutionAt: addMinutes(now, 65),
        approvedByController: true,
        isSimulated: true,
      },
      {
        code: 'WO-1002',
        disruptionId: d2.id,
        assetId: assetByCode['VT-ANL'].id,
        title: 'Inspect B787-9 Hydraulic Actuator Line',
        description: 'Pre-flight hydraulic pressure drop below nominal threshold at BOM Gate 14.',
        priority: 'HIGH',
        status: 'OPEN',
        assignedTeam: 'BOM Line Maintenance Crew 2',
        estimatedResolutionAt: addMinutes(now, 140),
        approvedByController: false,
        isSimulated: true,
      },
      {
        code: 'WO-1003',
        disruptionId: null,
        assetId: assetByCode['SJ-TS04'].id,
        title: 'Traction Inverter Diagnostics on EMU-04',
        description: 'Scheduled fault inspection at Pune Yard.',
        priority: 'HIGH',
        status: 'OPEN',
        assignedTeam: 'Pune Rolling Stock Depot',
        estimatedResolutionAt: addMinutes(now, 180),
        approvedByController: false,
        isSimulated: true,
      },
    ],
  });

  // ── 8. Historical Agent Run, Recovery Plan, Options & Decision (for D-005) ──
  const sampleRun = await prisma.agentRun.create({
    data: {
      disruptionId: d5.id,
      agentName: 'DisruptionDetection',
      status: 'COMPLETED',
      inputJson: JSON.stringify({ event: 'FDTL alert on BOM rotation', crewCode: 'CRW-1006' }),
      outputJson: JSON.stringify({ code: 'D-005', category: 'CREW', severity: 'MEDIUM' }),
      nextAgent: 'ImpactAnalysis',
      confidence: 0.94,
      durationMs: 820,
      completedAt: addMinutes(now, -155),
      isSimulated: true,
    },
  });

  const histPlan = await prisma.recoveryPlan.create({
    data: {
      code: 'RP-000',
      disruptionId: d5.id,
      version: 1,
      status: 'EXECUTED',
      generatedByAgentRunId: sampleRun.id,
      isSimulated: true,
    },
  });

  const histOpt = await prisma.recoveryOption.create({
    data: {
      recoveryPlanId: histPlan.id,
      code: 'OPT-A',
      label: 'Standby Crew Swap at BOM',
      strategyType: 'ASSET_SWAP',
      summary: 'Assign standby cockpit crew from BOM base to preserve departure slot.',
      estimatedCost: 145000,
      expectedDelayMinutes: 18,
      passengersAffectedCount: 164,
      passengersRecoveredCount: 164,
      crewImpactSummary: 'Standby crew CRW-1010 assigned; original crew rested.',
      assetAvailabilitySummary: 'VT-EXM ready at BOM Gate 14.',
      validationStatus: 'VALID',
      constraintsJson: JSON.stringify([{ rule: 'CREW_FDTL_LIMIT', passed: true }]),
      confidenceScore: 0.91,
      advantagesJson: JSON.stringify(['Zero cancellations', '100% passenger recovery']),
      disadvantagesJson: JSON.stringify(['Minor standby callout cost']),
      actionsJson: JSON.stringify([{ type: 'CREW_SWAP', target: 'AI-805' }]),
      isSimulated: true,
    },
  });

  await prisma.recoveryPlan.update({
    where: { id: histPlan.id },
    data: { selectedOptionId: histOpt.id },
  });

  await prisma.controllerDecision.create({
    data: {
      recoveryPlanId: histPlan.id,
      recoveryOptionId: histOpt.id,
      controllerId: 'ctrl-01',
      controllerName: 'Senior Duty Controller',
      decision: 'APPROVED',
      rationale: 'Standby crew swap preserves BOM-DEL slot with zero misconnections.',
      isSimulated: true,
    },
  });

  // Pending plan stub for D-002 so Command Center KPI reflects 1 pending approval
  await prisma.recoveryPlan.create({
    data: {
      code: 'RP-001',
      disruptionId: d2.id,
      version: 1,
      status: 'PENDING_APPROVAL',
      isSimulated: true,
    },
  });

  // ── 9. Notifications ────────────────────────────────────────────────────────
  await prisma.notification.createMany({
    data: [
      {
        disruptionId: d2.id,
        passengerId: passengers[0].id,
        bookingId: createdBookings[0].id,
        channel: 'SMS',
        templateType: 'DELAY_ALERT',
        messageBody: '[SIMULATED] Alert: Flight AI-401 is impacted due to aircraft inspection. Recovery options are under review.',
        status: 'SIMULATED_SENT',
        sentAt: addMinutes(now, -20),
        isSimulated: true,
      },
      {
        disruptionId: d3.id,
        passengerId: passengers[2].id,
        bookingId: createdBookings[2].id,
        channel: 'EMAIL',
        templateType: 'DELAY_ALERT',
        messageBody: '[SIMULATED] Notice: Train SJ-14 on Mumbai–Pune corridor is delayed by ~55 minutes due to signal maintenance.',
        status: 'QUEUED',
        isSimulated: true,
      },
    ],
  });

  // ── 10. Audit Logs ──────────────────────────────────────────────────────────
  await prisma.auditLog.createMany({
    data: [
      {
        disruptionId: d1.id,
        actorType: 'SYSTEM',
        actorId: 'seed-orchestrator',
        action: 'DISRUPTION_CREATED',
        entityType: 'Disruption',
        entityId: d1.id,
        detailsJson: JSON.stringify({ code: 'D-001', severity: 'CRITICAL', simulated: true }),
        isSimulated: true,
      },
      {
        disruptionId: d3.id,
        actorType: 'CONTROLLER',
        actorId: 'ctrl-01',
        action: 'WORK_ORDER_CREATED',
        entityType: 'WorkOrder',
        entityId: 'WO-1001',
        detailsJson: JSON.stringify({ assetCode: 'SIG-MBP-04', priority: 'URGENT', simulated: true }),
        isSimulated: true,
      },
      {
        disruptionId: d5.id,
        actorType: 'CONTROLLER',
        actorId: 'ctrl-01',
        action: 'PLAN_APPROVED',
        entityType: 'RecoveryPlan',
        entityId: histPlan.id,
        detailsJson: JSON.stringify({ code: 'RP-000', decision: 'APPROVED', simulated: true }),
        isSimulated: true,
      },
    ],
  });

  console.log('Seed complete: 58 assets, 40 flights, 30 trains, 90 crew, 160 passengers, 210 bookings, 5 disruptions.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
