import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  commandCenterController,
  flightController,
  trainController,
  passengerController,
  bookingController,
  crewController,
} from '../controllers/operational.controller.js';
import { assetController, workOrderController } from '../controllers/asset.controller.js';
import { approvalController } from '../controllers/approval.controller.js';
import {
  disruptionController,
  recoveryPlanController,
  notificationController,
  agentRunController,
  auditLogController,
} from '../controllers/disruption.controller.js';
import { passengerPortalController, step7NotificationController } from '../controllers/passenger.controller.js';
import { monitoringController } from '../controllers/monitoring.controller.js';
import { demoController } from '../controllers/demo.controller.js';
import { weatherController } from '../controllers/weather.controller.js';
import { intelligenceController } from '../controllers/intelligence.controller.js';
import { liveIntelligenceController } from '../controllers/liveIntelligence.controller.js';
import { dataImportController } from '../controllers/dataImport.controller.js';
import { validateBody } from '../middleware/validate.js';

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});
import {
  CreateFlightSchema, UpdateFlightSchema,
  CreateTrainSchema, UpdateTrainSchema,
  CreatePassengerSchema, UpdatePassengerSchema,
  CreateBookingSchema, UpdateBookingSchema,
  CreateCrewSchema, UpdateCrewSchema,
  CreateAssetSchema, UpdateAssetSchema,
  CreateDisruptionSchema, UpdateDisruptionSchema,
  SimulateDisruptionSchema,
  CreateWorkOrderSchema, UpdateWorkOrderSchema,
  CreateRecoveryPlanSchema, UpdateRecoveryPlanSchema,
  CreateNotificationSchema, UpdateNotificationSchema,
  CreateAgentRunSchema,
  ApproveRecoveryPlanSchema,
  ModifyRecoveryOptionSchema,
  RejectRecoverySchema,
  ExecuteRecoveryPlanSchema,
  DispatchNotificationsSchema,
  SelfServiceLookupSchema,
  AcknowledgeNotificationSchema,
  RunMonitoringCycleSchema,
  ConfigureMonitoringSchema,
  TriggerReplanSchema,
  PrepareDemoScenarioSchema,
  ResetDemoSchema,
  RefreshWeatherSchema,
  ConfigureWeatherSchema,
  RegisterWeatherLocationSchema,
  DigitalTwinSimulateSchema,
  PassengerAssistantSchema,
  AnalyzeNaturalLanguageSchema,
  UserDrivenSimulationSchema,
  UserDrivenCreateSchema,
} from '../schemas/index.js';

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

export const apiRouter = Router();

// Health check
apiRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'resq-ai-backend',
    version: '0.1.0',
    environment: process.env.NODE_ENV ?? 'development',
    isSimulated: true,
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
  });
});

// Command Center
apiRouter.get('/command-center/overview', asyncHandler(commandCenterController.getOverview));

// Flights
apiRouter.get('/flights', asyncHandler(flightController.list));
apiRouter.get('/flights/:id', asyncHandler(flightController.getById));
apiRouter.post('/flights', validateBody(CreateFlightSchema), asyncHandler(flightController.create));
apiRouter.patch('/flights/:id', validateBody(UpdateFlightSchema), asyncHandler(flightController.update));

// Trains
apiRouter.get('/trains', asyncHandler(trainController.list));
apiRouter.get('/trains/:id', asyncHandler(trainController.getById));
apiRouter.post('/trains', validateBody(CreateTrainSchema), asyncHandler(trainController.create));
apiRouter.patch('/trains/:id', validateBody(UpdateTrainSchema), asyncHandler(trainController.update));

// Passengers
apiRouter.get('/passengers', asyncHandler(passengerController.list));
// Step 7 specific passenger routes (must be before /:id to avoid conflict)
apiRouter.get('/passengers/affected', asyncHandler(passengerPortalController.listAffected));
apiRouter.get('/passengers/:id/journey', asyncHandler(passengerPortalController.getJourney));
apiRouter.get('/passengers/:id/notifications', asyncHandler(step7NotificationController.listPassengerNotifications));
apiRouter.get('/passengers/:id', asyncHandler(passengerController.getById));
apiRouter.post('/passengers', validateBody(CreatePassengerSchema), asyncHandler(passengerController.create));
apiRouter.patch('/passengers/:id', validateBody(UpdatePassengerSchema), asyncHandler(passengerController.update));

// Bookings
apiRouter.get('/bookings', asyncHandler(bookingController.list));
apiRouter.get('/bookings/:id', asyncHandler(bookingController.getById));
apiRouter.post('/bookings', validateBody(CreateBookingSchema), asyncHandler(bookingController.create));
apiRouter.patch('/bookings/:id', validateBody(UpdateBookingSchema), asyncHandler(bookingController.update));

// Crew
apiRouter.get('/crew', asyncHandler(crewController.list));
apiRouter.get('/crew/:id', asyncHandler(crewController.getById));
apiRouter.post('/crew', validateBody(CreateCrewSchema), asyncHandler(crewController.create));
apiRouter.patch('/crew/:id', validateBody(UpdateCrewSchema), asyncHandler(crewController.update));

// Assets
apiRouter.get('/assets', asyncHandler(assetController.list));
apiRouter.get('/assets/:id', asyncHandler(assetController.getById));
apiRouter.post('/assets', validateBody(CreateAssetSchema), asyncHandler(assetController.create));
apiRouter.patch('/assets/:id', validateBody(UpdateAssetSchema), asyncHandler(assetController.update));

// Work Orders
apiRouter.get('/work-orders', asyncHandler(workOrderController.list));
apiRouter.get('/work-orders/:id', asyncHandler(workOrderController.getById));
apiRouter.post('/work-orders', validateBody(CreateWorkOrderSchema), asyncHandler(workOrderController.create));
apiRouter.patch('/work-orders/:id', validateBody(UpdateWorkOrderSchema), asyncHandler(workOrderController.update));

// Disruptions & Impact Analysis
apiRouter.get('/disruptions/scenarios', asyncHandler(disruptionController.listScenarios));
apiRouter.post('/disruptions/simulate', validateBody(SimulateDisruptionSchema), asyncHandler(disruptionController.simulate));
apiRouter.get('/disruptions', asyncHandler(disruptionController.list));
apiRouter.get('/disruptions/:id', asyncHandler(disruptionController.getById));
apiRouter.post('/disruptions', validateBody(CreateDisruptionSchema), asyncHandler(disruptionController.create));
apiRouter.patch('/disruptions/:id', validateBody(UpdateDisruptionSchema), asyncHandler(disruptionController.update));
apiRouter.post('/disruptions/:id/analyze', asyncHandler(disruptionController.analyze));
apiRouter.get('/disruptions/:id/impact', asyncHandler(disruptionController.getImpact));
apiRouter.get('/disruptions/:id/affected-services', asyncHandler(disruptionController.getAffectedServices));
apiRouter.get('/disruptions/:id/affected-passengers', asyncHandler(disruptionController.getAffectedPassengers));
apiRouter.get('/disruptions/:id/affected-crew', asyncHandler(disruptionController.getAffectedCrew));
apiRouter.get('/disruptions/:id/affected-assets', asyncHandler(disruptionController.getAffectedAssets));
apiRouter.post('/disruptions/:id/orchestrate', asyncHandler(disruptionController.orchestrate));
apiRouter.get('/disruptions/:id/agent-runs', asyncHandler(disruptionController.listAgentRuns));
apiRouter.get('/disruptions/:id/recovery-plans', asyncHandler(disruptionController.listRecoveryPlans));
apiRouter.post('/disruptions/:id/replan-check', asyncHandler(disruptionController.replanCheck));
apiRouter.get('/disruptions/:id/changes', asyncHandler(monitoringController.getDisruptionChanges));
apiRouter.get('/disruptions/:id/timeline', asyncHandler(monitoringController.getDisruptionTimeline));
apiRouter.post('/disruptions/:id/replan', validateBody(TriggerReplanSchema), asyncHandler(monitoringController.triggerReplan));
apiRouter.get('/disruptions/:id/recovery-history', asyncHandler(monitoringController.getRecoveryHistory));

// Step 8 – Real-Time Monitoring & Change Detection
apiRouter.get('/monitoring/status', asyncHandler(monitoringController.getStatus));
apiRouter.get('/monitoring/overview', asyncHandler(monitoringController.getOverview));
apiRouter.post('/monitoring/run', validateBody(RunMonitoringCycleSchema), asyncHandler(monitoringController.runCycle));
apiRouter.patch('/monitoring/config', validateBody(ConfigureMonitoringSchema), asyncHandler(monitoringController.configure));
apiRouter.get('/monitoring/changes', asyncHandler(monitoringController.listChanges));

// Recovery Plans
apiRouter.get('/recovery-plans', asyncHandler(recoveryPlanController.list));
apiRouter.get('/recovery-plans/:id', asyncHandler(recoveryPlanController.getById));
apiRouter.post('/recovery-plans', validateBody(CreateRecoveryPlanSchema), asyncHandler(recoveryPlanController.create));
apiRouter.patch('/recovery-plans/:id', validateBody(UpdateRecoveryPlanSchema), asyncHandler(recoveryPlanController.update));
apiRouter.post('/recovery-plans/:id/validate', asyncHandler(recoveryPlanController.validate));
apiRouter.post('/recovery-plans/:id/simulate', asyncHandler(recoveryPlanController.simulate));
apiRouter.get('/recovery-plans/:id/compare', asyncHandler(recoveryPlanController.compare));

// Controller Approval & Recovery Execution (Step 6)
apiRouter.get('/approval-workspace/plans', asyncHandler(approvalController.listWorkspacePlans));
apiRouter.get('/recovery-plans/:id/approval-details', asyncHandler(approvalController.getApprovalDetails));
apiRouter.post('/recovery-plans/:id/approve', validateBody(ApproveRecoveryPlanSchema), asyncHandler(approvalController.approvePlan));
apiRouter.patch('/recovery-plans/:id/options/:optionId/modify', validateBody(ModifyRecoveryOptionSchema), asyncHandler(approvalController.modifyOption));
apiRouter.post('/recovery-plans/:id/options/:optionId/reject', validateBody(RejectRecoverySchema), asyncHandler(approvalController.rejectOption));
apiRouter.post('/recovery-plans/:id/reject', validateBody(RejectRecoverySchema), asyncHandler(approvalController.rejectPlan));
apiRouter.post('/recovery-plans/:id/execute', validateBody(ExecuteRecoveryPlanSchema), asyncHandler(approvalController.executePlan));
apiRouter.get('/recovery-plans/:id/execution-status', asyncHandler(approvalController.getExecutionStatus));
apiRouter.get('/recovery-plans/:id/decisions', asyncHandler(approvalController.getDecisions));

// Notifications (CRUD)
apiRouter.get('/notifications', asyncHandler(notificationController.list));
apiRouter.get('/notifications/:id', asyncHandler(notificationController.getById));
apiRouter.post('/notifications', validateBody(CreateNotificationSchema), asyncHandler(notificationController.create));
apiRouter.patch('/notifications/:id', validateBody(UpdateNotificationSchema), asyncHandler(notificationController.update));

// Step 7 – Passenger Portal & Notification Dispatch (non-passenger-id routes)
apiRouter.post('/passenger-portal/lookup', validateBody(SelfServiceLookupSchema), asyncHandler(passengerPortalController.selfServiceLookup));
apiRouter.post('/notifications/dispatch', validateBody(DispatchNotificationsSchema), asyncHandler(step7NotificationController.dispatchPending));
apiRouter.post('/notifications/:id/retry', asyncHandler(step7NotificationController.retryNotification));
apiRouter.post('/notifications/:id/acknowledge', validateBody(AcknowledgeNotificationSchema), asyncHandler(passengerPortalController.acknowledgeNotification));
apiRouter.post('/recovery-plans/:id/notifications/generate', asyncHandler(step7NotificationController.generateForPlan));

// Agent Runs
apiRouter.get('/agent-runs', asyncHandler(agentRunController.list));
apiRouter.get('/agent-runs/:id', asyncHandler(agentRunController.getById));
apiRouter.post('/agent-runs', validateBody(CreateAgentRunSchema), asyncHandler(agentRunController.create));

// Audit Logs
apiRouter.get('/audit-logs', asyncHandler(auditLogController.list));
apiRouter.get('/audit-logs/:id', asyncHandler(auditLogController.getById));

// Step 10 – Hackathon Demo Mode & Deterministic Scenarios
apiRouter.get('/demo/scenarios', asyncHandler(demoController.listScenarios));
apiRouter.post('/demo/prepare-scenario', validateBody(PrepareDemoScenarioSchema), asyncHandler(demoController.prepareScenario));
apiRouter.post('/demo/disruptions/:id/drift', asyncHandler(demoController.simulateDrift));
apiRouter.post('/demo/reset', validateBody(ResetDemoSchema), asyncHandler(demoController.resetDemo));

// Step 11 – Live Weather Integration (Open-Meteo)
apiRouter.get('/weather/status', asyncHandler(weatherController.getStatus));
apiRouter.patch('/weather/config', validateBody(ConfigureWeatherSchema), asyncHandler(weatherController.configure));
apiRouter.post('/weather/refresh', validateBody(RefreshWeatherSchema), asyncHandler(weatherController.refresh));
apiRouter.get('/weather/observations', asyncHandler(weatherController.listObservations));
apiRouter.get('/weather/advisories', asyncHandler(weatherController.listAdvisories));
apiRouter.post('/weather/locations', validateBody(RegisterWeatherLocationSchema), asyncHandler(weatherController.registerLocation));
apiRouter.post('/weather/advisories/:id/initiate-analysis', asyncHandler(weatherController.initiateAnalysis));

// Step 12 – Advanced Intelligence, Digital Twin, War Room, Radar & Compensation
apiRouter.get('/disruptions/:id/ripple-graph', asyncHandler(intelligenceController.getRippleGraph));
apiRouter.post('/disruptions/:id/digital-twin', validateBody(DigitalTwinSimulateSchema), asyncHandler(intelligenceController.simulateWhatIf));
apiRouter.get('/disruptions/:id/multimodal-alternatives', asyncHandler(intelligenceController.getMultimodalAlternatives));
apiRouter.get('/disruptions/:id/crew-reroster', asyncHandler(intelligenceController.getCrewReroster));
apiRouter.get('/recovery-plans/:id/intelligence', asyncHandler(intelligenceController.getPlanIntelligence));
apiRouter.get('/intelligence/predictive-radar', asyncHandler(intelligenceController.getPredictiveRadar));
apiRouter.get('/intelligence/override-patterns', asyncHandler(intelligenceController.getOverridePatterns));
apiRouter.get('/intelligence/crowd-density', asyncHandler(intelligenceController.getCrowdDensity));
apiRouter.get('/passengers/:id/compensation', asyncHandler(intelligenceController.assessCompensation));
apiRouter.post('/passenger-portal/assistant', validateBody(PassengerAssistantSchema), asyncHandler(intelligenceController.askPassengerAssistant));

// User-Driven Live Disruption Intelligence, Location Search & Provider Health
apiRouter.get('/locations/search', asyncHandler(liveIntelligenceController.searchLocations));
apiRouter.get('/locations/nearest', asyncHandler(liveIntelligenceController.findNearestLocation));
apiRouter.get('/locations/:code/analysis', asyncHandler(liveIntelligenceController.analyzeLocation));
apiRouter.post('/disruptions/analyze-natural-language', validateBody(AnalyzeNaturalLanguageSchema), asyncHandler(liveIntelligenceController.extractProblem));
apiRouter.post('/disruptions/user-driven/simulate', validateBody(UserDrivenSimulationSchema), asyncHandler(liveIntelligenceController.simulateUserProblem));
apiRouter.post('/disruptions/user-driven/create-and-analyze', validateBody(UserDrivenCreateSchema), asyncHandler(liveIntelligenceController.createAndAnalyzeUserDisruption));
apiRouter.get('/providers/health', asyncHandler(liveIntelligenceController.getProvidersHealth));

// User Operational Data Upload Center (CSV / XLSX)
apiRouter.get('/data-import/formats', asyncHandler(dataImportController.getFormats));
apiRouter.post('/data-import/preview', uploadMiddleware.single('file'), asyncHandler(dataImportController.preview));
apiRouter.post('/data-import/confirm', asyncHandler(dataImportController.confirm));
apiRouter.get('/data-import/history', asyncHandler(dataImportController.listHistory));
apiRouter.get('/data-import/summary', asyncHandler(dataImportController.getSummary));
apiRouter.post('/data-import/clear-normal', asyncHandler(dataImportController.clearNormalData));
apiRouter.post('/data-import/bulk', uploadMiddleware.single('file'), asyncHandler(dataImportController.bulkImport));
