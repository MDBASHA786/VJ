export type ScenarioType =
  | 'SEVERE_WEATHER'
  | 'RUNWAY_CLOSURE'
  | 'RAILWAY_SIGNAL_FAILURE'
  | 'TRACK_POWER_FAILURE'
  | 'AIRCRAFT_BREAKDOWN'
  | 'TRAIN_BREAKDOWN'
  | 'INFRASTRUCTURE_FAILURE';

export type SeverityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ClassificationResult {
  severity: SeverityLevel;
  priority: number;
  category: 'WEATHER' | 'INFRASTRUCTURE' | 'CREW' | 'ATC' | 'SECURITY';
  classificationReason: string;
}

/**
 * Deterministic rule-based disruption classification.
 * Never uses AI or random values to decide safety-critical severity.
 */
export function classifyDisruption(params: {
  scenarioType: ScenarioType;
  expectedDurationMin: number;
  assetType?: string | null;
}): ClassificationResult {
  const { scenarioType, expectedDurationMin, assetType } = params;

  switch (scenarioType) {
    case 'SEVERE_WEATHER': {
      const severity: SeverityLevel = expectedDurationMin >= 120 ? 'CRITICAL' : expectedDurationMin >= 60 ? 'HIGH' : 'MEDIUM';
      return {
        severity,
        priority: severity === 'CRITICAL' ? 1 : severity === 'HIGH' ? 2 : 3,
        category: 'WEATHER',
        classificationReason: `Weather hub restriction (${expectedDurationMin} min duration)`,
      };
    }
    case 'RUNWAY_CLOSURE': {
      const severity: SeverityLevel = expectedDurationMin >= 90 ? 'CRITICAL' : 'HIGH';
      return {
        severity,
        priority: severity === 'CRITICAL' ? 1 : 2,
        category: 'INFRASTRUCTURE',
        classificationReason: `Runway closure (${expectedDurationMin} min) restricts all departures and arrivals`,
      };
    }
    case 'RAILWAY_SIGNAL_FAILURE': {
      const severity: SeverityLevel = expectedDurationMin >= 150 ? 'CRITICAL' : 'HIGH';
      return {
        severity,
        priority: severity === 'CRITICAL' ? 1 : 2,
        category: 'INFRASTRUCTURE',
        classificationReason: `Railway block signal failure (${expectedDurationMin} min) requires corridor speed/block holds`,
      };
    }
    case 'TRACK_POWER_FAILURE': {
      const severity: SeverityLevel = expectedDurationMin >= 90 ? 'CRITICAL' : 'HIGH';
      return {
        severity,
        priority: severity === 'CRITICAL' ? 1 : 2,
        category: 'INFRASTRUCTURE',
        classificationReason: `Traction power/track outage (${expectedDurationMin} min) blocks electric rail corridor`,
      };
    }
    case 'AIRCRAFT_BREAKDOWN': {
      const severity: SeverityLevel = expectedDurationMin >= 180 ? 'CRITICAL' : 'HIGH';
      return {
        severity,
        priority: severity === 'CRITICAL' ? 1 : 2,
        category: 'INFRASTRUCTURE',
        classificationReason: `Aircraft mechanical breakdown (${assetType ?? 'AIRCRAFT'}) requires inspection/swap`,
      };
    }
    case 'TRAIN_BREAKDOWN': {
      const severity: SeverityLevel = expectedDurationMin >= 180 ? 'CRITICAL' : 'HIGH';
      return {
        severity,
        priority: severity === 'CRITICAL' ? 1 : 2,
        category: 'INFRASTRUCTURE',
        classificationReason: `Trainset mechanical breakdown (${assetType ?? 'TRAINSET'}) requires rake swap or tow`,
      };
    }
    case 'INFRASTRUCTURE_FAILURE': {
      const severity: SeverityLevel = expectedDurationMin >= 150 ? 'CRITICAL' : 'HIGH';
      return {
        severity,
        priority: severity === 'CRITICAL' ? 1 : 2,
        category: 'INFRASTRUCTURE',
        classificationReason: `Terminal/station infrastructure fault (${expectedDurationMin} min) impacts gate/platform throughput`,
      };
    }
  }
}

/**
 * Determines whether a simulation justifies changing an asset's operational status
 * and whether a suggested maintenance WorkOrder should be drafted.
 */
export function evaluateAssetConditionRule(params: {
  scenarioType: ScenarioType;
  currentStatus: string;
  currentHealth: number;
  isRootAsset: boolean;
}): {
  shouldUpdateStatus: boolean;
  nextStatus: 'OPERATIONAL' | 'DEGRADED' | 'FAULTED' | 'MAINTENANCE';
  nextHealth: number;
  reason: string;
  requiresMaintenance: boolean;
  workOrderPriority: 'MEDIUM' | 'HIGH' | 'URGENT';
} {
  const { scenarioType, currentStatus, currentHealth, isRootAsset } = params;

  if (!isRootAsset) {
    // Secondary assets in the same hub are NOT blindly marked FAULTED
    if (scenarioType === 'SEVERE_WEATHER' && currentStatus === 'OPERATIONAL') {
      return {
        shouldUpdateStatus: true,
        nextStatus: 'DEGRADED',
        nextHealth: Math.min(currentHealth, 75),
        reason: 'Weather visibility/crosswind restriction degrades operational capacity',
        requiresMaintenance: false,
        workOrderPriority: 'MEDIUM',
      };
    }
    return {
      shouldUpdateStatus: false,
      nextStatus: currentStatus as 'OPERATIONAL' | 'DEGRADED' | 'FAULTED' | 'MAINTENANCE',
      nextHealth: currentHealth,
      reason: 'Indirectly affected; hardware remains operational',
      requiresMaintenance: false,
      workOrderPriority: 'MEDIUM',
    };
  }

  // Root asset evaluation
  switch (scenarioType) {
    case 'AIRCRAFT_BREAKDOWN':
    case 'TRAIN_BREAKDOWN':
    case 'RAILWAY_SIGNAL_FAILURE':
    case 'TRACK_POWER_FAILURE':
      return {
        shouldUpdateStatus: true,
        nextStatus: 'FAULTED',
        nextHealth: Math.min(currentHealth, 35),
        reason: `${scenarioType.replace(/_/g, ' ')} reported on primary asset`,
        requiresMaintenance: true,
        workOrderPriority: 'URGENT',
      };
    case 'RUNWAY_CLOSURE':
    case 'INFRASTRUCTURE_FAILURE':
      return {
        shouldUpdateStatus: true,
        nextStatus: 'DEGRADED',
        nextHealth: Math.min(currentHealth, 55),
        reason: `${scenarioType.replace(/_/g, ' ')} restricts normal asset throughput`,
        requiresMaintenance: true,
        workOrderPriority: 'HIGH',
      };
    case 'SEVERE_WEATHER':
      return {
        shouldUpdateStatus: true,
        nextStatus: 'DEGRADED',
        nextHealth: Math.min(currentHealth, 65),
        reason: 'Severe weather conditions degrade runway/corridor operating minima',
        requiresMaintenance: false,
        workOrderPriority: 'MEDIUM',
      };
  }
}

/**
 * Deterministic crew duty-hour violation check.
 */
export function evaluateCrewDutyImpact(params: {
  dutyHoursUsed: number;
  maxDutyHours: number;
  estimatedDelayMin: number;
}): {
  projectedDutyHours: number;
  dutyViolationRisk: boolean;
  requiresReplacement: boolean;
} {
  const projectedDutyHours = Number((params.dutyHoursUsed + params.estimatedDelayMin / 60).toFixed(2));
  const dutyViolationRisk = projectedDutyHours >= params.maxDutyHours;
  const requiresReplacement = projectedDutyHours >= params.maxDutyHours - 0.5;
  return { projectedDutyHours, dutyViolationRisk, requiresReplacement };
}

/**
 * Location-to-rail-station mapping so hub disruptions accurately match feeder rail lines.
 */
export function getRelatedLocations(location: string): string[] {
  const loc = location.toUpperCase();
  if (loc === 'BOM' || loc === 'CSMT' || loc === 'MUMBAI' || loc.includes('MUMBAI-PUNE') || loc.includes('PUNE')) {
    return ['BOM', 'CSMT', 'MMCT', 'PUNE', 'MUMBAI-PUNE'];
  }
  if (loc === 'DEL' || loc === 'NDLS' || loc === 'DELHI') {
    return ['DEL', 'NDLS', 'DELHI NCR'];
  }
  if (loc === 'BLR' || loc === 'SBC' || loc === 'BENGALURU') {
    return ['BLR', 'SBC', 'BLR-MYS'];
  }
  if (loc === 'LHR' || loc === 'PAD') {
    return ['LHR', 'PAD', 'LHR-PAD'];
  }
  if (loc === 'MAA' || loc === 'MAS') {
    return ['MAA', 'MAS'];
  }
  return [loc];
}
