-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Disruption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "scenarioType" TEXT,
    "severity" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 2,
    "status" TEXT NOT NULL DEFAULT 'DETECTED',
    "location" TEXT NOT NULL,
    "expectedDurationMin" INTEGER NOT NULL DEFAULT 120,
    "rootAssetId" TEXT,
    "detectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAnalyzedAt" DATETIME,
    "impactSummaryJson" TEXT,
    "resolvedAt" DATETIME,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Disruption_rootAssetId_fkey" FOREIGN KEY ("rootAssetId") REFERENCES "Asset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Disruption" ("category", "code", "createdAt", "description", "detectedAt", "id", "isSimulated", "location", "priority", "resolvedAt", "rootAssetId", "severity", "status", "title", "updatedAt") SELECT "category", "code", "createdAt", "description", "detectedAt", "id", "isSimulated", "location", "priority", "resolvedAt", "rootAssetId", "severity", "status", "title", "updatedAt" FROM "Disruption";
DROP TABLE "Disruption";
ALTER TABLE "new_Disruption" RENAME TO "Disruption";
CREATE UNIQUE INDEX "Disruption_code_key" ON "Disruption"("code");
CREATE INDEX "Disruption_status_severity_idx" ON "Disruption"("status", "severity");
CREATE INDEX "Disruption_category_idx" ON "Disruption"("category");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
