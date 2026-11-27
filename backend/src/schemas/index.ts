import { z } from 'zod';

export const PaginationQuerySchema = z.object({
  search: z.string().optional(),
  status: z.string().optional(),
  type: z.string().optional(),
  severity: z.string().optional(),
  category: z.string().optional(),
  tier: z.string().optional(),
  disruptionId: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export const CreateFlightSchema = z.object({
  flightNumber: z.string().min(2).max(20),
  airline: z.string().min(2).max(80),
  origin: z.string().min(2).max(10),
  destination: z.string().min(2).max(10),
  scheduledDep: z.coerce.date(),
  scheduledArr: z.coerce.date(),
  estimatedDep: z.coerce.date().optional(),
  estimatedArr: z.coerce.date().optional(),
  delayMinutes: z.number().int().min(0).default(0),
  status: z.enum(['SCHEDULED', 'DELAYED', 'CANCELLED', 'BOARDING', 'DEPARTED', 'ARRIVED']).default('SCHEDULED'),
  aircraftAssetId: z.string().optional(),
  gateAssetId: z.string().optional(),
});

export const UpdateFlightSchema = CreateFlightSchema.partial();

export const CreateTrainSchema = z.object({
  trainNumber: z.string().min(2).max(20),
  operator: z.string().min(2).max(80),
  line: z.string().min(2).max(80),
  originStation: z.string().min(2).max(40),
  destStation: z.string().min(2).max(40),
  scheduledDep: z.coerce.date(),
  scheduledArr: z.coerce.date(),
  estimatedDep: z.coerce.date().optional(),
  estimatedArr: z.coerce.date().optional(),
  delayMinutes: z.number().int().min(0).default(0),
  status: z.enum(['SCHEDULED', 'DELAYED', 'CANCELLED', 'RUNNING', 'ARRIVED']).default('SCHEDULED'),
  trainsetAssetId: z.string().optional(),
  trackAssetId: z.string().optional(),
});

export const UpdateTrainSchema = CreateTrainSchema.partial();

export const CreatePassengerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(6).max(30),
  tier: z.enum(['STANDARD', 'SILVER', 'GOLD', 'VIP']).default('STANDARD'),
  specialNeeds: z.string().nullable().optional(),
  preferredChannel: z.enum(['EMAIL', 'SMS', 'PUSH']).default('EMAIL'),
});

export const UpdatePassengerSchema = CreatePassengerSchema.partial();

export const CreateBookingSchema = z.object({
  pnr: z.string().min(4).max(20),
  passengerId: z.string().min(1),
  flightId: z.string().optional(),
  trainId: z.string().optional(),
  seatClass: z.enum(['ECONOMY', 'BUSINESS', 'FIRST', 'CHAIR_CAR', 'EXECUTIVE']).default('ECONOMY'),
  seatNumber: z.string().min(1).max(10),
  connectionBookingId: z.string().optional(),
  status: z.enum(['CONFIRMED', 'AT_RISK', 'DISRUPTED', 'REBOOKED', 'CANCELLED']).default('CONFIRMED'),
}).refine((d) => Boolean(d.flightId || d.trainId), {
  message: 'Booking must reference either a flightId or a trainId',
});

export const UpdateBookingSchema = z.object({
  flightId: z.string().nullable().optional(),
  trainId: z.string().nullable().optional(),
  seatClass: z.enum(['ECONOMY', 'BUSINESS', 'FIRST', 'CHAIR_CAR', 'EXECUTIVE']).optional(),
  seatNumber: z.string().min(1).max(10).optional(),
  status: z.enum(['CONFIRMED', 'AT_RISK', 'DISRUPTED', 'REBOOKED', 'CANCELLED']).optional(),
});

export const CreateCrewSchema = z.object({
  employeeCode: z.string().min(2).max(20),
  name: z.string().min(2).max(120),
  role: z.enum(['PILOT', 'CABIN', 'DRIVER', 'CONDUCTOR']),
  baseLocation: z.string().min(2).max(40),
  dutyHoursUsed: z.number().min(0).max(24).default(0),
  maxDutyHours: z.number().min(1).max(24).default(12),
  status: z.enum(['ON_DUTY', 'STANDBY', 'RESTING', 'LIMIT_RISK']).default('ON_DUTY'),
  assignedFlightId: z.string().nullable().optional(),
  assignedTrainId: z.string().nullable().optional(),
});

export const UpdateCrewSchema = CreateCrewSchema.partial();

export const CreateAssetSchema = z.object({
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(120),
  type: z.enum(['AIRCRAFT', 'TRAINSET', 'RUNWAY', 'GATE', 'TRACK', 'SIGNAL', 'POWER']),
  subtype: z.string().min(2).max(60),
  location: z.string().min(2).max(60),
  healthScore: z.number().int().min(0).max(100).default(100),
  status: z.enum(['OPERATIONAL', 'DEGRADED', 'FAULTED', 'MAINTENANCE']).default('OPERATIONAL'),
});

export const UpdateAssetSchema = CreateAssetSchema.partial();

export const CreateDisruptionSchema = z.object({
  code: z.string().min(2).max(20).optional(),
  title: z.string().min(3).max(200),
  description: z.string().min(5).max(1000),
  category: z.enum(['WEATHER', 'INFRASTRUCTURE', 'CREW', 'ATC', 'SECURITY']),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  priority: z.number().int().min(1).max(4).default(2),
  status: z.enum(['DETECTED', 'TRIAGING', 'PLANNING', 'PENDING_APPROVAL', 'EXECUTING', 'RESOLVED', 'ESCALATED']).default('DETECTED'),
  location: z.string().min(2).max(100),
  rootAssetId: z.string().nullable().optional(),
});

export const SimulateDisruptionSchema = z.object({
  scenarioType: z.enum([
    'SEVERE_WEATHER',
    'RUNWAY_CLOSURE',
    'RAILWAY_SIGNAL_FAILURE',
    'TRACK_POWER_FAILURE',
    'AIRCRAFT_BREAKDOWN',
    'TRAIN_BREAKDOWN',
    'INFRASTRUCTURE_FAILURE',
  ]),
  location: z.string().min(2).max(60).optional(),
  expectedDurationMin: z.coerce.number().int().min(15).max(720).optional(),
  description: z.string().min(5).max(500).optional(),
  assetCode: z.string().min(2).max(30).optional(),
});

export const UpdateDisruptionSchema = CreateDisruptionSchema.partial();

export const CreateWorkOrderSchema = z.object({
  code: z.string().min(2).max(20).optional(),
  disruptionId: z.string().nullable().optional(),
  assetId: z.string().min(1),
  title: z.string().min(3).max(200),
  description: z.string().min(3).max(1000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('HIGH'),
  status: z.enum(['DRAFT', 'OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).default('OPEN'),
  assignedTeam: z.string().min(2).max(100),
  estimatedResolutionAt: z.coerce.date().optional(),
});

export const UpdateWorkOrderSchema = CreateWorkOrderSchema.partial();

export const CreateRecoveryPlanSchema = z.object({
  code: z.string().min(2).max(20).optional(),
  disruptionId: z.string().min(1),
  version: z.number().int().min(1).default(1),
  status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUPERSEDED', 'EXECUTED']).default('DRAFT'),
});

export const UpdateRecoveryPlanSchema = z.object({
  status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUPERSEDED', 'EXECUTED']).optional(),
  selectedOptionId: z.string().nullable().optional(),
});

export const CreateNotificationSchema = z.object({
  disruptionId: z.string().nullable().optional(),
  recoveryPlanId: z.string().nullable().optional(),
  passengerId: z.string().min(1),
  bookingId: z.string().nullable().optional(),
  channel: z.enum(['IN_APP', 'EMAIL', 'SMS', 'PUSH', 'DISPLAY']),
  templateType: z.enum(['DISRUPTION_ALERT', 'DELAY_NOTIFICATION', 'CANCELLATION_NOTICE', 'REBOOKING_CONFIRMATION', 'CONNECTION_WARNING', 'SERVICE_RECOVERY_UPDATE', 'VOUCHER_INFORMATION']),
  subject: z.string().max(200).optional(),
  messageBody: z.string().min(5).max(2000),
  status: z.enum(['DRAFT', 'PENDING', 'SENT', 'DELIVERED', 'FAILED', 'RETRY_PENDING']).default('PENDING'),
});

export const UpdateNotificationSchema = z.object({
  status: z.enum(['DRAFT', 'PENDING', 'SENT', 'DELIVERED', 'FAILED', 'RETRY_PENDING']).optional(),
  subject: z.string().max(200).optional(),
  messageBody: z.string().min(5).max(2000).optional(),
});

export const DispatchNotificationsSchema = z.object({
  disruptionId: z.string().optional(),
  recoveryPlanId: z.string().optional(),
});

export const SelfServiceLookupSchema = z.object({
  pnr: z.string().min(4).max(20),
  email: z.string().email(),
});

export const AcknowledgeNotificationSchema = z.object({
  pnr: z.string().min(4).max(20),
  email: z.string().email(),
  note: z.string().max(500).optional(),
});

export const CreateAgentRunSchema = z.object({
  disruptionId: z.string().nullable().optional(),
  agentName: z.string().min(2).max(80),
  status: z.enum(['IDLE', 'ACTIVE', 'COMPLETED', 'FAILED']).default('COMPLETED'),
  inputJson: z.string().default('{}'),
  outputJson: z.string().default('{}'),
  nextAgent: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  durationMs: z.number().int().min(0).nullable().optional(),
});

export const ApproveRecoveryPlanSchema = z.object({
  optionId: z.string().min(1),
  controllerId: z.string().min(2).max(80).default('controller-1'),
  controllerName: z.string().min(2).max(120).default('Senior Operations Controller'),
  rationale: z.string().min(3).max(1000),
  acknowledgeWarnings: z.boolean().optional().default(false),
});

export const ModifyRecoveryOptionSchema = z.object({
  controllerId: z.string().min(2).max(80).default('controller-1'),
  controllerName: z.string().min(2).max(120).default('Senior Operations Controller'),
  rationale: z.string().min(3).max(1000),
  alternativeAssetCode: z.string().min(2).max(40).optional(),
  alternativeServiceCode: z.string().min(2).max(40).optional(),
  passengerRebookingCount: z.coerce.number().int().min(0).max(5000).optional(),
  proposedDelayMinutes: z.coerce.number().int().min(15).max(720).optional(),
  notes: z.string().max(500).optional(),
});

export const RejectRecoverySchema = z.object({
  controllerId: z.string().min(2).max(80).default('controller-1'),
  controllerName: z.string().min(2).max(120).default('Senior Operations Controller'),
  reason: z.string().min(3).max(1000),
});

export const ExecuteRecoveryPlanSchema = z.object({
  controllerId: z.string().min(2).max(80).default('controller-1'),
  controllerName: z.string().min(2).max(120).default('Senior Operations Controller'),
  simulateFailure: z.boolean().optional().default(false),
});

// Step 8 – Monitoring & Dynamic Replanning Schemas
export const RunMonitoringCycleSchema = z.object({
  disruptionId: z.string().optional(),
  autoReplan: z.boolean().optional().default(true),
});

export const ConfigureMonitoringSchema = z.object({
  enabled: z.boolean().optional(),
  intervalMs: z.coerce.number().int().min(5000).max(300000).optional(),
});

export const TriggerReplanSchema = z.object({
  force: z.boolean().optional().default(false),
});

// Step 10 – Hackathon Demo Mode Schemas
export const PrepareDemoScenarioSchema = z.object({
  scenarioKey: z.enum(['SCENARIO_A_WEATHER', 'SCENARIO_B_RUNWAY', 'SCENARIO_C_DYNAMIC']),
});

export const ResetDemoSchema = z.object({
  confirm: z.literal('RESET_DEMO_DATA'),
});

// Step 11 – Live Weather Integration Schemas
export const RefreshWeatherSchema = z.object({
  force: z.boolean().optional().default(false),
  locationCodes: z.array(z.string().min(2).max(12)).optional(),
});

export const ConfigureWeatherSchema = z.object({
  autoRefreshEnabled: z.boolean().optional(),
  refreshIntervalMs: z.coerce.number().int().min(30000).max(3600000).optional(),
  staleAfterMs: z.coerce.number().int().min(60000).max(7200000).optional(),
});

export const RegisterWeatherLocationSchema = z.object({
  code: z.string().min(2).max(16),
  name: z.string().min(2).max(120),
  type: z.enum(['AIRPORT', 'RAILWAY']),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

// Step 12 – Intelligence, Digital Twin & Passenger Assistant Schemas
export const DigitalTwinSimulateSchema = z.object({
  durationMin: z.coerce.number().int().min(30).max(720),
  cancelFlightId: z.string().optional(),
});

export const PassengerAssistantSchema = z.object({
  pnr: z.string().min(4).max(20),
  email: z.string().email(),
  question: z.string().min(2).max(500),
});

// User-Driven Live Disruption Intelligence Schemas
export const AnalyzeNaturalLanguageSchema = z.object({
  description: z.string().min(5).max(1500),
  locationCode: z.string().max(16).optional(),
  category: z.string().max(40).optional(),
  startTime: z.string().max(64).optional(),
  expectedDurationMin: z.coerce.number().int().min(15).max(1440).optional(),
  affectedServiceCode: z.string().max(32).optional(),
  constraints: z.string().max(600).optional(),
});

export const UserDrivenSimulationSchema = z.object({
  title: z.string().min(3).max(200),
  locationCode: z.string().max(16).nullable().optional(),
  category: z.enum(['WEATHER', 'RUNWAY_CLOSURE', 'SIGNAL_FAILURE', 'AIRCRAFT_FAULT', 'CREW_SHORTAGE', 'POWER_FAILURE', 'OPERATIONAL']),
  expectedDurationMin: z.coerce.number().int().min(15).max(1440),
  affectedServiceCode: z.string().max(32).nullable().optional(),
  whatIf: z.object({
    stormExtensionMin: z.coerce.number().int().min(0).max(480).optional(),
    cancelService: z.boolean().optional(),
    useAlternativeAsset: z.boolean().optional(),
    rerouteTrain: z.boolean().optional(),
    rebookPassengers: z.boolean().optional(),
  }).optional(),
});

export const UserDrivenCreateSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().min(5).max(1500),
  locationCode: z.string().min(2).max(16),
  category: z.enum(['WEATHER', 'RUNWAY_CLOSURE', 'SIGNAL_FAILURE', 'AIRCRAFT_FAULT', 'CREW_SHORTAGE', 'POWER_FAILURE', 'OPERATIONAL']),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  expectedDurationMin: z.coerce.number().int().min(15).max(1440),
  affectedServiceCode: z.string().max(32).nullable().optional(),
});
