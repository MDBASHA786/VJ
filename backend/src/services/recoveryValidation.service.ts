export type ValidationStatus = 'VALID' | 'WARNING' | 'BLOCKED';

export type StrategyType = 'ASSET_SWAP' | 'REROUTE' | 'HOLD_FOR_CONNECTIONS' | 'REBOOK_AND_BRIDGE';

export interface ValidationCheckItem {
  rule: string;
  passed: boolean;
  severity: 'INFO' | 'WARNING' | 'BLOCKING';
  message: string;
}

export interface RecoveryValidationResult {
  validationStatus: ValidationStatus;
  constraints: string[];
  checks: ValidationCheckItem[];
  isExecutable: boolean;
}

export interface ValidationContext {
  strategyType: StrategyType;
  disruptionCategory: string;
  scenarioType: string | null;
  expectedDurationMin: number;
  affectedFlightsCount: number;
  affectedTrainsCount: number;
  affectedPassengersCount: number;
  connectingJourneysCount: number;
  specialNeedsPassengersCount: number;
  crewAtRiskCount: number;
  standbyCrewAvailableCount: number;
  operationalSpareAircraftCount: number;
  operationalSpareTrainsetCount: number;
  faultedRunwayOrTrackCount: number;
  alternativeScheduledServicesCount: number;
  estimatedAlternativeSeatCapacity: number;
}

/**
 * Deterministic business-rule validation engine for recovery options.
 * AI must never override these validation results.
 */
export function validateRecoveryOption(ctx: ValidationContext): RecoveryValidationResult {
  const checks: ValidationCheckItem[] = [];

  // 1. Infrastructure restrictions check
  const infraBlocked =
    ctx.faultedRunwayOrTrackCount > 0 &&
    (ctx.strategyType === 'ASSET_SWAP' || ctx.strategyType === 'HOLD_FOR_CONNECTIONS') &&
    (ctx.scenarioType === 'RUNWAY_CLOSURE' || ctx.scenarioType === 'TRACK_POWER_FAILURE');

  checks.push({
    rule: 'INFRASTRUCTURE_RESTRICTIONS',
    passed: !infraBlocked,
    severity: infraBlocked ? 'BLOCKING' : 'INFO',
    message: infraBlocked
      ? `Primary runway/track infrastructure is FAULTED (${ctx.scenarioType}); in-place ${ctx.strategyType} cannot operate until infrastructure clears.`
      : 'Infrastructure constraints permit this strategy.',
  });

  // 2. Asset availability check
  const needsSpareAircraft = ctx.affectedFlightsCount > 0 && ctx.strategyType === 'ASSET_SWAP';
  const needsSpareTrainset = ctx.affectedTrainsCount > 0 && ctx.strategyType === 'ASSET_SWAP';
  const missingSpareAsset =
    ctx.strategyType === 'ASSET_SWAP' &&
    ((needsSpareAircraft && ctx.operationalSpareAircraftCount === 0) ||
      (needsSpareTrainset && ctx.operationalSpareTrainsetCount === 0));

  checks.push({
    rule: 'ASSET_AVAILABILITY',
    passed: !missingSpareAsset,
    severity: missingSpareAsset ? 'BLOCKING' : 'INFO',
    message: missingSpareAsset
      ? 'No OPERATIONAL spare aircraft/trainset available at hub for ASSET_SWAP.'
      : `Spare operational assets verified (aircraft: ${ctx.operationalSpareAircraftCount}, trainsets: ${ctx.operationalSpareTrainsetCount}).`,
  });

  // 3. Service availability & 4. Flight/train capacity check
  const needsAltServices = ctx.strategyType === 'REROUTE' || ctx.strategyType === 'REBOOK_AND_BRIDGE';
  const noAltServices = needsAltServices && ctx.alternativeScheduledServicesCount === 0;
  const capacityShortfall =
    needsAltServices &&
    ctx.affectedPassengersCount > 0 &&
    ctx.estimatedAlternativeSeatCapacity < ctx.affectedPassengersCount;

  checks.push({
    rule: 'SERVICE_AVAILABILITY',
    passed: !noAltServices,
    severity: noAltServices ? (ctx.strategyType === 'REROUTE' ? 'BLOCKING' : 'WARNING') : 'INFO',
    message: noAltServices
      ? 'No alternative operational flights/trains found in corridor.'
      : `${ctx.alternativeScheduledServicesCount} alternative operational service(s) available.`,
  });

  checks.push({
    rule: 'CAPACITY_CHECK',
    passed: !capacityShortfall,
    severity: capacityShortfall ? 'WARNING' : 'INFO',
    message: capacityShortfall
      ? `Alternative service capacity (${ctx.estimatedAlternativeSeatCapacity} seats) is below total affected passengers (${ctx.affectedPassengersCount}); partial recovery/ground bridge required.`
      : `Sufficient capacity (${ctx.estimatedAlternativeSeatCapacity} seats) for ${ctx.affectedPassengersCount} affected passengers.`,
  });

  // 5. Crew duty-hour limits & 6. Crew availability
  const crewUnresolved = ctx.crewAtRiskCount > ctx.standbyCrewAvailableCount;
  checks.push({
    rule: 'CREW_DUTY_AND_AVAILABILITY',
    passed: !crewUnresolved,
    severity: crewUnresolved ? 'WARNING' : 'INFO',
    message: crewUnresolved
      ? `${ctx.crewAtRiskCount} crew member(s) face duty-hour limit risk with only ${ctx.standbyCrewAvailableCount} standby replacement(s) at hub.`
      : ctx.crewAtRiskCount > 0
      ? `${ctx.crewAtRiskCount} crew duty-limit risk(s) covered by ${ctx.standbyCrewAvailableCount} standby crew.`
      : 'All assigned crew remain within statutory duty-hour limits.',
  });

  // 7. Connecting journey feasibility & 8. Passenger booking constraints (special needs / PRM)
  const longHoldRisk = ctx.strategyType === 'HOLD_FOR_CONNECTIONS' && ctx.expectedDurationMin > 120;
  checks.push({
    rule: 'CONNECTING_JOURNEY_FEASIBILITY',
    passed: !longHoldRisk,
    severity: longHoldRisk ? 'WARNING' : 'INFO',
    message: longHoldRisk
      ? `Expected disruption duration (${ctx.expectedDurationMin} min) exceeds standard 120 min hold window; ${ctx.connectingJourneysCount} connection(s) at risk.`
      : `${ctx.connectingJourneysCount} connecting journey(s) evaluated within recovery window.`,
  });

  const prmNotice = ctx.specialNeedsPassengersCount > 0 && ctx.strategyType === 'REBOOK_AND_BRIDGE';
  checks.push({
    rule: 'PASSENGER_BOOKING_CONSTRAINTS',
    passed: !prmNotice,
    severity: prmNotice ? 'WARNING' : 'INFO',
    message: prmNotice
      ? `${ctx.specialNeedsPassengersCount} passenger(s) with special assistance/PRM needs require accessible transfer coordination.`
      : 'Passenger booking and special-assistance constraints satisfied.',
  });

  // 9. Operational timing constraints
  const excessiveDuration = ctx.expectedDurationMin > 240 && ctx.strategyType === 'HOLD_FOR_CONNECTIONS';
  checks.push({
    rule: 'OPERATIONAL_TIMING',
    passed: !excessiveDuration,
    severity: excessiveDuration ? 'BLOCKING' : 'INFO',
    message: excessiveDuration
      ? `Disruption duration (${ctx.expectedDurationMin} min) exceeds maximum 240 min operational hold threshold.`
      : `Operational timing window (${ctx.expectedDurationMin} min) is within limits.`,
  });

  const hasBlocking = checks.some((c) => !c.passed && c.severity === 'BLOCKING');
  const hasWarning = checks.some((c) => !c.passed && c.severity === 'WARNING');

  const validationStatus: ValidationStatus = hasBlocking ? 'BLOCKED' : hasWarning ? 'WARNING' : 'VALID';
  const constraints = checks.filter((c) => !c.passed).map((c) => c.message);

  return {
    validationStatus,
    constraints,
    checks,
    isExecutable: validationStatus !== 'BLOCKED',
  };
}
