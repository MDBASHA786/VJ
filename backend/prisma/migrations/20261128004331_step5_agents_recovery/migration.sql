-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AgentRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workflowRunId" TEXT,
    "disruptionId" TEXT,
    "agentName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "inputJson" TEXT NOT NULL DEFAULT '{}',
    "outputJson" TEXT NOT NULL DEFAULT '{}',
    "nextAgent" TEXT,
    "confidence" REAL,
    "durationMs" INTEGER,
    "executionMode" TEXT NOT NULL DEFAULT 'DETERMINISTIC',
    "providerUsed" TEXT,
    "fallbackUsed" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "AgentRun_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AgentRun" ("agentName", "completedAt", "confidence", "disruptionId", "durationMs", "id", "inputJson", "isSimulated", "nextAgent", "outputJson", "startedAt", "status") SELECT "agentName", "completedAt", "confidence", "disruptionId", "durationMs", "id", "inputJson", "isSimulated", "nextAgent", "outputJson", "startedAt", "status" FROM "AgentRun";
DROP TABLE "AgentRun";
ALTER TABLE "new_AgentRun" RENAME TO "AgentRun";
CREATE INDEX "AgentRun_disruptionId_startedAt_idx" ON "AgentRun"("disruptionId", "startedAt");
CREATE INDEX "AgentRun_workflowRunId_idx" ON "AgentRun"("workflowRunId");
CREATE TABLE "new_RecoveryOption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recoveryPlanId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "strategyType" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "estimatedCost" REAL NOT NULL DEFAULT 0,
    "expectedDelayMinutes" INTEGER NOT NULL DEFAULT 0,
    "estimatedRecoveryTimeMin" INTEGER NOT NULL DEFAULT 0,
    "passengersAffectedCount" INTEGER NOT NULL DEFAULT 0,
    "passengersRecoveredCount" INTEGER NOT NULL DEFAULT 0,
    "passengersRemainingCount" INTEGER NOT NULL DEFAULT 0,
    "servicesRecoveredCount" INTEGER NOT NULL DEFAULT 0,
    "connectionSuccessRate" REAL NOT NULL DEFAULT 0,
    "crewImpactSummary" TEXT NOT NULL,
    "assetAvailabilitySummary" TEXT NOT NULL,
    "assetRequirementsJson" TEXT NOT NULL DEFAULT '[]',
    "validationStatus" TEXT NOT NULL DEFAULT 'VALID',
    "constraintsJson" TEXT NOT NULL DEFAULT '[]',
    "validationDetailsJson" TEXT NOT NULL DEFAULT '{}',
    "simulationDetailsJson" TEXT NOT NULL DEFAULT '{}',
    "confidenceScore" REAL NOT NULL DEFAULT 0,
    "advantagesJson" TEXT NOT NULL DEFAULT '[]',
    "disadvantagesJson" TEXT NOT NULL DEFAULT '[]',
    "actionsJson" TEXT NOT NULL DEFAULT '[]',
    "recommendationReason" TEXT,
    "aiExplanation" TEXT,
    "isRecommended" BOOLEAN NOT NULL DEFAULT false,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecoveryOption_recoveryPlanId_fkey" FOREIGN KEY ("recoveryPlanId") REFERENCES "RecoveryPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_RecoveryOption" ("actionsJson", "advantagesJson", "assetAvailabilitySummary", "code", "confidenceScore", "constraintsJson", "createdAt", "crewImpactSummary", "disadvantagesJson", "estimatedCost", "expectedDelayMinutes", "id", "isSimulated", "label", "passengersAffectedCount", "passengersRecoveredCount", "recoveryPlanId", "strategyType", "summary", "updatedAt", "validationStatus") SELECT "actionsJson", "advantagesJson", "assetAvailabilitySummary", "code", "confidenceScore", "constraintsJson", "createdAt", "crewImpactSummary", "disadvantagesJson", "estimatedCost", "expectedDelayMinutes", "id", "isSimulated", "label", "passengersAffectedCount", "passengersRecoveredCount", "recoveryPlanId", "strategyType", "summary", "updatedAt", "validationStatus" FROM "RecoveryOption";
DROP TABLE "RecoveryOption";
ALTER TABLE "new_RecoveryOption" RENAME TO "RecoveryOption";
CREATE INDEX "RecoveryOption_recoveryPlanId_idx" ON "RecoveryOption"("recoveryPlanId");
CREATE TABLE "new_RecoveryPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "disruptionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "generatedByAgentRunId" TEXT,
    "selectedOptionId" TEXT,
    "recommendationSummary" TEXT,
    "aiExplanation" TEXT,
    "replanNeeded" BOOLEAN NOT NULL DEFAULT false,
    "replanReason" TEXT,
    "lastEvaluatedAt" DATETIME,
    "snapshotJson" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecoveryPlan_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RecoveryPlan_generatedByAgentRunId_fkey" FOREIGN KEY ("generatedByAgentRunId") REFERENCES "AgentRun" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_RecoveryPlan" ("code", "createdAt", "disruptionId", "generatedByAgentRunId", "id", "isSimulated", "selectedOptionId", "status", "updatedAt", "version") SELECT "code", "createdAt", "disruptionId", "generatedByAgentRunId", "id", "isSimulated", "selectedOptionId", "status", "updatedAt", "version" FROM "RecoveryPlan";
DROP TABLE "RecoveryPlan";
ALTER TABLE "new_RecoveryPlan" RENAME TO "RecoveryPlan";
CREATE UNIQUE INDEX "RecoveryPlan_code_key" ON "RecoveryPlan"("code");
CREATE INDEX "RecoveryPlan_disruptionId_status_idx" ON "RecoveryPlan"("disruptionId", "status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
