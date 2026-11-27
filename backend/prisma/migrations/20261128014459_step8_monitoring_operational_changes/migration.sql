-- CreateTable
CREATE TABLE "OperationalChange" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "disruptionId" TEXT NOT NULL,
    "recoveryPlanId" TEXT,
    "changeType" TEXT NOT NULL,
    "previousValue" TEXT NOT NULL,
    "currentValue" TEXT NOT NULL,
    "impactLevel" TEXT NOT NULL DEFAULT 'MEDIUM',
    "reason" TEXT NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "detectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OperationalChange_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OperationalChange_recoveryPlanId_fkey" FOREIGN KEY ("recoveryPlanId") REFERENCES "RecoveryPlan" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "OperationalChange_dedupKey_key" ON "OperationalChange"("dedupKey");

-- CreateIndex
CREATE INDEX "OperationalChange_disruptionId_detectedAt_idx" ON "OperationalChange"("disruptionId", "detectedAt");

-- CreateIndex
CREATE INDEX "OperationalChange_recoveryPlanId_idx" ON "OperationalChange"("recoveryPlanId");
