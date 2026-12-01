import * as XLSX from 'xlsx';
import { prisma } from '../db/prisma.js';
import { AppError } from '../middleware/errorHandler.js';
import { auditService } from './audit.service.js';
import { locationProvider } from './providers/locationProvider.js';
import { impactAnalysisService } from './impactAnalysis.service.js';
import { agentOrchestrator } from '../agents/agentOrchestrator.js';

export type ImportEntityType = 'FLIGHTS' | 'AIRCRAFT' | 'PASSENGERS' | 'CREW' | 'AIRPORTS' | 'RAILWAY' | 'ASSETS' | 'DISRUPTIONS';

export interface ImportRowValidation {
  rowNumber: number;
  raw: Record<string, string>;
  mapped: Record<string, string>;
  status: 'VALID_NEW' | 'VALID_UPDATE' | 'DUPLICATE' | 'INVALID';
  errors: string[];
}

export interface ImportPreviewResult {
  entityType: ImportEntityType;
  fileName: string;
  fileFormat: 'CSV' | 'XLSX';
  detectedColumns: string[];
  targetFields: Array<{ key: string; label: string; required: boolean }>;
  columnMapping: Record<string, string>; // targetField -> sourceColumn
  totalRows: number;
  acceptedCount: number;
  updateCount: number;
  rejectedCount: number;
  duplicateCount: number;
  rows: ImportRowValidation[];
}

const TARGET_FIELDS: Record<ImportEntityType, Array<{ key: string; label: string; required: boolean; synonyms: string[] }>> = {
  FLIGHTS: [
    { key: 'flightNumber', label: 'Flight Number', required: true, synonyms: ['flight', 'flight_number', 'flight_no', 'flt', 'flightnumber'] },
    { key: 'airline', label: 'Airline', required: true, synonyms: ['airline', 'carrier', 'operator'] },
    { key: 'flightDate', label: 'Flight Date', required: false, synonyms: ['date', 'flight_date', 'flightdate'] },
    { key: 'origin', label: 'Origin Airport', required: true, synonyms: ['origin', 'origin_airport', 'from', 'dep_airport', 'src'] },
    { key: 'destination', label: 'Destination Airport', required: true, synonyms: ['destination', 'dest', 'destination_airport', 'to', 'arr_airport'] },
    { key: 'scheduledDep', label: 'Scheduled Departure', required: true, synonyms: ['scheduled_dep', 'scheduled_departure', 'std', 'dep_time', 'departure'] },
    { key: 'scheduledArr', label: 'Scheduled Arrival', required: true, synonyms: ['scheduled_arr', 'scheduled_arrival', 'sta', 'arr_time', 'arrival'] },
    { key: 'aircraftCode', label: 'Aircraft ID', required: false, synonyms: ['aircraft_id', 'aircraft', 'tail', 'reg', 'aircraft_code'] },
    { key: 'aircraftType', label: 'Aircraft Type', required: false, synonyms: ['aircraft_type', 'equipment', 'type'] },
    { key: 'terminal', label: 'Terminal', required: false, synonyms: ['terminal', 'term'] },
    { key: 'gate', label: 'Gate', required: false, synonyms: ['gate'] },
    { key: 'status', label: 'Flight Status', required: false, synonyms: ['status', 'flight_status'] },
    { key: 'delayMinutes', label: 'Delay (min)', required: false, synonyms: ['delay_minutes', 'delay', 'delay_min'] },
  ],
  AIRCRAFT: [
    { key: 'aircraftCode', label: 'Aircraft ID', required: true, synonyms: ['aircraft_id', 'aircraft', 'code', 'tail', 'reg'] },
    { key: 'aircraftType', label: 'Aircraft Type', required: true, synonyms: ['aircraft_type', 'subtype', 'model', 'type'] },
    { key: 'capacity', label: 'Capacity', required: false, synonyms: ['capacity', 'seats'] },
    { key: 'status', label: 'Current Status', required: true, synonyms: ['status', 'current_status', 'state'] },
    { key: 'assignedFlight', label: 'Assigned Flight', required: false, synonyms: ['assigned_flight', 'flight', 'flight_number'] },
    { key: 'availability', label: 'Availability', required: false, synonyms: ['availability', 'available'] },
    { key: 'turnaroundMin', label: 'Turnaround Time (min)', required: false, synonyms: ['turnaround', 'turnaround_time', 'turnaround_min'] },
    { key: 'location', label: 'Location', required: false, synonyms: ['location', 'base', 'airport'] },
  ],
  PASSENGERS: [
    { key: 'bookingId', label: 'Booking ID / PNR', required: true, synonyms: ['booking_id', 'pnr', 'booking', 'record_locator'] },
    { key: 'passengerId', label: 'Passenger ID', required: true, synonyms: ['passenger_id', 'pax_id', 'id'] },
    { key: 'fullName', label: 'Passenger Name', required: false, synonyms: ['name', 'full_name', 'passenger_name', 'pax_name'] },
    { key: 'email', label: 'Email', required: false, synonyms: ['email', 'contact_email'] },
    { key: 'phone', label: 'Phone', required: false, synonyms: ['phone', 'mobile', 'contact_phone'] },
    { key: 'flightNumber', label: 'Flight Number', required: false, synonyms: ['flight_number', 'flight', 'flight_no'] },
    { key: 'trainNumber', label: 'Train Number', required: false, synonyms: ['train_number', 'train', 'train_no'] },
    { key: 'seatNumber', label: 'Seat Number', required: false, synonyms: ['seat_number', 'seat'] },
    { key: 'seatClass', label: 'Seat / Cabin Class', required: false, synonyms: ['seat_class', 'cabin', 'class'] },
    { key: 'bookingStatus', label: 'Booking Status', required: false, synonyms: ['booking_status', 'status'] },
    { key: 'connectingPnr', label: 'Connecting PNR', required: false, synonyms: ['connecting_pnr', 'connection_pnr', 'connection_booking'] },
    { key: 'passengerCount', label: 'Passenger Count', required: false, synonyms: ['passenger_count', 'pax_count', 'count'] },
    { key: 'connectingFlight', label: 'Connecting Flight', required: false, synonyms: ['connecting_flight', 'connection', 'next_flight'] },
    { key: 'specialNeeds', label: 'Special Assistance', required: false, synonyms: ['special_assistance', 'special_needs', 'prm', 'ssr'] },
    { key: 'priority', label: 'Passenger Priority / Tier', required: false, synonyms: ['priority', 'tier', 'passenger_priority'] },
  ],
  CREW: [
    { key: 'crewId', label: 'Crew ID', required: true, synonyms: ['crew_id', 'employee_code', 'emp_id', 'id'] },
    { key: 'name', label: 'Crew Name', required: false, synonyms: ['name', 'crew_name', 'full_name'] },
    { key: 'assignedFlight', label: 'Assigned Flight', required: false, synonyms: ['assigned_flight', 'flight', 'flight_number'] },
    { key: 'assignedTrain', label: 'Assigned Train', required: false, synonyms: ['assigned_train', 'train', 'train_number'] },
    { key: 'qualification', label: 'Qualification / Role', required: true, synonyms: ['qualification', 'role', 'rank', 'type'] },
    { key: 'dutyStart', label: 'Duty Start', required: true, synonyms: ['duty_start', 'start_time', 'sign_on'] },
    { key: 'dutyEnd', label: 'Duty End', required: true, synonyms: ['duty_end', 'end_time', 'sign_off'] },
    { key: 'dutyHoursUsed', label: 'Duty Hours Used', required: false, synonyms: ['duty_hours_used', 'hours_used', 'hours_logged'] },
    { key: 'availability', label: 'Availability / Status', required: true, synonyms: ['availability', 'status', 'state'] },
    { key: 'baseLocation', label: 'Base Location', required: false, synonyms: ['base', 'base_location', 'location'] },
  ],
  AIRPORTS: [
    { key: 'code', label: 'Airport / Station Code', required: true, synonyms: ['code', 'iata', 'airport_code', 'station_code'] },
    { key: 'name', label: 'Name', required: true, synonyms: ['name', 'airport_name', 'station_name'] },
    { key: 'latitude', label: 'Latitude', required: true, synonyms: ['latitude', 'lat'] },
    { key: 'longitude', label: 'Longitude', required: true, synonyms: ['longitude', 'lon', 'lng'] },
    { key: 'type', label: 'Type (AIRPORT/RAILWAY)', required: false, synonyms: ['type', 'hub_type'] },
  ],
  RAILWAY: [
    { key: 'trainNumber', label: 'Train Number', required: true, synonyms: ['train_number', 'train_no', 'train'] },
    { key: 'operator', label: 'Operator', required: true, synonyms: ['operator', 'railway', 'zone'] },
    { key: 'line', label: 'Line / Corridor', required: false, synonyms: ['line', 'corridor', 'route'] },
    { key: 'originStation', label: 'Origin Station', required: true, synonyms: ['origin', 'origin_station', 'from'] },
    { key: 'destStation', label: 'Destination Station', required: true, synonyms: ['destination', 'dest_station', 'to'] },
    { key: 'scheduledDep', label: 'Scheduled Departure', required: true, synonyms: ['scheduled_dep', 'departure', 'std'] },
    { key: 'scheduledArr', label: 'Scheduled Arrival', required: true, synonyms: ['scheduled_arr', 'arrival', 'sta'] },
    { key: 'status', label: 'Status', required: false, synonyms: ['status', 'running_status'] },
    { key: 'delayMinutes', label: 'Delay (min)', required: false, synonyms: ['delay_minutes', 'delay', 'delay_min'] },
    { key: 'trainsetCode', label: 'Trainset Asset Code', required: false, synonyms: ['trainset_code', 'trainset', 'asset_code'] },
  ],
  ASSETS: [
    { key: 'code', label: 'Asset Code', required: true, synonyms: ['code', 'asset_code', 'asset_id', 'id'] },
    { key: 'type', label: 'Asset Type', required: true, synonyms: ['type', 'asset_type'] },
    { key: 'subtype', label: 'Subtype / Model', required: false, synonyms: ['subtype', 'model', 'name'] },
    { key: 'location', label: 'Location', required: true, synonyms: ['location', 'station', 'airport', 'hub'] },
    { key: 'healthScore', label: 'Health Score (0-100)', required: false, synonyms: ['health', 'health_score', 'score'] },
    { key: 'status', label: 'Status', required: true, synonyms: ['status', 'state'] },
  ],
  DISRUPTIONS: [
    { key: 'code', label: 'Disruption Code', required: false, synonyms: ['code', 'disruption_code', 'id'] },
    { key: 'title', label: 'Title', required: true, synonyms: ['title', 'name', 'incident'] },
    { key: 'location', label: 'Location Code', required: true, synonyms: ['location', 'location_code', 'hub', 'airport', 'station'] },
    { key: 'category', label: 'Category', required: true, synonyms: ['category', 'type'] },
    { key: 'severity', label: 'Severity', required: true, synonyms: ['severity', 'priority_level'] },
    { key: 'expectedDurationMin', label: 'Expected Duration (min)', required: false, synonyms: ['expected_duration_min', 'duration', 'duration_min'] },
    { key: 'scenarioType', label: 'Scenario Type', required: false, synonyms: ['scenario_type', 'scenario'] },
    { key: 'rootAssetCode', label: 'Root Asset Code', required: false, synonyms: ['root_asset_code', 'asset_code', 'root_asset'] },
    { key: 'description', label: 'Description', required: false, synonyms: ['description', 'details', 'notes'] },
  ],
};

function normalizeKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}

function parseSpreadsheetBuffer(buffer: Buffer, fileName: string): {
  fileFormat: 'CSV' | 'XLSX';
  columns: string[];
  rawRows: Array<Record<string, string>>;
} {
  const lower = fileName.toLowerCase();
  const fileFormat: 'CSV' | 'XLSX' = lower.endsWith('.xlsx') || lower.endsWith('.xls') ? 'XLSX' : 'CSV';

  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    throw new AppError(400, 'Uploaded file contains no worksheets or rows.', 'EMPTY_IMPORT_FILE');
  }
  const sheet = workbook.Sheets[firstSheet];
  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  if (jsonRows.length === 0) {
    throw new AppError(400, 'Uploaded file has headers but zero data rows.', 'EMPTY_IMPORT_FILE');
  }

  const columns = Object.keys(jsonRows[0]);
  const rawRows = jsonRows.map((row) => {
    const out: Record<string, string> = {};
    for (const col of columns) {
      const val = row[col];
      if (val instanceof Date) {
        out[col] = val.toISOString();
      } else {
        out[col] = String(val ?? '').trim();
      }
    }
    return out;
  });

  return { fileFormat, columns, rawRows };
}

function autoDetectMapping(entityType: ImportEntityType, columns: string[], customMapping?: Record<string, string>): Record<string, string> {
  const fields = TARGET_FIELDS[entityType];
  const mapping: Record<string, string> = {};
  const normalizedCols = columns.map((c) => ({ raw: c, norm: normalizeKey(c) }));

  for (const field of fields) {
    if (customMapping && customMapping[field.key] && columns.includes(customMapping[field.key])) {
      mapping[field.key] = customMapping[field.key];
      continue;
    }
    const exactOrSyn = normalizedCols.find(
      (c) => c.norm === normalizeKey(field.key) || field.synonyms.includes(c.norm)
    );
    if (exactOrSyn) {
      mapping[field.key] = exactOrSyn.raw;
    }
  }
  return mapping;
}

function isValidAirportOrStationCode(code: string): boolean {
  return /^[A-Z0-9]{2,6}$/.test(code.trim().toUpperCase());
}

function parseDateSafe(val: string, fallbackDate?: string): Date | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  // Support HH:MM combined with flightDate
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const datePart = fallbackDate && !Number.isNaN(Date.parse(fallbackDate))
      ? new Date(fallbackDate).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const d = new Date(`${datePart}T${trimmed.length === 5 ? `${trimmed}:00` : trimmed}Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const dataImportService = {
  getSupportedFormatsAndFields() {
    return {
      formats: ['CSV', 'XLSX'],
      entities: Object.entries(TARGET_FIELDS).map(([entityType, fields]) => ({
        entityType,
        fields: fields.map((f) => ({ key: f.key, label: f.label, required: f.required })),
      })),
    };
  },

  async previewImport(params: {
    buffer: Buffer;
    fileName: string;
    entityType: ImportEntityType;
    customMapping?: Record<string, string>;
  }): Promise<ImportPreviewResult> {
    const { fileFormat, columns, rawRows } = parseSpreadsheetBuffer(params.buffer, params.fileName);
    const columnMapping = autoDetectMapping(params.entityType, columns, params.customMapping);
    const fields = TARGET_FIELDS[params.entityType];

    // Load existing user-uploaded (isSimulated: false) keys for duplicate/update & reference validation
    const [existingFlights, existingTrains, existingAssets, existingBookings, existingCrew, existingDisruptions] = await Promise.all([
      prisma.flight.findMany({ where: { isSimulated: false }, select: { flightNumber: true } }),
      prisma.train.findMany({ where: { isSimulated: false }, select: { trainNumber: true } }),
      prisma.asset.findMany({ where: { isSimulated: false }, select: { code: true } }),
      prisma.booking.findMany({ where: { isSimulated: false }, select: { pnr: true } }),
      prisma.crewMember.findMany({ where: { isSimulated: false }, select: { employeeCode: true } }),
      prisma.disruption.findMany({ where: { isSimulated: false }, select: { code: true } }),
    ]);

    const flightSet = new Set(existingFlights.map((f) => f.flightNumber.toUpperCase()));
    const trainSet = new Set(existingTrains.map((t) => t.trainNumber.toUpperCase()));
    const assetSet = new Set(existingAssets.map((a) => a.code.toUpperCase()));
    const bookingSet = new Set(existingBookings.map((b) => b.pnr.toUpperCase()));
    const crewSet = new Set(existingCrew.map((c) => c.employeeCode.toUpperCase()));
    const disruptionSet = new Set(existingDisruptions.map((d) => d.code.toUpperCase()));

    const seenInFile = new Set<string>();
    const rows: ImportRowValidation[] = [];
    let acceptedCount = 0;
    let updateCount = 0;
    let rejectedCount = 0;
    let duplicateCount = 0;

    rawRows.forEach((raw, idx) => {
      const mapped: Record<string, string> = {};
      for (const f of fields) {
        const srcCol = columnMapping[f.key];
        mapped[f.key] = srcCol ? (raw[srcCol] ?? '').trim() : '';
      }

      const errors: string[] = [];
      for (const f of fields) {
        if (f.required && !mapped[f.key]) {
          errors.push(`Missing required field: ${f.label}`);
        }
      }

      let dedupKey = '';
      let existsInDb = false;

      if (params.entityType === 'FLIGHTS') {
        const flt = mapped.flightNumber.toUpperCase();
        dedupKey = flt;
        existsInDb = flightSet.has(flt);
        if (mapped.origin && !isValidAirportOrStationCode(mapped.origin)) errors.push(`Invalid origin code: ${mapped.origin}`);
        if (mapped.destination && !isValidAirportOrStationCode(mapped.destination)) errors.push(`Invalid destination code: ${mapped.destination}`);
        if (mapped.scheduledDep && !parseDateSafe(mapped.scheduledDep, mapped.flightDate)) errors.push(`Invalid scheduled departure: ${mapped.scheduledDep}`);
        if (mapped.scheduledArr && !parseDateSafe(mapped.scheduledArr, mapped.flightDate)) errors.push(`Invalid scheduled arrival: ${mapped.scheduledArr}`);
      } else if (params.entityType === 'AIRCRAFT') {
        dedupKey = mapped.aircraftCode.toUpperCase();
        existsInDb = assetSet.has(dedupKey);
      } else if (params.entityType === 'PASSENGERS') {
        dedupKey = mapped.bookingId.toUpperCase();
        existsInDb = bookingSet.has(dedupKey);
        const flt = mapped.flightNumber.toUpperCase();
        const trn = mapped.trainNumber.toUpperCase();
        if (!flt && !trn) {
          errors.push('Either Flight Number or Train Number is required');
        }
        if (flt && flightSet.size > 0 && !flightSet.has(flt)) {
          errors.push(`Flight reference ${flt} not found in uploaded flights`);
        }
        if (trn && trainSet.size > 0 && !trainSet.has(trn)) {
          errors.push(`Train reference ${trn} not found in uploaded trains`);
        }
      } else if (params.entityType === 'CREW') {
        dedupKey = mapped.crewId.toUpperCase();
        existsInDb = crewSet.has(dedupKey);
        if (mapped.dutyStart && !parseDateSafe(mapped.dutyStart)) errors.push(`Invalid duty start: ${mapped.dutyStart}`);
        if (mapped.dutyEnd && !parseDateSafe(mapped.dutyEnd)) errors.push(`Invalid duty end: ${mapped.dutyEnd}`);
      } else if (params.entityType === 'AIRPORTS') {
        dedupKey = mapped.code.toUpperCase();
        if (mapped.latitude && !Number.isFinite(Number(mapped.latitude))) errors.push('Invalid latitude');
        if (mapped.longitude && !Number.isFinite(Number(mapped.longitude))) errors.push('Invalid longitude');
      } else if (params.entityType === 'RAILWAY') {
        dedupKey = mapped.trainNumber.toUpperCase();
        existsInDb = trainSet.has(dedupKey);
        if (mapped.scheduledDep && !parseDateSafe(mapped.scheduledDep)) errors.push(`Invalid departure: ${mapped.scheduledDep}`);
        if (mapped.scheduledArr && !parseDateSafe(mapped.scheduledArr)) errors.push(`Invalid arrival: ${mapped.scheduledArr}`);
      } else if (params.entityType === 'ASSETS') {
        dedupKey = mapped.code.toUpperCase();
        existsInDb = assetSet.has(dedupKey);
      } else if (params.entityType === 'DISRUPTIONS') {
        dedupKey = (mapped.code || `${mapped.location}-${mapped.title}`).toUpperCase();
        existsInDb = Boolean(mapped.code && disruptionSet.has(mapped.code.toUpperCase()));
      }

      let status: ImportRowValidation['status'] = 'VALID_NEW';
      if (errors.length > 0) {
        status = 'INVALID';
        rejectedCount++;
      } else if (dedupKey && seenInFile.has(dedupKey)) {
        status = 'DUPLICATE';
        duplicateCount++;
      } else {
        if (dedupKey) seenInFile.add(dedupKey);
        if (existsInDb) {
          status = 'VALID_UPDATE';
          updateCount++;
        } else {
          status = 'VALID_NEW';
          acceptedCount++;
        }
      }

      rows.push({
        rowNumber: idx + 1,
        raw,
        mapped,
        status,
        errors,
      });
    });

    return {
      entityType: params.entityType,
      fileName: params.fileName,
      fileFormat,
      detectedColumns: columns,
      targetFields: fields.map((f) => ({ key: f.key, label: f.label, required: f.required })),
      columnMapping,
      totalRows: rawRows.length,
      acceptedCount,
      updateCount,
      rejectedCount,
      duplicateCount,
      rows,
    };
  },

  async confirmImport(params: {
    preview: ImportPreviewResult;
    workspaceId?: string;
  }) {
    const workspaceId = params.workspaceId ?? 'default';
    const { preview } = params;
    const validRows = preview.rows.filter((r) => r.status === 'VALID_NEW' || r.status === 'VALID_UPDATE');

    let importedNew = 0;
    let updatedExisting = 0;

    for (const row of validRows) {
      const m = row.mapped;
      if (preview.entityType === 'FLIGHTS') {
        const flightNumber = m.flightNumber.toUpperCase();
        const dep = parseDateSafe(m.scheduledDep, m.flightDate) ?? new Date();
        const arr = parseDateSafe(m.scheduledArr, m.flightDate) ?? new Date(dep.getTime() + 2 * 3600_000);
        const delayMinutes = m.delayMinutes ? Math.max(0, Math.round(Number(m.delayMinutes) || 0)) : 0;
        const estDep = new Date(dep.getTime() + delayMinutes * 60_000);
        const estArr = new Date(arr.getTime() + delayMinutes * 60_000);
        const status = (m.status || (delayMinutes > 0 ? 'DELAYED' : 'SCHEDULED')).toUpperCase();

        let aircraftAssetId: string | undefined;
        if (m.aircraftCode) {
          const acCode = m.aircraftCode.toUpperCase();
          const ac = await prisma.asset.upsert({
            where: { code: acCode },
            create: {
              code: acCode,
              name: `${m.aircraftType || 'Aircraft'} ${acCode}`,
              type: 'AIRCRAFT',
              subtype: m.aircraftType || 'Commercial Jet',
              location: m.origin.toUpperCase(),
              status: 'OPERATIONAL',
              healthScore: 100,
              isSimulated: false,
            },
            update: {
              subtype: m.aircraftType || undefined,
              isSimulated: false,
            },
          });
          aircraftAssetId = ac.id;
        }

        const existing = await prisma.flight.findUnique({ where: { flightNumber } });
        if (existing) {
          await prisma.flight.update({
            where: { flightNumber },
            data: {
              airline: m.airline,
              origin: m.origin.toUpperCase(),
              destination: m.destination.toUpperCase(),
              scheduledDep: dep,
              scheduledArr: arr,
              estimatedDep: estDep,
              estimatedArr: estArr,
              delayMinutes,
              status,
              aircraftAssetId: aircraftAssetId ?? existing.aircraftAssetId,
              isSimulated: false,
            },
          });
          updatedExisting++;
        } else {
          await prisma.flight.create({
            data: {
              flightNumber,
              airline: m.airline,
              origin: m.origin.toUpperCase(),
              destination: m.destination.toUpperCase(),
              scheduledDep: dep,
              scheduledArr: arr,
              estimatedDep: estDep,
              estimatedArr: estArr,
              delayMinutes,
              status,
              aircraftAssetId,
              isSimulated: false,
            },
          });
          importedNew++;
        }
      } else if (preview.entityType === 'AIRCRAFT') {
        const code = m.aircraftCode.toUpperCase();
        const status = (m.status || 'OPERATIONAL').toUpperCase();
        const existing = await prisma.asset.findUnique({ where: { code } });
        if (existing) {
          await prisma.asset.update({
            where: { code },
            data: {
              subtype: m.aircraftType,
              location: (m.location || existing.location).toUpperCase(),
              status,
              isSimulated: false,
            },
          });
          updatedExisting++;
        } else {
          await prisma.asset.create({
            data: {
              code,
              name: `${m.aircraftType} (${code})`,
              type: 'AIRCRAFT',
              subtype: m.aircraftType,
              location: (m.location || 'UNSPECIFIED').toUpperCase(),
              status,
              healthScore: status === 'OPERATIONAL' ? 100 : 65,
              isSimulated: false,
            },
          });
          importedNew++;
        }
      } else if (preview.entityType === 'PASSENGERS') {
        const pnr = m.bookingId.toUpperCase();
        const email = (m.email || `${m.passengerId.toLowerCase()}@user-import.local`).toLowerCase();
        const phone = m.phone || 'Not provided';
        const fullName = m.fullName || `Passenger ${m.passengerId}`;
        const flight = m.flightNumber
          ? await prisma.flight.findUnique({ where: { flightNumber: m.flightNumber.toUpperCase() } })
          : null;
        const train = m.trainNumber
          ? await prisma.train.findUnique({ where: { trainNumber: m.trainNumber.toUpperCase() } })
          : null;
        const connectingBooking = m.connectingPnr
          ? await prisma.booking.findUnique({ where: { pnr: m.connectingPnr.toUpperCase() } })
          : null;

        const priorityUpper = (m.priority || 'STANDARD').toUpperCase();
        const seatClass = (
          m.seatClass ||
          (priorityUpper === 'VIP' ? 'FIRST' : priorityUpper === 'GOLD' ? 'BUSINESS' : train ? 'CHAIR_CAR' : 'ECONOMY')
        ).toUpperCase();
        const seatNumber = m.seatNumber || 'Not provided';

        const inferredStatus =
          flight?.status === 'CANCELLED' || train?.status === 'CANCELLED'
            ? 'DISRUPTED'
            : flight?.status === 'DELAYED' || train?.status === 'DELAYED'
            ? 'AT_RISK'
            : 'CONFIRMED';
        const bookingStatus = (m.bookingStatus || inferredStatus).toUpperCase();

        const specialNeedsVal =
          m.specialNeeds && !['no', 'false', 'none', '0', ''].includes(m.specialNeeds.toLowerCase())
            ? m.specialNeeds
            : null;

        const passenger = await prisma.passenger.upsert({
          where: { email },
          create: {
            fullName,
            email,
            phone,
            tier: priorityUpper,
            specialNeeds: specialNeedsVal,
            isSimulated: false,
          },
          update: {
            fullName,
            phone,
            tier: priorityUpper,
            specialNeeds: specialNeedsVal,
            isSimulated: false,
          },
        });

        const existingBooking = await prisma.booking.findUnique({ where: { pnr } });
        if (existingBooking) {
          await prisma.booking.update({
            where: { pnr },
            data: {
              passengerId: passenger.id,
              flightId: flight?.id ?? existingBooking.flightId,
              trainId: train?.id ?? existingBooking.trainId,
              seatClass,
              seatNumber,
              connectionBookingId: connectingBooking?.id ?? existingBooking.connectionBookingId,
              status: bookingStatus,
              isSimulated: false,
            },
          });
          updatedExisting++;
        } else {
          await prisma.booking.create({
            data: {
              pnr,
              passengerId: passenger.id,
              flightId: flight?.id ?? null,
              trainId: train?.id ?? null,
              seatClass,
              seatNumber,
              connectionBookingId: connectingBooking?.id ?? null,
              status: bookingStatus,
              isSimulated: false,
            },
          });
          importedNew++;
        }
      } else if (preview.entityType === 'CREW') {
        const employeeCode = m.crewId.toUpperCase();
        const flight = m.assignedFlight
          ? await prisma.flight.findUnique({ where: { flightNumber: m.assignedFlight.toUpperCase() } })
          : null;
        const train = m.assignedTrain
          ? await prisma.train.findUnique({ where: { trainNumber: m.assignedTrain.toUpperCase() } })
          : null;
        const start = parseDateSafe(m.dutyStart);
        const end = parseDateSafe(m.dutyEnd);
        const maxDutyHours = start && end ? Math.max(1, Math.round(((end.getTime() - start.getTime()) / 3600_000) * 10) / 10) : 12;
        const dutyHoursUsed = m.dutyHoursUsed ? Math.max(0, Number(m.dutyHoursUsed) || 0) : 0;

        const existing = await prisma.crewMember.findUnique({ where: { employeeCode } });
        if (existing) {
          await prisma.crewMember.update({
            where: { employeeCode },
            data: {
              name: m.name || existing.name,
              role: m.qualification.toUpperCase(),
              baseLocation: (m.baseLocation || existing.baseLocation).toUpperCase(),
              status: m.availability.toUpperCase(),
              maxDutyHours,
              dutyHoursUsed,
              assignedFlightId: flight?.id ?? existing.assignedFlightId,
              assignedTrainId: train?.id ?? existing.assignedTrainId,
              isSimulated: false,
            },
          });
          updatedExisting++;
        } else {
          await prisma.crewMember.create({
            data: {
              employeeCode,
              name: m.name || `Crew ${employeeCode}`,
              role: m.qualification.toUpperCase(),
              baseLocation: (m.baseLocation || 'UNSPECIFIED').toUpperCase(),
              status: m.availability.toUpperCase(),
              maxDutyHours,
              dutyHoursUsed,
              assignedFlightId: flight?.id ?? null,
              assignedTrainId: train?.id ?? null,
              isSimulated: false,
            },
          });
          importedNew++;
        }
      } else if (preview.entityType === 'AIRPORTS') {
        locationProvider.registerCustom({
          code: m.code.toUpperCase(),
          name: m.name,
          type: m.type?.toUpperCase() === 'RAILWAY' ? 'RAILWAY' : 'AIRPORT',
          latitude: Number(m.latitude),
          longitude: Number(m.longitude),
        });
        importedNew++;
      } else if (preview.entityType === 'RAILWAY') {
        const trainNumber = m.trainNumber.toUpperCase();
        const dep = parseDateSafe(m.scheduledDep) ?? new Date();
        const arr = parseDateSafe(m.scheduledArr) ?? new Date(dep.getTime() + 3 * 3600_000);
        const delayMinutes = m.delayMinutes ? Math.max(0, Math.round(Number(m.delayMinutes) || 0)) : 0;
        const estDep = new Date(dep.getTime() + delayMinutes * 60_000);
        const estArr = new Date(arr.getTime() + delayMinutes * 60_000);
        const trainset = m.trainsetCode
          ? await prisma.asset.findUnique({ where: { code: m.trainsetCode.toUpperCase() } })
          : null;
        const status = (m.status || (delayMinutes > 0 ? 'DELAYED' : 'SCHEDULED')).toUpperCase();
        const existing = await prisma.train.findUnique({ where: { trainNumber } });
        if (existing) {
          await prisma.train.update({
            where: { trainNumber },
            data: {
              operator: m.operator,
              line: m.line || 'User Uploaded Corridor',
              originStation: m.originStation.toUpperCase(),
              destStation: m.destStation.toUpperCase(),
              scheduledDep: dep,
              scheduledArr: arr,
              estimatedDep: estDep,
              estimatedArr: estArr,
              delayMinutes,
              status,
              trainsetAssetId: trainset?.id ?? existing.trainsetAssetId,
              isSimulated: false,
            },
          });
          updatedExisting++;
        } else {
          await prisma.train.create({
            data: {
              trainNumber,
              operator: m.operator,
              line: m.line || 'User Uploaded Corridor',
              originStation: m.originStation.toUpperCase(),
              destStation: m.destStation.toUpperCase(),
              scheduledDep: dep,
              scheduledArr: arr,
              estimatedDep: estDep,
              estimatedArr: estArr,
              delayMinutes,
              status,
              trainsetAssetId: trainset?.id ?? null,
              isSimulated: false,
            },
          });
          importedNew++;
        }
      } else if (preview.entityType === 'ASSETS') {
        const code = m.code.toUpperCase();
        const existing = await prisma.asset.findUnique({ where: { code } });
        const healthScore = m.healthScore ? Math.min(100, Math.max(0, Number(m.healthScore))) : 100;
        if (existing) {
          await prisma.asset.update({
            where: { code },
            data: {
              type: m.type.toUpperCase(),
              subtype: m.subtype || existing.subtype,
              location: m.location.toUpperCase(),
              healthScore,
              status: m.status.toUpperCase(),
              isSimulated: false,
            },
          });
          updatedExisting++;
        } else {
          await prisma.asset.create({
            data: {
              code,
              name: `${m.subtype || m.type} (${code})`,
              type: m.type.toUpperCase(),
              subtype: m.subtype || m.type,
              location: m.location.toUpperCase(),
              healthScore,
              status: m.status.toUpperCase(),
              isSimulated: false,
            },
          });
          importedNew++;
        }
      } else if (preview.entityType === 'DISRUPTIONS') {
        const code = (m.code || `USR-${Date.now().toString().slice(-5)}-${importedNew + 1}`).toUpperCase();
        const rootAsset = m.rootAssetCode
          ? await prisma.asset.findUnique({ where: { code: m.rootAssetCode.toUpperCase() } })
          : null;
        const expectedDurationMin = m.expectedDurationMin ? Math.max(15, Number(m.expectedDurationMin) || 120) : 120;
        const sev = m.severity.toUpperCase();
        const priority = sev === 'CRITICAL' ? 1 : sev === 'HIGH' ? 2 : sev === 'MEDIUM' ? 3 : 4;
        const existing = await prisma.disruption.findUnique({ where: { code } });
        let disruptionId: string;
        if (existing) {
          const updated = await prisma.disruption.update({
            where: { code },
            data: {
              title: m.title,
              description: m.description || m.title,
              category: m.category.toUpperCase(),
              scenarioType: m.scenarioType ? m.scenarioType.toUpperCase() : existing.scenarioType,
              severity: sev,
              priority,
              location: m.location.toUpperCase(),
              expectedDurationMin,
              rootAssetId: rootAsset?.id ?? existing.rootAssetId,
              isSimulated: false,
            },
          });
          disruptionId = updated.id;
          updatedExisting++;
        } else {
          const created = await prisma.disruption.create({
            data: {
              code,
              title: m.title,
              description: m.description || m.title,
              category: m.category.toUpperCase(),
              scenarioType: m.scenarioType ? m.scenarioType.toUpperCase() : null,
              severity: sev,
              priority,
              status: 'DETECTED',
              location: m.location.toUpperCase(),
              expectedDurationMin,
              rootAssetId: rootAsset?.id ?? null,
              detectedAt: new Date(),
              isSimulated: false,
            },
          });
          disruptionId = created.id;
          importedNew++;
        }
        // Run Impact Analysis + 6-Agent Pipeline so Recovery Plans, Approval Workspace, Work Orders & Agent Runs populate automatically (never auto-approved)
        await impactAnalysisService.analyzeDisruption(disruptionId);
        await agentOrchestrator.orchestrateDisruption(disruptionId);
      }
    }

    const errorSummary = preview.rows
      .filter((r) => r.status === 'INVALID' || r.status === 'DUPLICATE')
      .slice(0, 25)
      .map((r) => ({ rowNumber: r.rowNumber, status: r.status, errors: r.errors }));

    const batch = await prisma.dataImportBatch.create({
      data: {
        workspaceId,
        entityType: preview.entityType,
        fileName: preview.fileName,
        fileFormat: preview.fileFormat,
        totalRows: preview.totalRows,
        acceptedCount: importedNew + updatedExisting,
        rejectedCount: preview.rejectedCount,
        duplicateCount: preview.duplicateCount,
        columnMappingJson: JSON.stringify(preview.columnMapping),
        validationErrorsJson: JSON.stringify(errorSummary),
        status: 'IMPORTED',
      },
    });

    await auditService.log({
      actorType: 'CONTROLLER',
      actorId: `workspace:${workspaceId}`,
      action: 'DATA_IMPORT_CONFIRMED',
      entityType: 'DataImportBatch',
      entityId: batch.id,
      details: {
        entityType: preview.entityType,
        fileName: preview.fileName,
        importedNew,
        updatedExisting,
        rejectedCount: preview.rejectedCount,
        duplicateCount: preview.duplicateCount,
      },
    });

    return {
      batch,
      importedNew,
      updatedExisting,
      rejectedCount: preview.rejectedCount,
      duplicateCount: preview.duplicateCount,
    };
  },

  async listImportHistory(workspaceId = 'default') {
    const batches = await prisma.dataImportBatch.findMany({
      where: { workspaceId },
      orderBy: { importedAt: 'desc' },
      take: 25,
    });
    return batches.map((b) => ({
      ...b,
      columnMapping: JSON.parse(b.columnMappingJson) as Record<string, string>,
      validationErrors: JSON.parse(b.validationErrorsJson) as Array<{ rowNumber: number; status: string; errors: string[] }>,
    }));
  },

  async getNormalModeSummary() {
    const [flights, aircraft, trains, passengers, bookings, crew, assets, disruptions, plans] = await Promise.all([
      prisma.flight.count({ where: { isSimulated: false } }),
      prisma.asset.count({ where: { isSimulated: false, type: 'AIRCRAFT' } }),
      prisma.train.count({ where: { isSimulated: false } }),
      prisma.passenger.count({ where: { isSimulated: false } }),
      prisma.booking.count({ where: { isSimulated: false } }),
      prisma.crewMember.count({ where: { isSimulated: false } }),
      prisma.asset.count({ where: { isSimulated: false } }),
      prisma.disruption.count({ where: { isSimulated: false, status: { not: 'RESOLVED' } } }),
      prisma.recoveryPlan.count({ where: { isSimulated: false } }),
    ]);

    return {
      flights,
      aircraft,
      trains,
      passengers,
      bookings,
      crew,
      assets,
      activeDisruptions: disruptions,
      recoveryPlans: plans,
      hasUploadedData: flights + aircraft + trains + passengers + crew + assets > 0,
    };
  },

  /**
   * Import all sheets from a single multi-sheet XLSX file at once.
   * Sheet name must match an ImportEntityType (case-insensitive).
   * Returns per-sheet import results.
   */
  async bulkImportFromWorkbook(params: { buffer: Buffer; workspaceId?: string }): Promise<Record<string, { accepted: number; rejected: number; errors: string[] }>> {
    const { buffer, workspaceId } = params;
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const results: Record<string, { accepted: number; rejected: number; errors: string[] }> = {};

    const SHEET_TO_ENTITY: Record<string, ImportEntityType> = {
      flights: 'FLIGHTS', flight: 'FLIGHTS',
      passengers: 'PASSENGERS', passenger: 'PASSENGERS', pax: 'PASSENGERS', bookings: 'PASSENGERS',
      crew: 'CREW',
      assets: 'ASSETS', asset: 'ASSETS',
      aircraft: 'AIRCRAFT',
      railway: 'RAILWAY', trains: 'RAILWAY', train: 'RAILWAY',
      airports: 'AIRPORTS', airport: 'AIRPORTS',
      disruptions: 'DISRUPTIONS', disruption: 'DISRUPTIONS',
    };

    const ORDER: Record<ImportEntityType, number> = {
      AIRPORTS: 0,
      ASSETS: 1,
      AIRCRAFT: 2,
      FLIGHTS: 3,
      RAILWAY: 4,
      CREW: 5,
      PASSENGERS: 6,
      DISRUPTIONS: 7,
    };

    const sortedSheets = [...workbook.SheetNames].sort((a, b) => {
      const ea = SHEET_TO_ENTITY[a.toLowerCase().trim()];
      const eb = SHEET_TO_ENTITY[b.toLowerCase().trim()];
      return (ea ? ORDER[ea] : 99) - (eb ? ORDER[eb] : 99);
    });

    for (const sheetName of sortedSheets) {
      const entityType = SHEET_TO_ENTITY[sheetName.toLowerCase().trim()];
      if (!entityType) {
        results[sheetName] = { accepted: 0, rejected: 0, errors: [`Sheet "${sheetName}" does not match a known entity type. Use: FLIGHTS, RAILWAY, PASSENGERS, CREW, ASSETS, AIRCRAFT, AIRPORTS, DISRUPTIONS.`] };
        continue;
      }

      const sheet = workbook.Sheets[sheetName];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      if (jsonRows.length === 0) {
        results[sheetName] = { accepted: 0, rejected: 0, errors: ['Sheet is empty.'] };
        continue;
      }

      const columns = Object.keys(jsonRows[0]);
      const mapping = autoDetectMapping(entityType, columns);

      // Build a single-sheet XLSX buffer so previewImport can parse it normally
      const singleWb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(singleWb, sheet, sheetName);
      const singleBuf = Buffer.from(XLSX.write(singleWb, { type: 'buffer', bookType: 'xlsx' }) as ArrayBuffer);

      const preview = await dataImportService.previewImport({ buffer: singleBuf, fileName: `${sheetName}.xlsx`, entityType, customMapping: mapping });

      try {
        const confirmed = await dataImportService.confirmImport({ preview, workspaceId });
        results[sheetName] = { accepted: confirmed.importedNew + confirmed.updatedExisting, rejected: confirmed.rejectedCount, errors: [] };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        results[sheetName] = { accepted: 0, rejected: jsonRows.length, errors: [msg] };
      }
    }

    return results;
  },

  async clearNormalModeData() {
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { isSimulated: false } }),
      prisma.controllerDecision.deleteMany({ where: { recoveryPlan: { isSimulated: false } } }),
      prisma.recoveryOption.deleteMany({ where: { isSimulated: false } }),
      prisma.recoveryPlan.deleteMany({ where: { isSimulated: false } }),
      prisma.agentRun.deleteMany({ where: { isSimulated: false } }),
      prisma.workOrder.deleteMany({ where: { isSimulated: false } }),
      prisma.disruptionImpact.deleteMany({ where: { isSimulated: false } }),
      prisma.booking.deleteMany({ where: { isSimulated: false } }),
      prisma.passenger.deleteMany({ where: { isSimulated: false } }),
      prisma.crewMember.deleteMany({ where: { isSimulated: false } }),
      prisma.flight.deleteMany({ where: { isSimulated: false } }),
      prisma.train.deleteMany({ where: { isSimulated: false } }),
      prisma.disruption.deleteMany({ where: { isSimulated: false } }),
      prisma.asset.deleteMany({ where: { isSimulated: false } }),
    ]);
    return { cleared: true };
  },
};
