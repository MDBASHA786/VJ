const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getModeHeader(): string {
  if (typeof window !== 'undefined' && localStorage.getItem('resq_demo_mode') === 'true') {
    return 'demo';
  }
  return 'normal';
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'X-Resq-Mode': getModeHeader(),
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string } }).error;
    throw new ApiError(res.status, err?.code ?? 'API_ERROR', err?.message ?? `Request failed (${res.status})`);
  }
  return body as T;
}

function toQuery(params?: Record<string, string | number | undefined>): string {
  if (!params) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') sp.set(k, String(v));
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export interface ApiListResponse<T> {
  data: T[];
  total: number;
  isSimulated: boolean;
}

export interface ApiItemResponse<T> {
  data: T;
  isSimulated: boolean;
}

export interface CommandCenterOverview {
  isSimulated: boolean;
  kpis: {
    activeDisruptions: number;
    criticalDisruptions: number;
    highDisruptions: number;
    totalFlights: number;
    flightsAffected: number;
    delayedFlights: number;
    cancelledFlights: number;
    totalTrains: number;
    trainsAffected: number;
    delayedTrains: number;
    cancelledTrains: number;
    passengersAtRisk: number;
    disruptedBookings: number;
    rebookedBookings: number;
    avgDelayMinutes: number;
    recoveryRate: number;
    pendingApprovals: number;
    openWorkOrders: number;
    faultedAssets: number;
    degradedAssets: number;
  };
  recentDisruptions: Array<{
    id: string;
    code: string;
    title: string;
    category: string;
    severity: string;
    status: string;
    location: string;
    detectedAt: string;
    rootAsset?: { code: string; type: string } | null;
  }>;
  recentAuditLogs: Array<{
    id: string;
    actorType: string;
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
  }>;
}

export interface DisruptionRecord {
  id: string;
  code: string;
  title: string;
  description: string;
  category: string;
  scenarioType?: string | null;
  severity: string;
  priority: number;
  status: string;
  location: string;
  expectedDurationMin?: number;
  detectedAt: string;
  lastAnalyzedAt?: string | null;
  impactSummaryJson?: string | null;
  isSimulated: boolean;
  rootAsset?: { id: string; code: string; type: string; status: string } | null;
  _count?: { impacts: number; workOrders: number; recoveryPlans: number };
}

export interface SimulationScenario {
  scenarioType: string;
  name: string;
  category: string;
  defaultLocation: string;
  expectedDurationMin: number;
  defaultSeverity: string;
  description: string;
  defaultAssetCode: string | null;
  simulationStatus: string;
}

export interface ImpactAnalysisResult {
  isSimulated: boolean;
  disruption: DisruptionRecord;
  summary: {
    totalAffectedFlights: number;
    totalAffectedTrains: number;
    totalAffectedPassengers: number;
    totalConnectingJourneys: number;
    totalAffectedCrew: number;
    totalAffectedAssets: number;
    criticalPassengerCount: number;
    estimatedDurationMin: number;
    overallImpactSeverity: string;
    analyzedAt: string;
  };
  affectedServices: Array<{
    id: string;
    impactType: string;
    serviceAction: string;
    estimatedDelayMin: number;
    passengersAffected: number;
    connectionsAtRisk: number;
    crewAtRisk: number;
    flight?: { id: string; flightNumber: string; origin: string; destination: string; status: string } | null;
    train?: { id: string; trainNumber: string; originStation: string; destStation: string; status: string } | null;
  }>;
  affectedPassengers: Array<{
    id: string;
    fullName: string;
    tier: string;
    specialNeeds: string | null;
    bookingsCount: number;
    hasConnection: boolean;
    pnrs: string[];
    services: string[];
  }>;
  affectedCrew: Array<{
    id: string;
    employeeCode: string;
    name: string;
    role: string;
    dutyHoursUsed: number;
    maxDutyHours: number;
    projectedDutyHours: number;
    dutyViolationRisk: boolean;
    requiresReplacement: boolean;
    assignedService: string;
  }>;
  affectedAssets: AssetRecord[];
  workOrders: WorkOrderRecord[];
}

export interface PassengerRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  tier: string;
  specialNeeds: string | null;
  preferredChannel: string;
  isSimulated: boolean;
  bookings: Array<{
    id: string;
    pnr: string;
    status: string;
    seatClass: string;
    seatNumber: string;
    rebookedAt?: string | null;
    originalJourney?: Record<string, unknown> | null;
    flight?: { id: string; flightNumber: string; origin: string; destination: string; status: string; delayMinutes?: number } | null;
    train?: { id: string; trainNumber: string; originStation: string; destStation: string; status: string; delayMinutes?: number } | null;
  }>;
  notifications: Array<{
    id: string;
    status: string;
    channel: string;
    templateType?: string;
    subject?: string | null;
    sentAt?: string | null;
    acknowledgedAt?: string | null;
  }>;
}

export interface AffectedPassengerRecord {
  id: string;
  fullName: string;
  contactMasked: string;
  tier: string;
  specialNeeds: string | null;
  preferredChannel: string;
  flags: {
    isAffected: boolean;
    isPriority: boolean;
    hasMissedConnection: boolean;
    isRebooked: boolean;
    hasPendingNotif: boolean;
    hasFailedNotif: boolean;
  };
  bookings: Array<{
    id: string;
    pnr: string;
    status: string;
    seatClass: string;
    seatNumber: string;
    rebookedAt?: string | null;
    originalJourney?: Record<string, unknown> | null;
    hasConnection: boolean;
    flight?: { id: string; flightNumber: string; origin: string; destination: string; status: string; delayMinutes?: number } | null;
    train?: { id: string; trainNumber: string; originStation: string; destStation: string; status: string; delayMinutes?: number } | null;
  }>;
  notifications: Array<{
    id: string;
    status: string;
    channel: string;
    templateType?: string;
    subject?: string | null;
    sentAt?: string | null;
    acknowledgedAt?: string | null;
    isSimulated?: boolean;
  }>;
}

export interface PassengerJourneyRecord {
  passenger: {
    id: string;
    fullName: string;
    contactMasked: string;
    tier: string;
    specialNeeds: string | null;
    preferredChannel: string;
  };
  bookings: Array<{
    id: string;
    pnr: string;
    status: string;
    seatClass: string;
    seatNumber: string;
    rebookedAt?: string | null;
    originalJourney?: Record<string, unknown> | null;
    updatedJourney?: { type: string; serviceNumber: string; origin: string; destination: string; status: string; delayMinutes?: number; scheduledDep?: string; estimatedDep?: string } | null;
    hasConnection: boolean;
  }>;
  notifications: Array<{
    id: string;
    channel: string;
    templateType?: string;
    subject?: string | null;
    messageBody: string;
    status: string;
    sentAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgementNote?: string | null;
    isSimulated?: boolean;
    disruption?: { id: string; code: string; title: string; severity: string; status: string } | null;
  }>;
  isSimulated: boolean;
}

export interface SelfServiceResult {
  passenger: { fullName: string; tier: string; specialNeeds: string | null };
  booking: {
    pnr: string;
    status: string;
    seatClass: string;
    seatNumber: string;
    rebookedAt?: string | null;
    originalJourney?: Record<string, unknown> | null;
    updatedJourney?: { type: string; serviceNumber: string; origin: string; destination: string; status: string; delayMinutes?: number; estimatedDep?: string; estimatedArr?: string } | null;
  };
  disruption?: {
    code: string;
    title: string;
    severity: string;
    status: string;
    location: string;
    recoverySummary?: string | null;
  } | null;
  notifications: Array<{
    id: string;
    channel: string;
    templateType?: string;
    subject?: string | null;
    messageBody: string;
    status: string;
    sentAt?: string | null;
    acknowledgedAt?: string | null;
    acknowledgementNote?: string | null;
    isSimulated?: boolean;
  }>;
  isSimulated: boolean;
}

export interface NotificationDispatchResult {
  createdCount?: number;
  totalProcessed?: number;
  deliveredCount?: number;
  failedCount?: number;
  skippedDuplicatesCount?: number;
  isSimulated: boolean;
}

export interface AssetRecord {
  id: string;
  code: string;
  name: string;
  type: string;
  subtype: string;
  location: string;
  healthScore: number;
  status: string;
  lastTelemetryAt: string;
  isSimulated: boolean;
  _count?: { workOrders: number; disruptions: number };
}

export interface WorkOrderRecord {
  id: string;
  code: string;
  title: string;
  priority: string;
  status: string;
  assignedTeam: string;
  asset: { id: string; code: string; type: string; location: string };
}

export interface AgentRunRecord {
  id: string;
  workflowRunId?: string | null;
  disruptionId?: string | null;
  agentName: string;
  status: string;
  inputJson: string;
  outputJson: string;
  nextAgent?: string | null;
  confidence?: number | null;
  durationMs?: number | null;
  executionMode: string;
  providerUsed?: string | null;
  fallbackUsed: boolean;
  errorMessage?: string | null;
  startedAt: string;
  completedAt?: string | null;
  isSimulated: boolean;
  disruption?: { id: string; code: string; title: string } | null;
}

export interface RecoveryOptionComparison {
  id: string;
  code: string;
  label: string;
  strategyType: string;
  summary: string;
  estimatedCost: number;
  expectedDelayMinutes: number;
  estimatedRecoveryTimeMin: number;
  passengersAffectedCount: number;
  passengersRecoveredCount: number;
  passengersRemainingCount: number;
  servicesRecoveredCount: number;
  connectionSuccessRate: number;
  crewImpactSummary: string;
  assetAvailabilitySummary: string;
  assetRequirements: string[];
  validationStatus: 'VALID' | 'WARNING' | 'BLOCKED';
  constraints: string[];
  validationChecks: Array<{ rule: string; passed: boolean; severity: string; message: string }>;
  confidenceScore: number;
  advantages: string[];
  disadvantages: string[];
  actions: string[];
  recommendationReason: string | null;
  aiExplanation: string | null;
  isRecommended: boolean;
  isExecutable: boolean;
}

export interface RecoveryPlanComparison {
  plan: {
    id: string;
    code: string;
    disruptionId: string;
    version: number;
    status: string;
    recommendationSummary: string | null;
    aiExplanation: string | null;
    replanNeeded: boolean;
    replanReason: string | null;
    lastEvaluatedAt: string | null;
    createdAt: string;
  };
  disruption: {
    id: string;
    code: string;
    title: string;
    severity: string;
    status: string;
    location: string;
  };
  hasValidOption: boolean;
  noValidStrategyMessage: string | null;
  options: RecoveryOptionComparison[];
  isSimulated: boolean;
}

export interface RecoveryPlanSummary {
  id: string;
  code: string;
  disruptionId: string;
  version: number;
  status: string;
  recommendationSummary: string | null;
  replanNeeded: boolean;
  replanReason: string | null;
  createdAt: string;
  options: Array<{ id: string; code: string; label: string; validationStatus: string; confidenceScore: number }>;
}

export interface ReplanCheckResult {
  disruptionId: string;
  recoveryPlanId: string | null;
  replanNeeded: boolean;
  replanReason: string;
  agentRun: AgentRunRecord;
  isSimulated: boolean;
}

export interface ControllerDecisionRecord {
  id: string;
  recoveryPlanId: string;
  recoveryOptionId?: string | null;
  controllerId: string;
  controllerName: string;
  decision: string;
  rationale: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  modificationsJson?: string | null;
  decidedAt: string;
}

export interface WorkspaceOption extends RecoveryOptionComparison {
  isRejected: boolean;
  rejectionReason: string | null;
  isModified: boolean;
  originalMetrics: {
    estimatedCost: number;
    expectedDelayMinutes: number;
    passengersRecoveredCount: number;
    passengersRemainingCount: number;
    validationStatus: string;
    confidenceScore: number;
  } | null;
  modifiedParams: Record<string, unknown> | null;
}

export interface WorkspacePlanRecord {
  id: string;
  code: string;
  version: number;
  status: string;
  selectedOptionId?: string | null;
  recommendationSummary?: string | null;
  aiExplanation?: string | null;
  replanNeeded: boolean;
  replanReason?: string | null;
  approvedAt?: string | null;
  approvedBy?: string | null;
  rejectedAt?: string | null;
  rejectedBy?: string | null;
  rejectionReason?: string | null;
  executionStartedAt?: string | null;
  executedAt?: string | null;
  executionResult?: Record<string, unknown> | null;
  executionError?: string | null;
  createdAt: string;
  disruption: {
    id: string;
    code: string;
    title: string;
    description?: string;
    severity: string;
    priority: number;
    category: string;
    status: string;
    location: string;
    expectedDurationMin: number;
    impactSummary?: Record<string, unknown> | null;
  };
  options: WorkspaceOption[];
  decisions: ControllerDecisionRecord[];
}

export interface PlanApprovalDetails {
  plan: Omit<WorkspacePlanRecord, 'disruption' | 'options' | 'decisions'>;
  disruption: WorkspacePlanRecord['disruption'];
  options: WorkspaceOption[];
  decisions: ControllerDecisionRecord[];
  auditLogs: Array<{
    id: string;
    actorType: string;
    actorId: string;
    action: string;
    entityType: string;
    detailsJson: string;
    createdAt: string;
  }>;
  isSimulated: boolean;
}

export const api = {
  getCommandCenterOverview: () =>
    request<ApiItemResponse<CommandCenterOverview>>('/command-center/overview'),

  getDisruptions: (params?: { search?: string; severity?: string; status?: string; category?: string }) =>
    request<ApiListResponse<DisruptionRecord>>(`/disruptions${toQuery(params)}`),

  getSimulationScenarios: () =>
    request<ApiListResponse<SimulationScenario>>('/disruptions/scenarios'),

  simulateDisruption: (payload: {
    scenarioType: string;
    location?: string;
    expectedDurationMin?: number;
    description?: string;
    assetCode?: string;
  }) =>
    request<ApiItemResponse<ImpactAnalysisResult>>('/disruptions/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeDisruption: (id: string) =>
    request<ApiItemResponse<ImpactAnalysisResult>>(`/disruptions/${id}/analyze`, {
      method: 'POST',
    }),

  getDisruptionImpact: (id: string) =>
    request<ApiItemResponse<ImpactAnalysisResult>>(`/disruptions/${id}/impact`),

  createDisruption: (payload: {
    title: string;
    description: string;
    category: string;
    severity: string;
    location: string;
  }) =>
    request<ApiItemResponse<DisruptionRecord>>('/disruptions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPassengers: (params?: { search?: string; tier?: string; status?: string }) =>
    request<ApiListResponse<PassengerRecord>>(`/passengers${toQuery({ ...params, limit: 100 })}`),

  getAssets: (params?: { search?: string; type?: string; status?: string }) =>
    request<ApiListResponse<AssetRecord>>(`/assets${toQuery({ ...params, limit: 100 })}`),

  getWorkOrders: () =>
    request<ApiListResponse<WorkOrderRecord>>('/work-orders?limit=50'),

  orchestrateDisruption: (id: string) =>
    request<ApiItemResponse<{ workflowRunId: string; disruptionId: string; recoveryPlan: RecoveryPlanSummary; agentRuns: AgentRunRecord[]; replanCheck: ReplanCheckResult }>>(`/disruptions/${id}/orchestrate`, {
      method: 'POST',
    }),

  getDisruptionAgentRuns: (id: string) =>
    request<ApiListResponse<AgentRunRecord>>(`/disruptions/${id}/agent-runs`),

  getAgentRuns: (params?: { disruptionId?: string }) =>
    request<ApiListResponse<AgentRunRecord>>(`/agent-runs${toQuery(params)}`),

  getDisruptionRecoveryPlans: (id: string) =>
    request<ApiListResponse<RecoveryPlanSummary>>(`/disruptions/${id}/recovery-plans`),

  compareRecoveryPlan: (planId: string) =>
    request<ApiItemResponse<RecoveryPlanComparison>>(`/recovery-plans/${planId}/compare`),

  revalidateRecoveryPlan: (planId: string) =>
    request<ApiItemResponse<RecoveryPlanComparison>>(`/recovery-plans/${planId}/validate`, {
      method: 'POST',
    }),

  resimulateRecoveryPlan: (planId: string) =>
    request<ApiItemResponse<RecoveryPlanComparison>>(`/recovery-plans/${planId}/simulate`, {
      method: 'POST',
    }),

  checkDynamicReplan: (disruptionId: string) =>
    request<ApiItemResponse<ReplanCheckResult>>(`/disruptions/${disruptionId}/replan-check`, {
      method: 'POST',
    }),

  getWorkspacePlans: (params?: { status?: string; severity?: string; priority?: number }) =>
    request<ApiListResponse<WorkspacePlanRecord>>(`/approval-workspace/plans${toQuery(params)}`),

  getPlanApprovalDetails: (planId: string) =>
    request<ApiItemResponse<PlanApprovalDetails>>(`/recovery-plans/${planId}/approval-details`),

  approveRecoveryPlan: (
    planId: string,
    payload: { optionId: string; controllerId?: string; controllerName?: string; rationale: string; acknowledgeWarnings?: boolean }
  ) =>
    request<ApiItemResponse<PlanApprovalDetails>>(`/recovery-plans/${planId}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  modifyRecoveryOption: (
    planId: string,
    optionId: string,
    payload: {
      controllerId?: string;
      controllerName?: string;
      rationale: string;
      alternativeAssetCode?: string;
      alternativeServiceCode?: string;
      passengerRebookingCount?: number;
      proposedDelayMinutes?: number;
      notes?: string;
    }
  ) =>
    request<ApiItemResponse<PlanApprovalDetails>>(`/recovery-plans/${planId}/options/${optionId}/modify`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  rejectRecoveryOption: (
    planId: string,
    optionId: string,
    payload: { controllerId?: string; controllerName?: string; reason: string }
  ) =>
    request<ApiItemResponse<PlanApprovalDetails>>(`/recovery-plans/${planId}/options/${optionId}/reject`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  rejectRecoveryPlan: (
    planId: string,
    payload: { controllerId?: string; controllerName?: string; reason: string }
  ) =>
    request<ApiItemResponse<PlanApprovalDetails>>(`/recovery-plans/${planId}/reject`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executeRecoveryPlan: (
    planId: string,
    payload?: { controllerId?: string; controllerName?: string }
  ) =>
    request<ApiItemResponse<{ status: string; result: Record<string, unknown> }>>(`/recovery-plans/${planId}/execute`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  // ─── Step 7 – Passenger Portal & Notification Dispatch ───────────────────
  getAffectedPassengers: (params?: { filter?: string; search?: string; tier?: string; disruptionId?: string }) =>
    request<{ items: AffectedPassengerRecord[]; total: number; isSimulated: boolean }>(`/passengers/affected${toQuery(params)}`),

  getPassengerJourney: (passengerId: string) =>
    request<PassengerJourneyRecord>(`/passengers/${passengerId}/journey`),

  getPassengerNotifications: (passengerId: string) =>
    request<ApiListResponse<Record<string, unknown>>>(`/passengers/${passengerId}/notifications`),

  selfServiceLookup: (payload: { pnr: string; email: string }) =>
    request<SelfServiceResult>('/passenger-portal/lookup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  acknowledgeNotification: (notifId: string, payload: { pnr: string; email: string; note?: string }) =>
    request<{ updated: Record<string, unknown>; isSimulated: boolean }>(`/notifications/${notifId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  dispatchNotifications: (payload?: { disruptionId?: string; recoveryPlanId?: string }) =>
    request<NotificationDispatchResult>('/notifications/dispatch', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  retryNotification: (notifId: string) =>
    request<{ notification: Record<string, unknown>; isSimulated: boolean }>(`/notifications/${notifId}/retry`, {
      method: 'POST',
    }),

  generateNotificationsForPlan: (planId: string) =>
    request<NotificationDispatchResult>(`/recovery-plans/${planId}/notifications/generate`, {
      method: 'POST',
    }),

  // ─── Step 8 – Dynamic Replanning, Monitoring & Event Timeline ────────────
  getMonitoringStatus: () =>
    request<ApiItemResponse<MonitoringStatus>>('/monitoring/status'),

  getMonitoringOverview: () =>
    request<ApiItemResponse<MonitoringOverview>>('/monitoring/overview'),

  runMonitoringCycle: (payload?: { disruptionId?: string; autoReplan?: boolean }) =>
    request<ApiItemResponse<{ skipped: boolean; status: MonitoringStatus; details: Array<Record<string, unknown>> }>>('/monitoring/run', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  configureMonitoring: (payload: { enabled?: boolean; intervalMs?: number }) =>
    request<ApiItemResponse<MonitoringStatus>>('/monitoring/config', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getMonitoringChanges: (params?: { disruptionId?: string; impactLevel?: string; limit?: number }) =>
    request<ApiListResponse<OperationalChangeRecord>>(`/monitoring/changes${toQuery(params)}`),

  getDisruptionChanges: (disruptionId: string) =>
    request<ApiItemResponse<{
      disruptionId: string;
      recoveryPlanId: string | null;
      changesDetected: boolean;
      newChangesCount: number;
      allChanges: OperationalChangeRecord[];
      requiresReplan: boolean;
      reasons: string[];
    }>>(`/disruptions/${disruptionId}/changes`),

  getDisruptionTimeline: (disruptionId: string) =>
    request<ApiItemResponse<{ disruptionId: string; disruptionCode: string; events: TimelineEventRecord[] }>>(`/disruptions/${disruptionId}/timeline`),

  triggerDisruptionReplan: (disruptionId: string, payload?: { force?: boolean }) =>
    request<ApiItemResponse<{
      replanTriggered: boolean;
      disruptionId: string;
      expiredPlanId: string | null;
      newPlan: RecoveryPlanSummary | null;
      reason: string;
    }>>(`/disruptions/${disruptionId}/replan`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  getRecoveryHistory: (disruptionId: string) =>
    request<ApiItemResponse<{
      disruption: { id: string; code: string; title: string; status: string; severity: string };
      latestPlan: RecoveryPlanSummary | null;
      previousPlans: RecoveryPlanSummary[];
      allPlans: RecoveryPlanSummary[];
    }>>(`/disruptions/${disruptionId}/recovery-history`),

  // Step 10 – Hackathon Demo Mode
  getDemoScenarios: () => request<ApiListResponse<DemoScenarioDefinition>>('/demo/scenarios'),

  prepareDemoScenario: (scenarioKey: DemoScenarioKey) =>
    request<ApiItemResponse<PreparedDemoScenarioResult>>('/demo/prepare-scenario', {
      method: 'POST',
      body: JSON.stringify({ scenarioKey }),
    }),

  simulateDemoDrift: (disruptionId: string) =>
    request<ApiItemResponse<{
      disruption: DisruptionRecord;
      previousDurationMin: number;
      newDurationMin: number;
      previousSeverity: string;
      newSeverity: string;
    }>>(`/demo/disruptions/${disruptionId}/drift`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  resetDemoData: (confirm: 'RESET_DEMO_DATA') =>
    request<ApiItemResponse<{ removedCount: number; removedCodes: string[] }>>('/demo/reset', {
      method: 'POST',
      body: JSON.stringify({ confirm }),
    }),

  // Step 11 – Live Weather Integration (Open-Meteo)
  getWeatherStatus: () => request<{ data: WeatherServiceStatus }>('/weather/status'),

  configureWeather: (payload: {
    autoRefreshEnabled?: boolean;
    refreshIntervalMs?: number;
    staleAfterMs?: number;
  }) =>
    request<{ data: WeatherServiceStatus }>('/weather/config', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  refreshWeather: (payload?: { force?: boolean; locationCodes?: string[] }) =>
    request<{ data: WeatherRefreshResult }>('/weather/refresh', {
      method: 'POST',
      body: JSON.stringify(payload ?? { force: true }),
    }),

  getWeatherObservations: (params?: { locationType?: string; riskOnly?: boolean }) =>
    request<{
      data: {
        observations: WeatherObservationRecord[];
        total: number;
        missingLocations: string[];
        status: WeatherServiceStatus;
      };
    }>(`/weather/observations${toQuery(params as Record<string, string | number | undefined>)}`),

  getWeatherAdvisories: (params?: { status?: string; riskLevel?: string }) =>
    request<{ data: WeatherAdvisoryRecord[]; total: number }>(`/weather/advisories${toQuery(params)}`),

  initiateWeatherAnalysis: (advisoryId: string) =>
    request<{
      data: {
        advisory: WeatherAdvisoryRecord;
        disruption: DisruptionRecord;
        alreadyInitiated: boolean;
      };
    }>(`/weather/advisories/${advisoryId}/initiate-analysis`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // Step 12 – Advanced Intelligence, Digital Twin, War Room, Radar & Compensation
  getRippleGraph: (disruptionId: string) =>
    request<{ data: RippleGraphData }>(`/disruptions/${disruptionId}/ripple-graph`),

  simulateDigitalTwin: (disruptionId: string, payload: { durationMin: number; cancelFlightId?: string }) =>
    request<{ data: DigitalTwinResult }>(`/disruptions/${disruptionId}/digital-twin`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPlanIntelligence: (planId: string) =>
    request<{ data: PlanIntelligenceData }>(`/recovery-plans/${planId}/intelligence`),

  getPredictiveRadar: () =>
    request<{ data: PredictiveRadarData }>('/intelligence/predictive-radar'),

  getOverridePatterns: () =>
    request<{ data: OverridePatternsData }>('/intelligence/override-patterns'),

  getCrowdDensity: () =>
    request<{ data: CrowdDensityData }>('/intelligence/crowd-density'),

  getMultimodalAlternatives: (disruptionId: string) =>
    request<{ data: { disruptionId: string; note: string; alternatives: Array<{ id: string; mode: string; serviceCode: string; route: string; departureTime: string; arrivalTime: string; estimatedTravelMin: number; suitability: string; bookingStatus: string }> } }>(`/disruptions/${disruptionId}/multimodal-alternatives`),

  getCrewReroster: (disruptionId: string) =>
    request<{ data: { disruptionId: string; recommendations: Array<{ crewId: string; employeeCode: string; name: string; role: string; baseLocation: string; remainingDutyHours: number; validation: string; feasibilityNote: string }> } }>(`/disruptions/${disruptionId}/crew-reroster`),

  getPassengerCompensation: (passengerId: string) =>
    request<{ data: PassengerCompensationData }>(`/passengers/${passengerId}/compensation`),

  askPassengerAssistant: (payload: { pnr: string; email: string; question: string }) =>
    request<{ data: PassengerAssistantReply }>('/passenger-portal/assistant', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // User-Driven Live Disruption Intelligence, Location Search & Provider Health
  searchLocations: (q: string, type?: 'AIRPORT' | 'RAILWAY') =>
    request<{ data: LocationSearchItem[]; total: number }>(
      `/locations/search${toQuery({ q, type })}`
    ),

  findNearestLocation: (lat: number, lon: number, type?: 'AIRPORT' | 'RAILWAY') =>
    request<{ data: { nearest: LocationSearchItem | null; alternatives: LocationSearchItem[] } }>(
      `/locations/nearest${toQuery({ lat, lon, type })}`
    ),

  analyzeLocation: (code: string, refresh = true) =>
    request<{ data: LocationAnalysisResult }>(`/locations/${encodeURIComponent(code)}/analysis?refresh=${refresh}`),

  extractNaturalLanguageProblem: (payload: {
    description: string;
    locationCode?: string;
    category?: string;
    startTime?: string;
    expectedDurationMin?: number;
    affectedServiceCode?: string;
    constraints?: string;
  }) =>
    request<{ data: ExtractedProblemResult }>('/disruptions/analyze-natural-language', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  simulateUserProblem: (payload: {
    title: string;
    locationCode?: string | null;
    category: ExtractedProblemResult['category'];
    expectedDurationMin: number;
    affectedServiceCode?: string | null;
    whatIf?: {
      stormExtensionMin?: number;
      cancelService?: boolean;
      useAlternativeAsset?: boolean;
      rerouteTrain?: boolean;
      rebookPassengers?: boolean;
    };
  }) =>
    request<{ data: UserDrivenSimulationResult }>('/disruptions/user-driven/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createAndAnalyzeUserDisruption: (payload: {
    title: string;
    description: string;
    locationCode: string;
    category: ExtractedProblemResult['category'];
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    expectedDurationMin: number;
    affectedServiceCode?: string | null;
  }) =>
    request<{
      data: {
        sourceTag: string;
        disruption: DisruptionRecord;
        impact: ImpactAnalysisResult;
        recoveryPlan: RecoveryPlanSummary;
        controllerApprovalMandatory: boolean;
      };
    }>('/disruptions/user-driven/create-and-analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProvidersHealth: () =>
    request<{ data: ProvidersHealthResult }>('/providers/health'),

  // User Operational Data Upload Center (CSV / XLSX)
  getImportFormats: () =>
    request<{ data: { formats: string[]; entities: Array<{ entityType: ImportEntityType; fields: Array<{ key: string; label: string; required: boolean }> }> } }>('/data-import/formats'),

  previewDataImport: async (file: File, entityType: ImportEntityType, columnMapping?: Record<string, string>) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('entityType', entityType);
    if (columnMapping) fd.append('columnMapping', JSON.stringify(columnMapping));
    const res = await fetch(`${API_BASE}/data-import/preview`, {
      method: 'POST',
      headers: { 'X-Resq-Mode': getModeHeader() },
      body: fd,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = (body as { error?: { code?: string; message?: string } }).error;
      throw new ApiError(res.status, err?.code ?? 'UPLOAD_ERROR', err?.message ?? `Upload failed (${res.status})`);
    }
    return body as { data: ImportPreviewResult };
  },

  confirmDataImport: (preview: ImportPreviewResult) =>
    request<{ data: { importedNew: number; updatedExisting: number; rejectedCount: number; duplicateCount: number } }>('/data-import/confirm', {
      method: 'POST',
      body: JSON.stringify({ preview }),
    }),

  getImportHistory: () =>
    request<{ data: ImportBatchRecord[]; total: number }>('/data-import/history'),

  getNormalModeSummary: () =>
    request<{ data: NormalModeSummary }>('/data-import/summary'),

  clearNormalModeData: () =>
    request<{ data: { cleared: boolean } }>('/data-import/clear-normal', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  bulkImportData: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch(`${API_BASE}/data-import/bulk`, {
      method: 'POST',
      headers: { 'X-Resq-Mode': getModeHeader() },
      body: fd,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = (body as { error?: { code?: string; message?: string } }).error;
      throw new ApiError(res.status, err?.code ?? 'BULK_UPLOAD_ERROR', err?.message ?? `Bulk upload failed (${res.status})`);
    }
    return body as { data: Record<string, { accepted: number; rejected: number; errors: string[] }> };
  },
};

export type DemoScenarioKey = 'SCENARIO_A_WEATHER' | 'SCENARIO_B_RUNWAY' | 'SCENARIO_C_DYNAMIC';

export interface DemoScenarioDefinition {
  key: DemoScenarioKey;
  code: string;
  title: string;
  description: string;
  category: string;
  scenarioType: string;
  severity: string;
  location: string;
  expectedDurationMin: number;
  rootAssetCode: string;
  highlights: string[];
  preOrchestrateV1?: boolean;
  isSimulated: boolean;
}

export interface PreparedDemoScenarioResult {
  scenario: DemoScenarioDefinition;
  created: boolean;
  disruption: DisruptionRecord;
  impactSummary: ImpactAnalysisResult['summary'];
  latestPlanId: string | null;
  latestPlanCode: string | null;
  latestPlanStatus: string | null;
  isSimulated: boolean;
}

export interface MonitoringStatus {
  enabled: boolean;
  intervalMs: number;
  isCycleRunning: boolean;
  lastRunAt: string | null;
  totalCycles: number;
  lastCycleSummary: {
    disruptionsChecked: number;
    changesDetected: number;
    replansTriggered: number;
    disruptionsResolved: number;
    errors: string[];
  } | null;
  isSimulated: boolean;
}

export interface OperationalChangeRecord {
  id: string;
  disruptionId: string;
  recoveryPlanId: string | null;
  changeType: string;
  previousValue: string;
  currentValue: string;
  impactLevel: string;
  reason: string;
  detectedAt: string;
  isSimulated: boolean;
  disruption?: { id?: string; code: string; title: string; severity?: string; status?: string };
  recoveryPlan?: { id: string; code: string; version: number; status: string } | null;
}

export interface TimelineEventRecord {
  id: string;
  timestamp: string;
  stage: string;
  title: string;
  description: string;
  actorType: string;
  actorId: string;
  entityType: string;
  entityId: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';
  isSimulated: boolean;
}

export interface MonitoringOverview {
  monitoring: MonitoringStatus;
  summary: {
    activeDisruptionsCount: number;
    replanningRequiredCount: number;
    pendingApprovalsCount: number;
    executedPlansCount: number;
    expiredPlansCount: number;
    servicesAtRiskCount: number;
    passengersAffectedCount: number;
    assetAvailabilityPct: number;
    operationalAssetsCount: number;
    totalAssetsCount: number;
  };
  activeDisruptions: Array<{
    id: string;
    code: string;
    title: string;
    severity: string;
    status: string;
    location: string;
    expectedDurationMin: number;
    impactsCount: number;
    changesCount: number;
    latestPlan: {
      id: string;
      code: string;
      version: number;
      status: string;
      replanNeeded: boolean;
      replanReason: string | null;
      lastEvaluatedAt: string | null;
    } | null;
  }>;
  recentChanges: OperationalChangeRecord[];
  latestAgentRuns: Array<AgentRunRecord & { disruption?: { code: string } | null }>;
  isSimulated: boolean;
}

export interface WeatherServiceStatus {
  provider: string;
  autoRefreshEnabled: boolean;
  refreshIntervalMs: number;
  staleAfterMs: number;
  minRefreshGapMs: number;
  timeoutMs: number;
  lastRefreshAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  isRefreshing: boolean;
}

export interface WeatherRefreshResult {
  source: 'LIVE' | 'CACHED' | 'STALE';
  provider: string;
  refreshedCount: number;
  advisoriesCreated: number;
  fallbackUsed: boolean;
  skippedThrottle?: boolean;
  error: string | null;
  fetchedAt: string | null;
}

export interface WeatherObservationRecord {
  id: string;
  locationCode: string;
  locationName: string;
  locationType: 'AIRPORT' | 'RAILWAY';
  latitude: number;
  longitude: number;
  provider: string;
  dataStatus: 'LIVE' | 'CACHED' | 'STALE';
  isLive: boolean;
  temperatureC: number;
  relativeHumidityPct: number;
  precipitationMm: number;
  rainMm: number;
  windSpeedKmh: number;
  windGustsKmh: number;
  windDirectionDeg: number;
  visibilityMeters: number;
  cloudCoverPct: number;
  weatherCode: number;
  weatherCondition: string;
  observedAt: string;
  fetchedAt: string;
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE';
  hazardTypes: string[];
  impactExplanation: string;
}

export interface WeatherAdvisoryRecord {
  id: string;
  locationCode: string;
  locationName: string;
  locationType: 'AIRPORT' | 'RAILWAY';
  riskLevel: 'LOW' | 'MODERATE' | 'HIGH' | 'SEVERE';
  hazardTypes: string[];
  weatherCondition: string;
  observedValues: Record<string, number>;
  dataSource: string;
  dataStatus: 'LIVE' | 'CACHED' | 'STALE';
  observedAt: string;
  impactExplanation: string;
  status: string;
  disruptionId: string | null;
  createdAt: string;
}

export interface RippleNode {
  id: string;
  type: 'DISRUPTION' | 'INFRASTRUCTURE' | 'FLIGHT' | 'TRAIN' | 'CREW' | 'PASSENGER' | 'RECOVERY';
  label: string;
  sublabel: string;
  status: 'DISRUPTED' | 'IMPACTED' | 'RECOVERED' | 'UNRESOLVED' | 'INFO';
  details: Record<string, unknown>;
}

export interface RippleEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  animated: boolean;
  status: 'IMPACTED' | 'RECOVERED';
}

export interface RippleGraphData {
  disruptionId: string;
  disruptionCode: string;
  planStatus: string | null;
  summary: { totalNodes: number; totalEdges: number; totalImpacted: number; totalRecovered: number };
  nodes: RippleNode[];
  edges: RippleEdge[];
  isSimulated: boolean;
}

export interface DigitalTwinResult {
  isSimulatedFuture: boolean;
  readOnlyNotice: string;
  disruptionId: string;
  disruptionCode: string;
  input: { durationMin: number; cancelFlightId: string | null; cancelledFlightNumber: string | null };
  metrics: {
    estimatedDelayMinutes: number;
    affectedServicesCount: number;
    affectedPassengersCount: number;
    connectionFailuresCount: number;
    estimatedRecoveryTimeMin: number;
    estimatedTotalCost: number;
  };
  strategies: Array<{
    strategyType: string;
    validationStatus: 'VALID' | 'WARNING' | 'BLOCKED';
    constraints: string[];
    estimatedCost: number;
    expectedDelayMinutes: number;
    estimatedRecoveryTimeMin: number;
    passengersRecoveredCount: number;
    passengersRemainingCount: number;
    connectionSuccessRate: number;
  }>;
}

export interface PlanIntelligenceData {
  planId: string;
  planCode: string;
  planStatus: string;
  controllerApprovalMandatory: boolean;
  options: Array<{
    id: string;
    code: string;
    label: string;
    strategyType: string;
    validationStatus: 'VALID' | 'WARNING' | 'BLOCKED';
    estimatedCost: number;
    expectedDelayMinutes: number;
    estimatedRecoveryTimeMin: number;
    passengersRecoveredCount: number;
    passengersRemainingCount: number;
    connectionSuccessRate: number;
    fairness: {
      score: number;
      priorityProtected: number;
      totalPriorityPassengers: number;
      connectingPassengers: number;
      strandedPassengers: number;
      connectionSuccessPct: number;
      explanation: string;
    };
    carbon: {
      estimatedCo2Kg: number;
      baselineFlightCo2Kg: number;
      co2DeltaKg: number;
      assumption: string;
    };
    confidenceBreakdown: {
      overall: number;
      dataFreshness: number;
      constraintSlack: number;
      weatherCertainty: number;
      weatherDataStatus: string;
      sourceTimestamp: string;
      sensitivityNote: string;
    };
  }>;
  warRoom: {
    costSaver: { recommendedOptionId: string | null; recommendedLabel: string; argument: string };
    passengerExperience: { recommendedOptionId: string | null; recommendedLabel: string; argument: string };
    safetyRegulation: { recommendedOptionId: string | null; recommendedLabel: string; argument: string };
    judge: {
      advisoryOnly: boolean;
      recommendedOptionId: string | null;
      recommendedLabel: string;
      disagreements: string[];
      rationale: string;
      whyOthersNotSelected: Array<{ label: string; status: string; reason: string }>;
    };
  };
  costTicker: {
    isEstimated: boolean;
    delayCost: number;
    passengerAssistanceCost: number;
    rebookingCost: number;
    operationalRecoveryCost: number;
    totalEstimatedCost: number;
    assumption: string;
  };
}

export interface PredictiveRadarData {
  advisoryOnly: boolean;
  generatedAt: string;
  predictions: Array<{
    id: string;
    location: string;
    predictedRisk: string;
    severity: 'MODERATE' | 'HIGH';
    expectedWindow: string;
    isConfirmedDisruption: false;
    evidence: string[];
    atRiskServices: string[];
  }>;
  total: number;
}

export interface OverridePatternsData {
  totalDecisions: number;
  modificationsCount: number;
  rejectionsCount: number;
  patterns: string[];
  recentOverrides: Array<{
    id: string;
    decisionType: string;
    controllerName: string;
    rationale: string;
    disruptionCode: string;
    decidedAt: string;
  }>;
}

export interface CrowdDensityData {
  isSimulated: boolean;
  disclaimer: string;
  zones: Array<{ zone: string; densityPct: number; status: string; suggestedAlternative: string }>;
}

export interface PassengerCompensationData {
  passengerId: string;
  passengerName: string;
  requiresHumanReview: boolean;
  assessments: Array<{
    bookingId: string;
    pnr: string;
    route: string;
    jurisdiction: string;
    ruleVersion: string;
    requiresHumanReview: boolean;
    eligibility: { meals: boolean; hotel: boolean; refund: boolean; rebookingAssistance: boolean };
    explanation: string;
  }>;
}

export interface PassengerAssistantReply {
  pnr: string;
  passengerName: string;
  bookingStatus: string;
  serviceSummary: string;
  answer: string;
  notificationsCount: number;
}

export interface LocationSearchItem {
  code: string;
  name: string;
  type: 'AIRPORT' | 'RAILWAY';
  latitude: number;
  longitude: number;
  source: 'CURATED' | 'CUSTOM' | 'GEOCODED';
  distanceKm?: number;
  icaoCode?: string;
}

export interface LocationAnalysisResult {
  selectedLocation: LocationSearchItem;
  currentWeather: {
    temperatureC: number;
    relativeHumidityPct: number;
    precipitationMm: number;
    rainMm: number;
    windSpeedKmh: number;
    windGustsKmh: number;
    windDirectionDeg: number;
    visibilityMeters: number;
    cloudCoverPct: number;
    weatherCondition: string;
    observedAt: string;
    dataStatus: 'LIVE' | 'CACHED' | 'STALE';
    dataTag: string;
    forecast: Array<{
      time: string;
      temperatureC: number;
      precipitationProbabilityPct: number;
      precipitationMm: number;
      windSpeedKmh: number;
      windGustsKmh: number;
      visibilityMeters: number;
      weatherCondition: string;
    }>;
  } | null;
  weatherRisk: {
    riskLevel: string;
    hazardTypes: string[];
    impactExplanation: string;
    expectedWindow: string;
  };
  aviationWeather: {
    icaoCode: string | null;
    provider: string;
    dataStatus: string;
    metarRaw: string | null;
    tafRaw: string | null;
    flightCategory: string | null;
    observedAt: string | null;
    errorMessage: string | null;
  };
  transportStatus: {
    liveProvider: {
      locationCode: string;
      transportType: 'AIRPORT' | 'RAILWAY';
      providerName: string;
      providerStatus: string;
      requiredConfig: string | null;
      fetchedAt: string | null;
      errorMessage: string | null;
      flights: Array<{
        flightNumber: string;
        airline: string;
        origin: string;
        destination: string;
        status: string;
        delayMinutes: number;
        terminal: string | null;
        gate: string | null;
      }>;
      trains: Array<{
        trainNumber: string;
        trainName: string;
        origin: string;
        destination: string;
        runningStatus: string;
        delayMinutes: number;
        platform: string | null;
      }>;
    };
    internalSimulatedServices: {
      sourceTag: string;
      note: string;
      flights: Array<{ id: string; flightNumber: string; airline: string; origin: string; destination: string; status: string; delayMinutes: number }>;
      trains: Array<{ id: string; trainNumber: string; trainName: string; origin: string; destination: string; status: string; delayMinutes: number }>;
    };
  };
  confirmedDisruptions: Array<{ id: string; code: string; title: string; severity: string; status: string; reportedAt: string }>;
  potentialDisruptions: Array<{ title: string; riskLevel: string; expectedWindow: string; evidence: string; note: string; sourceTag: string }>;
  actualReportedDelays: Array<{ serviceCode: string; operator: string; status: string; delayMinutes: number; sourceTag: string; provider: string }>;
  predictedDelayRisks: Array<{ scope: string; estimatedDelayBandMin: string; confidenceNote: string; sourceTag: string }>;
  impactSummary: {
    internalServicesCount: number;
    activeDisruptionsCount: number;
    hasOperatorRecords: boolean;
    missingInformation: string[];
  };
  recommendedActions: string[];
  dataSources: Array<{ name: string; status: string; timestamp: string | null }>;
}

export interface ExtractedProblemResult {
  title: string;
  description: string;
  locationCode: string | null;
  locationName: string | null;
  transportType: 'AIRPORT' | 'RAILWAY' | 'MULTIMODAL';
  category: 'WEATHER' | 'RUNWAY_CLOSURE' | 'SIGNAL_FAILURE' | 'AIRCRAFT_FAULT' | 'CREW_SHORTAGE' | 'POWER_FAILURE' | 'OPERATIONAL';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  expectedDurationMin: number;
  startTime: string;
  affectedServiceCode: string | null;
  additionalConstraints: string[];
  missingInformation: string[];
  assumptions: string[];
  extractionSource: string;
}

export interface UserDrivenSimulationResult {
  isSimulated: boolean;
  sourceTag: string;
  dbMutated: boolean;
  notificationsSent: boolean;
  assumptions: {
    locationCode: string | null;
    effectiveDurationMin: number;
    hasOperatorRecords: boolean;
    passengerImpactKnown?: boolean;
    crewImpactKnown?: boolean;
    passengerImpactLabel?: string;
    crewImpactLabel?: string;
    affectedServicesEvaluated: number;
    affectedPassengersEvaluated: number;
  };
  options: Array<{
    strategyType: string;
    label: string;
    validationStatus: string;
    constraints: string[];
    estimatedCost: number;
    expectedDelayMinutes: number;
    estimatedRecoveryTimeMin: number;
    passengersRecoveredCount: number;
    passengersRemainingCount: number;
    advantages: string[];
    disadvantages: string[];
    isExecutable: boolean;
  }>;
}

export interface ProvidersHealthResult {
  locationSearch: { provider: string; configured: boolean; supportedCount: number };
  weather: { provider: string; configured: boolean; requiresApiKey: boolean; lastSuccessAt: string | null; lastError: string | null };
  aviationWeather: { provider: string; configured: boolean; requiresApiKey: boolean; cachedLocations: number };
  flightStatus: { provider: string; configured: boolean; requiresApiKey: boolean; cachedLocations: number };
  railwayStatus: { provider: string; configured: boolean; requiresApiKey: boolean; cachedLocations: number };
  aiExtractor: { provider: string; configured: boolean; requiresApiKey: boolean };
}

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
  columnMapping: Record<string, string>;
  totalRows: number;
  acceptedCount: number;
  updateCount: number;
  rejectedCount: number;
  duplicateCount: number;
  rows: ImportRowValidation[];
}

export interface ImportBatchRecord {
  id: string;
  entityType: ImportEntityType;
  fileName: string;
  fileFormat: string;
  totalRows: number;
  acceptedCount: number;
  rejectedCount: number;
  duplicateCount: number;
  importedAt: string;
  validationErrors: Array<{ rowNumber: number; status: string; errors: string[] }>;
}

export interface NormalModeSummary {
  flights: number;
  aircraft: number;
  trains: number;
  passengers: number;
  bookings: number;
  crew: number;
  assets: number;
  activeDisruptions: number;
  recoveryPlans: number;
  hasUploadedData: boolean;
}
