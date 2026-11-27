-- CreateTable
CREATE TABLE "WeatherObservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "locationCode" TEXT NOT NULL,
    "locationName" TEXT NOT NULL,
    "locationType" TEXT NOT NULL,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'Open-Meteo',
    "dataStatus" TEXT NOT NULL DEFAULT 'LIVE',
    "isLive" BOOLEAN NOT NULL DEFAULT true,
    "temperatureC" REAL NOT NULL,
    "relativeHumidityPct" REAL NOT NULL,
    "precipitationMm" REAL NOT NULL,
    "rainMm" REAL NOT NULL,
    "windSpeedKmh" REAL NOT NULL,
    "windGustsKmh" REAL NOT NULL,
    "windDirectionDeg" REAL NOT NULL,
    "visibilityMeters" REAL NOT NULL,
    "cloudCoverPct" REAL NOT NULL,
    "weatherCode" INTEGER NOT NULL,
    "weatherCondition" TEXT NOT NULL,
    "forecastJson" TEXT NOT NULL DEFAULT '[]',
    "rawJson" TEXT NOT NULL DEFAULT '{}',
    "observedAt" DATETIME NOT NULL,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "WeatherAdvisory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "locationCode" TEXT NOT NULL,
    "locationName" TEXT NOT NULL,
    "locationType" TEXT NOT NULL,
    "riskLevel" TEXT NOT NULL,
    "hazardTypesJson" TEXT NOT NULL DEFAULT '[]',
    "weatherCondition" TEXT NOT NULL,
    "observedValuesJson" TEXT NOT NULL DEFAULT '{}',
    "dataSource" TEXT NOT NULL DEFAULT 'Open-Meteo',
    "dataStatus" TEXT NOT NULL DEFAULT 'LIVE',
    "observedAt" DATETIME NOT NULL,
    "impactExplanation" TEXT NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "disruptionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "WeatherObservation_locationCode_key" ON "WeatherObservation"("locationCode");

-- CreateIndex
CREATE INDEX "WeatherObservation_locationCode_fetchedAt_idx" ON "WeatherObservation"("locationCode", "fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WeatherAdvisory_dedupKey_key" ON "WeatherAdvisory"("dedupKey");

-- CreateIndex
CREATE INDEX "WeatherAdvisory_locationCode_riskLevel_idx" ON "WeatherAdvisory"("locationCode", "riskLevel");

-- CreateIndex
CREATE INDEX "WeatherAdvisory_status_createdAt_idx" ON "WeatherAdvisory"("status", "createdAt");
