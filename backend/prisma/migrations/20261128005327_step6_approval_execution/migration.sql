-- AlterTable
ALTER TABLE "ControllerDecision" ADD COLUMN "modificationsJson" TEXT;
ALTER TABLE "ControllerDecision" ADD COLUMN "newStatus" TEXT;
ALTER TABLE "ControllerDecision" ADD COLUMN "previousStatus" TEXT;

-- AlterTable
ALTER TABLE "RecoveryPlan" ADD COLUMN "approvedAt" DATETIME;
ALTER TABLE "RecoveryPlan" ADD COLUMN "approvedBy" TEXT;
ALTER TABLE "RecoveryPlan" ADD COLUMN "executedAt" DATETIME;
ALTER TABLE "RecoveryPlan" ADD COLUMN "executionError" TEXT;
ALTER TABLE "RecoveryPlan" ADD COLUMN "executionResultJson" TEXT;
ALTER TABLE "RecoveryPlan" ADD COLUMN "executionStartedAt" DATETIME;
ALTER TABLE "RecoveryPlan" ADD COLUMN "rejectedAt" DATETIME;
ALTER TABLE "RecoveryPlan" ADD COLUMN "rejectedBy" TEXT;
ALTER TABLE "RecoveryPlan" ADD COLUMN "rejectionReason" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "isRejected" BOOLEAN NOT NULL DEFAULT false,
    "rejectionReason" TEXT,
    "isModified" BOOLEAN NOT NULL DEFAULT false,
    "originalMetricsJson" TEXT,
    "modifiedParamsJson" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecoveryOption_recoveryPlanId_fkey" FOREIGN KEY ("recoveryPlanId") REFERENCES "RecoveryPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_RecoveryOption" ("actionsJson", "advantagesJson", "aiExplanation", "assetAvailabilitySummary", "assetRequirementsJson", "code", "confidenceScore", "connectionSuccessRate", "constraintsJson", "createdAt", "crewImpactSummary", "disadvantagesJson", "estimatedCost", "estimatedRecoveryTimeMin", "expectedDelayMinutes", "id", "isRecommended", "isSimulated", "label", "passengersAffectedCount", "passengersRecoveredCount", "passengersRemainingCount", "recommendationReason", "recoveryPlanId", "servicesRecoveredCount", "simulationDetailsJson", "strategyType", "summary", "updatedAt", "validationDetailsJson", "validationStatus") SELECT "actionsJson", "advantagesJson", "aiExplanation", "assetAvailabilitySummary", "assetRequirementsJson", "code", "confidenceScore", "connectionSuccessRate", "constraintsJson", "createdAt", "crewImpactSummary", "disadvantagesJson", "estimatedCost", "estimatedRecoveryTimeMin", "expectedDelayMinutes", "id", "isRecommended", "isSimulated", "label", "passengersAffectedCount", "passengersRecoveredCount", "passengersRemainingCount", "recommendationReason", "recoveryPlanId", "servicesRecoveredCount", "simulationDetailsJson", "strategyType", "summary", "updatedAt", "validationDetailsJson", "validationStatus" FROM "RecoveryOption";
DROP TABLE "RecoveryOption";
ALTER TABLE "new_RecoveryOption" RENAME TO "RecoveryOption";
CREATE INDEX "RecoveryOption_recoveryPlanId_idx" ON "RecoveryOption"("recoveryPlanId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
