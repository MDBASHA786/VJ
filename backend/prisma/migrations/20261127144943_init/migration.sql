-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "subtype" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "healthScore" INTEGER NOT NULL DEFAULT 100,
    "status" TEXT NOT NULL DEFAULT 'OPERATIONAL',
    "lastTelemetryAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Flight" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "flightNumber" TEXT NOT NULL,
    "airline" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "scheduledDep" DATETIME NOT NULL,
    "scheduledArr" DATETIME NOT NULL,
    "estimatedDep" DATETIME NOT NULL,
    "estimatedArr" DATETIME NOT NULL,
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "aircraftAssetId" TEXT,
    "gateAssetId" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Flight_aircraftAssetId_fkey" FOREIGN KEY ("aircraftAssetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Flight_gateAssetId_fkey" FOREIGN KEY ("gateAssetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Train" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "trainNumber" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "line" TEXT NOT NULL,
    "originStation" TEXT NOT NULL,
    "destStation" TEXT NOT NULL,
    "scheduledDep" DATETIME NOT NULL,
    "scheduledArr" DATETIME NOT NULL,
    "estimatedDep" DATETIME NOT NULL,
    "estimatedArr" DATETIME NOT NULL,
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "trainsetAssetId" TEXT,
    "trackAssetId" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Train_trainsetAssetId_fkey" FOREIGN KEY ("trainsetAssetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Train_trackAssetId_fkey" FOREIGN KEY ("trackAssetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Passenger" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "tier" TEXT NOT NULL DEFAULT 'STANDARD',
    "specialNeeds" TEXT,
    "preferredChannel" TEXT NOT NULL DEFAULT 'EMAIL',
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pnr" TEXT NOT NULL,
    "passengerId" TEXT NOT NULL,
    "flightId" TEXT,
    "trainId" TEXT,
    "seatClass" TEXT NOT NULL DEFAULT 'ECONOMY',
    "seatNumber" TEXT NOT NULL,
    "connectionBookingId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Booking_passengerId_fkey" FOREIGN KEY ("passengerId") REFERENCES "Passenger" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Booking_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "Flight" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Booking_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Booking_connectionBookingId_fkey" FOREIGN KEY ("connectionBookingId") REFERENCES "Booking" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CrewMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "employeeCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "baseLocation" TEXT NOT NULL,
    "dutyHoursUsed" REAL NOT NULL DEFAULT 0,
    "maxDutyHours" REAL NOT NULL DEFAULT 12,
    "status" TEXT NOT NULL DEFAULT 'ON_DUTY',
    "assignedFlightId" TEXT,
    "assignedTrainId" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewMember_assignedFlightId_fkey" FOREIGN KEY ("assignedFlightId") REFERENCES "Flight" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewMember_assignedTrainId_fkey" FOREIGN KEY ("assignedTrainId") REFERENCES "Train" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Disruption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 2,
    "status" TEXT NOT NULL DEFAULT 'DETECTED',
    "location" TEXT NOT NULL,
    "rootAssetId" TEXT,
    "detectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Disruption_rootAssetId_fkey" FOREIGN KEY ("rootAssetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DisruptionImpact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "disruptionId" TEXT NOT NULL,
    "flightId" TEXT,
    "trainId" TEXT,
    "impactType" TEXT NOT NULL,
    "serviceAction" TEXT NOT NULL DEFAULT 'DELAYED',
    "estimatedDelayMin" INTEGER NOT NULL DEFAULT 0,
    "passengersAffected" INTEGER NOT NULL DEFAULT 0,
    "connectionsAtRisk" INTEGER NOT NULL DEFAULT 0,
    "crewAtRisk" INTEGER NOT NULL DEFAULT 0,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DisruptionImpact_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DisruptionImpact_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "Flight" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DisruptionImpact_trainId_fkey" FOREIGN KEY ("trainId") REFERENCES "Train" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WorkOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "disruptionId" TEXT,
    "assetId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'HIGH',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "assignedTeam" TEXT NOT NULL,
    "estimatedResolutionAt" DATETIME,
    "completedAt" DATETIME,
    "approvedByController" BOOLEAN NOT NULL DEFAULT false,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WorkOrder_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "WorkOrder_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RecoveryPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "disruptionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "generatedByAgentRunId" TEXT,
    "selectedOptionId" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecoveryPlan_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RecoveryPlan_generatedByAgentRunId_fkey" FOREIGN KEY ("generatedByAgentRunId") REFERENCES "AgentRun" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RecoveryOption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recoveryPlanId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "strategyType" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "estimatedCost" REAL NOT NULL DEFAULT 0,
    "expectedDelayMinutes" INTEGER NOT NULL DEFAULT 0,
    "passengersAffectedCount" INTEGER NOT NULL DEFAULT 0,
    "passengersRecoveredCount" INTEGER NOT NULL DEFAULT 0,
    "crewImpactSummary" TEXT NOT NULL,
    "assetAvailabilitySummary" TEXT NOT NULL,
    "validationStatus" TEXT NOT NULL DEFAULT 'VALID',
    "constraintsJson" TEXT NOT NULL DEFAULT '[]',
    "confidenceScore" REAL NOT NULL DEFAULT 0,
    "advantagesJson" TEXT NOT NULL DEFAULT '[]',
    "disadvantagesJson" TEXT NOT NULL DEFAULT '[]',
    "actionsJson" TEXT NOT NULL DEFAULT '[]',
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecoveryOption_recoveryPlanId_fkey" FOREIGN KEY ("recoveryPlanId") REFERENCES "RecoveryPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ControllerDecision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recoveryPlanId" TEXT NOT NULL,
    "recoveryOptionId" TEXT,
    "controllerId" TEXT NOT NULL,
    "controllerName" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "overrideFlagsJson" TEXT NOT NULL DEFAULT '[]',
    "decidedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "ControllerDecision_recoveryPlanId_fkey" FOREIGN KEY ("recoveryPlanId") REFERENCES "RecoveryPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ControllerDecision_recoveryOptionId_fkey" FOREIGN KEY ("recoveryOptionId") REFERENCES "RecoveryOption" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "disruptionId" TEXT,
    "passengerId" TEXT NOT NULL,
    "bookingId" TEXT,
    "channel" TEXT NOT NULL,
    "templateType" TEXT NOT NULL,
    "messageBody" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "sentAt" DATETIME,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Notification_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Notification_passengerId_fkey" FOREIGN KEY ("passengerId") REFERENCES "Passenger" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Notification_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "disruptionId" TEXT,
    "agentName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "inputJson" TEXT NOT NULL DEFAULT '{}',
    "outputJson" TEXT NOT NULL DEFAULT '{}',
    "nextAgent" TEXT,
    "confidence" REAL,
    "durationMs" INTEGER,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "AgentRun_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "disruptionId" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "detailsJson" TEXT NOT NULL DEFAULT '{}',
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Asset_code_key" ON "Asset"("code");

-- CreateIndex
CREATE INDEX "Asset_type_status_idx" ON "Asset"("type", "status");

-- CreateIndex
CREATE INDEX "Asset_location_idx" ON "Asset"("location");

-- CreateIndex
CREATE UNIQUE INDEX "Flight_flightNumber_key" ON "Flight"("flightNumber");

-- CreateIndex
CREATE INDEX "Flight_origin_destination_idx" ON "Flight"("origin", "destination");

-- CreateIndex
CREATE INDEX "Flight_status_idx" ON "Flight"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Train_trainNumber_key" ON "Train"("trainNumber");

-- CreateIndex
CREATE INDEX "Train_line_status_idx" ON "Train"("line", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Passenger_email_key" ON "Passenger"("email");

-- CreateIndex
CREATE INDEX "Passenger_tier_idx" ON "Passenger"("tier");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_pnr_key" ON "Booking"("pnr");

-- CreateIndex
CREATE INDEX "Booking_passengerId_idx" ON "Booking"("passengerId");

-- CreateIndex
CREATE INDEX "Booking_flightId_idx" ON "Booking"("flightId");

-- CreateIndex
CREATE INDEX "Booking_trainId_idx" ON "Booking"("trainId");

-- CreateIndex
CREATE INDEX "Booking_status_idx" ON "Booking"("status");

-- CreateIndex
CREATE UNIQUE INDEX "CrewMember_employeeCode_key" ON "CrewMember"("employeeCode");

-- CreateIndex
CREATE INDEX "CrewMember_role_status_idx" ON "CrewMember"("role", "status");

-- CreateIndex
CREATE INDEX "CrewMember_assignedFlightId_idx" ON "CrewMember"("assignedFlightId");

-- CreateIndex
CREATE INDEX "CrewMember_assignedTrainId_idx" ON "CrewMember"("assignedTrainId");

-- CreateIndex
CREATE UNIQUE INDEX "Disruption_code_key" ON "Disruption"("code");

-- CreateIndex
CREATE INDEX "Disruption_status_severity_idx" ON "Disruption"("status", "severity");

-- CreateIndex
CREATE INDEX "Disruption_category_idx" ON "Disruption"("category");

-- CreateIndex
CREATE INDEX "DisruptionImpact_disruptionId_idx" ON "DisruptionImpact"("disruptionId");

-- CreateIndex
CREATE UNIQUE INDEX "DisruptionImpact_disruptionId_flightId_key" ON "DisruptionImpact"("disruptionId", "flightId");

-- CreateIndex
CREATE UNIQUE INDEX "DisruptionImpact_disruptionId_trainId_key" ON "DisruptionImpact"("disruptionId", "trainId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkOrder_code_key" ON "WorkOrder"("code");

-- CreateIndex
CREATE INDEX "WorkOrder_status_priority_idx" ON "WorkOrder"("status", "priority");

-- CreateIndex
CREATE INDEX "WorkOrder_assetId_idx" ON "WorkOrder"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "RecoveryPlan_code_key" ON "RecoveryPlan"("code");

-- CreateIndex
CREATE INDEX "RecoveryPlan_disruptionId_status_idx" ON "RecoveryPlan"("disruptionId", "status");

-- CreateIndex
CREATE INDEX "RecoveryOption_recoveryPlanId_idx" ON "RecoveryOption"("recoveryPlanId");

-- CreateIndex
CREATE INDEX "ControllerDecision_recoveryPlanId_idx" ON "ControllerDecision"("recoveryPlanId");

-- CreateIndex
CREATE INDEX "Notification_passengerId_status_idx" ON "Notification"("passengerId", "status");

-- CreateIndex
CREATE INDEX "Notification_disruptionId_idx" ON "Notification"("disruptionId");

-- CreateIndex
CREATE INDEX "AgentRun_disruptionId_startedAt_idx" ON "AgentRun"("disruptionId", "startedAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_disruptionId_idx" ON "AuditLog"("disruptionId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
