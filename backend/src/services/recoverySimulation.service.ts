import type { StrategyType, ValidationStatus } from './recoveryValidation.service.js';

export interface SimulationInput {
  strategyType: StrategyType;
  validationStatus: ValidationStatus;
  expectedDurationMin: number;
  affectedFlightsCount: number;
  affectedTrainsCount: number;
  affectedPassengersCount: number;
  connectingJourneysCount: number;
  crewAtRiskCount: number;
  standbyCrewAvailableCount: number;
  operationalSpareAircraftCount: number;
  operationalSpareTrainsetCount: number;
  estimatedAlternativeSeatCapacity: number;
}

export interface RecoverySimulationResult {
  expectedDelayMinutes: number;
  estimatedRecoveryTimeMin: number;
  passengersRecoveredCount: number;
  passengersRemainingCount: number;
  servicesRecoveredCount: number;
  crewImpactSummary: string;
  estimatedCost: number;
  assetRequirements: string[];
  connectionSuccessRate: number;
  confidenceScore: number;
  simulationDetails: {
    formulaVersion: string;
    recoveryRatePct: number;
    costBreakdown: {
      baseStrategyCost: number;
      passengerCareCost: number;
      delayPenaltyCost: number;
      crewSwapCost: number;
    };
  };
}

/**
 * Deterministic recovery simulation engine.
 * Computes all operational metrics from database counts and explicit formulas.
 * Never uses random numbers.
 */
export function simulateRecoveryOption(input: SimulationInput): RecoverySimulationResult {
  const totalServices = input.affectedFlightsCount + input.affectedTrainsCount;
  const pax = input.affectedPassengersCount;

  // Deterministic delay & recovery time factors per strategy
  let delayFactor = 0.65;
  let recoveryTimeFactor = 1.0;
  let baseRecoveryRatio = 0.85;
  let baseCost = 350000;
  let perPaxCost = 1800;
  let connectionBonus = 0.85;
  const assetRequirements: string[] = [];

  switch (input.strategyType) {
    case 'ASSET_SWAP':
      delayFactor = 0.45;
      recoveryTimeFactor = 0.85;
      baseRecoveryRatio = 0.92;
      baseCost = 620000;
      perPaxCost = 1200;
      connectionBonus = 0.9;
      if (input.affectedFlightsCount > 0) assetRequirements.push('1x Spare Operational Aircraft + Departure Gate');
      if (input.affectedTrainsCount > 0) assetRequirements.push('1x Spare Operational Trainset + Clear Track');
      break;
    case 'REROUTE':
      delayFactor = 0.65;
      recoveryTimeFactor = 1.05;
      baseRecoveryRatio = 0.84;
      baseCost = 440000;
      perPaxCost = 2100;
      connectionBonus = 0.78;
      assetRequirements.push('Corridor Alternate Slots / Diversion Track');
      break;
    case 'HOLD_FOR_CONNECTIONS':
      delayFactor = 0.75;
      recoveryTimeFactor = 1.15;
      baseRecoveryRatio = 0.78;
      baseCost = 280000;
      perPaxCost = 1500;
      connectionBonus = 0.94;
      assetRequirements.push('Extended Gate / Platform Occupancy Window');
      break;
    case 'REBOOK_AND_BRIDGE':
      delayFactor = 0.9;
      recoveryTimeFactor = 1.3;
      baseRecoveryRatio = 0.74;
      baseCost = 310000;
      perPaxCost = 2600;
      connectionBonus = 0.65;
      assetRequirements.push('Alternative Scheduled Services + Ground Coach Bridge');
      break;
  }

  const expectedDelayMinutes = Math.max(15, Math.round(input.expectedDurationMin * delayFactor));
  const estimatedRecoveryTimeMin = Math.max(30, Math.round(input.expectedDurationMin * recoveryTimeFactor));

  // Cap passenger recovery by alternative capacity when rebooking/rerouting
  let effectiveRecoveryRatio = baseRecoveryRatio;
  if (
    (input.strategyType === 'REROUTE' || input.strategyType === 'REBOOK_AND_BRIDGE') &&
    pax > 0 &&
    input.estimatedAlternativeSeatCapacity < pax
  ) {
    const capRatio = input.estimatedAlternativeSeatCapacity / pax;
    effectiveRecoveryRatio = Math.max(0.45, Math.min(baseRecoveryRatio, Number((capRatio * 0.95).toFixed(2))));
  }

  if (input.validationStatus === 'BLOCKED') {
    effectiveRecoveryRatio = 0;
  }

  const passengersRecoveredCount = Math.min(pax, Math.round(pax * effectiveRecoveryRatio));
  const passengersRemainingCount = Math.max(0, pax - passengersRecoveredCount);
  const servicesRecoveredCount =
    input.validationStatus === 'BLOCKED'
      ? 0
      : Math.min(totalServices, Math.max(totalServices > 0 ? 1 : 0, Math.round(totalServices * effectiveRecoveryRatio)));

  const crewReplacementsNeeded = Math.min(input.crewAtRiskCount, input.standbyCrewAvailableCount);
  const unresolvedCrew = Math.max(0, input.crewAtRiskCount - input.standbyCrewAvailableCount);
  const crewImpactSummary =
    input.crewAtRiskCount === 0
      ? 'No duty-limit breaches; existing crew retained'
      : unresolvedCrew === 0
      ? `${crewReplacementsNeeded} standby crew swap(s) cover all duty risks`
      : `${crewReplacementsNeeded} standby swap(s); ${unresolvedCrew} crew duty risk(s) unresolved`;

  const passengerCareCost = passengersRemainingCount * 3200 + passengersRecoveredCount * perPaxCost;
  const delayPenaltyCost = expectedDelayMinutes * Math.max(1, totalServices) * 1800;
  const crewSwapCost = crewReplacementsNeeded * 45000;
  const estimatedCost = baseCost + passengerCareCost + delayPenaltyCost + crewSwapCost;

  const connectionSuccessRate =
    input.validationStatus === 'BLOCKED'
      ? 0
      : input.connectingJourneysCount === 0
      ? 100
      : Number((connectionBonus * 100).toFixed(1));

  // Deterministic confidence derived from validation status & data completeness
  let confidenceScore = 0.88;
  if (input.validationStatus === 'VALID') {
    confidenceScore = pax > 0 && totalServices > 0 ? 0.89 : 0.82;
  } else if (input.validationStatus === 'WARNING') {
    confidenceScore = unresolvedCrew > 0 ? 0.64 : 0.72;
  } else {
    confidenceScore = 0.25;
  }

  return {
    expectedDelayMinutes,
    estimatedRecoveryTimeMin,
    passengersRecoveredCount,
    passengersRemainingCount,
    servicesRecoveredCount,
    crewImpactSummary,
    estimatedCost,
    assetRequirements,
    connectionSuccessRate,
    confidenceScore: Number(confidenceScore.toFixed(2)),
    simulationDetails: {
      formulaVersion: 'v1.0-deterministic',
      recoveryRatePct: pax > 0 ? Number(((passengersRecoveredCount / pax) * 100).toFixed(1)) : 100,
      costBreakdown: {
        baseStrategyCost: baseCost,
        passengerCareCost,
        delayPenaltyCost,
        crewSwapCost,
      },
    },
  };
}
