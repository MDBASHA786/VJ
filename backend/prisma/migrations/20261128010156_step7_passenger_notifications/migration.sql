-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "originalJourneyJson" TEXT;
ALTER TABLE "Booking" ADD COLUMN "rebookedAt" DATETIME;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "disruptionId" TEXT,
    "recoveryPlanId" TEXT,
    "passengerId" TEXT NOT NULL,
    "bookingId" TEXT,
    "channel" TEXT NOT NULL,
    "templateType" TEXT NOT NULL,
    "subject" TEXT,
    "messageBody" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT,
    "priorityScore" INTEGER NOT NULL DEFAULT 0,
    "providerName" TEXT,
    "providerResponseJson" TEXT,
    "failureReason" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "sentAt" DATETIME,
    "deliveredAt" DATETIME,
    "acknowledgedAt" DATETIME,
    "acknowledgementNote" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Notification_disruptionId_fkey" FOREIGN KEY ("disruptionId") REFERENCES "Disruption" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Notification_passengerId_fkey" FOREIGN KEY ("passengerId") REFERENCES "Passenger" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Notification_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Notification" ("bookingId", "channel", "createdAt", "disruptionId", "id", "isSimulated", "messageBody", "passengerId", "sentAt", "status", "templateType", "updatedAt") SELECT "bookingId", "channel", "createdAt", "disruptionId", "id", "isSimulated", "messageBody", "passengerId", "sentAt", "status", "templateType", "updatedAt" FROM "Notification";
DROP TABLE "Notification";
ALTER TABLE "new_Notification" RENAME TO "Notification";
CREATE UNIQUE INDEX "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");
CREATE INDEX "Notification_passengerId_status_idx" ON "Notification"("passengerId", "status");
CREATE INDEX "Notification_disruptionId_idx" ON "Notification"("disruptionId");
CREATE INDEX "Notification_recoveryPlanId_idx" ON "Notification"("recoveryPlanId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
