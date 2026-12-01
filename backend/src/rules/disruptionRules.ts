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
 * Location-to-rail-station mapping so hub disruptions accurately match feeder rail lines
 * for multimodal recovery planning and spare/standby searches.
 */
export function getRelatedLocations(location: string): string[] {
  const loc = location.toUpperCase();
  if (loc === 'BOM' || loc === 'CSMT' || loc === 'MMCT' || loc.includes('BOM ') || loc.includes('MUMBAI') || loc.includes('MUMBAI-PUNE') || loc.includes('PUNE')) {
    return ['BOM', 'CSMT', 'MMCT', 'PUNE', 'MUMBAI-PUNE'];
  }
  if (loc === 'DEL' || loc === 'NDLS' || loc.includes('DEL ') || loc.includes('DELHI')) {
    return ['DEL', 'NDLS', 'DELHI NCR'];
  }
  if (loc === 'BLR' || loc === 'SBC' || loc.includes('BLR ') || loc.includes('BENGALURU')) {
    return ['BLR', 'SBC', 'BLR-MYS'];
  }
  if (loc === 'LHR' || loc === 'PAD' || loc.includes('LHR ')) {
    return ['LHR', 'PAD', 'LHR-PAD'];
  }
  if (loc === 'MAA' || loc === 'MAS' || loc.includes('MAA ') || loc.includes('CHENNAI')) {
    return ['MAA', 'MAS'];
  }
  return [loc];
}

const RAIL_ONLY_LOCATIONS = new Set(['CSMT', 'MMCT', 'PUNE', 'MUMBAI-PUNE', 'NDLS', 'DELHI NCR', 'SBC', 'BLR-MYS', 'MAS', 'PAD', 'LHR-PAD']);

function normalizeHubCode(location: string): string {
  const upper = location.trim().toUpperCase();
  const tokens = upper.split(/[\s,/()-]+/).filter(Boolean);
  const known = ['BOM', 'CSMT', 'MMCT', 'PUNE', 'DEL', 'NDLS', 'BLR', 'SBC', 'MAA', 'MAS', 'LHR', 'PAD', 'HYD', 'CCU', 'AMD', 'DXB', 'SIN', 'FRA'];
  for (const k of known) {
    if (upper === k || tokens.includes(k)) return k;
  }
  if (upper.includes('MUMBAI-PUNE')) return 'MUMBAI-PUNE';
  if (upper.includes('MUMBAI')) return 'BOM';
  if (upper.includes('DELHI')) return 'DEL';
  if (upper.includes('BENGALURU') || upper.includes('BANGALORE')) return 'BLR';
  if (upper.includes('CHENNAI')) return 'MAA';
  return upper;
}

export interface ImpactScope {
  resolvedScenarioType: ScenarioType;
  includeFlights: boolean;
  includeTrains: boolean;
  focusRootAssetOnly: boolean;
  airLocations: string[];
  railLocations: string[];
  assetLocations: string[];
}

/**
 * Determines exact modal, geographic, and asset boundaries for impact analysis
 * so each disruption scenario, location, and root asset produces distinct, realistic impacts.
 */
export function getImpactScope(params: {
  location: string;
  scenarioType?: string | null;
  category?: string | null;
  rootAssetType?: string | null;
}): ImpactScope {
  const code = normalizeHubCode(params.location);
  const rootType = params.rootAssetType?.toUpperCase() ?? null;
  const cat = params.category?.toUpperCase() ?? 'INFRASTRUCTURE';

  let resolvedScenarioType = (params.scenarioType?.toUpperCase() || '') as ScenarioType | '';
  if (!resolvedScenarioType) {
    if (cat === 'WEATHER') resolvedScenarioType = 'SEVERE_WEATHER';
    else if (rootType === 'AIRCRAFT') resolvedScenarioType = 'AIRCRAFT_BREAKDOWN';
    else if (rootType === 'TRAINSET') resolvedScenarioType = 'TRAIN_BREAKDOWN';
    else if (rootType === 'RUNWAY') resolvedScenarioType = 'RUNWAY_CLOSURE';
    else if (rootType === 'SIGNAL') resolvedScenarioType = 'RAILWAY_SIGNAL_FAILURE';
    else if (rootType === 'TRACK' || rootType === 'POWER') resolvedScenarioType = 'TRACK_POWER_FAILURE';
    else resolvedScenarioType = 'INFRASTRUCTURE_FAILURE';
  }

  // Hub-specific modal mappings (never blindly merge BOM flights with PUNE trains unless hub-wide storm)
  let airLocations: string[] = [code];
  let railDirectLocations: string[] = [code];
  let railCorridorLocations: string[] = getRelatedLocations(code);

  if (code === 'BOM') {
    airLocations = ['BOM'];
    railDirectLocations = ['CSMT', 'MMCT', 'BOM'];
    railCorridorLocations = ['BOM', 'CSMT', 'MMCT', 'PUNE', 'MUMBAI-PUNE'];
  } else if (code === 'CSMT' || code === 'MMCT') {
    airLocations = ['BOM'];
    railDirectLocations = ['CSMT', 'MMCT', 'PUNE', 'MUMBAI-PUNE'];
    railCorridorLocations = ['CSMT', 'MMCT', 'PUNE', 'MUMBAI-PUNE', 'BOM'];
  } else if (code === 'PUNE' || code === 'MUMBAI-PUNE') {
    airLocations = ['PNQ'];
    railDirectLocations = ['PUNE', 'MUMBAI-PUNE'];
    railCorridorLocations = ['PUNE', 'CSMT', 'MUMBAI-PUNE'];
  } else if (code === 'DEL') {
    airLocations = ['DEL'];
    railDirectLocations = ['NDLS', 'DELHI NCR', 'DEL'];
    railCorridorLocations = ['DEL', 'NDLS', 'DELHI NCR'];
  } else if (code === 'NDLS') {
    airLocations = ['DEL'];
    railDirectLocations = ['NDLS', 'DELHI NCR'];
    railCorridorLocations = ['NDLS', 'DELHI NCR', 'DEL'];
  } else if (code === 'BLR') {
    airLocations = ['BLR'];
    railDirectLocations = ['SBC', 'BLR-MYS', 'BLR'];
    railCorridorLocations = ['BLR', 'SBC', 'BLR-MYS'];
  } else if (code === 'SBC') {
    airLocations = ['BLR'];
    railDirectLocations = ['SBC', 'BLR-MYS'];
    railCorridorLocations = ['SBC', 'BLR-MYS'];
  } else if (code === 'MAA') {
    airLocations = ['MAA'];
    railDirectLocations = ['MAS'];
    railCorridorLocations = ['MAA', 'MAS'];
  } else if (code === 'MAS') {
    airLocations = ['MAA'];
    railDirectLocations = ['MAS'];
    railCorridorLocations = ['MAS', 'MAA'];
  } else if (code === 'LHR') {
    airLocations = ['LHR'];
    railDirectLocations = ['LHR', 'PAD', 'LHR-PAD'];
    railCorridorLocations = ['LHR', 'PAD', 'LHR-PAD'];
  } else if (code === 'PAD') {
    airLocations = ['LHR'];
    railDirectLocations = ['PAD', 'LHR-PAD'];
    railCorridorLocations = ['LHR', 'PAD', 'LHR-PAD'];
  }

  switch (resolvedScenarioType) {
    case 'AIRCRAFT_BREAKDOWN':
      return {
        resolvedScenarioType,
        includeFlights: true,
        includeTrains: false,
        focusRootAssetOnly: true,
        airLocations,
        railLocations: [],
        assetLocations: airLocations,
      };
    case 'TRAIN_BREAKDOWN':
      return {
        resolvedScenarioType,
        includeFlights: false,
        includeTrains: true,
        focusRootAssetOnly: true,
        airLocations: [],
        railLocations: railDirectLocations,
        assetLocations: railDirectLocations,
      };
    case 'RUNWAY_CLOSURE':
      return {
        resolvedScenarioType,
        includeFlights: true,
        includeTrains: false,
        focusRootAssetOnly: false,
        airLocations,
        railLocations: [],
        assetLocations: airLocations,
      };
    case 'RAILWAY_SIGNAL_FAILURE':
    case 'TRACK_POWER_FAILURE':
      return {
        resolvedScenarioType,
        includeFlights: false,
        includeTrains: true,
        focusRootAssetOnly: false,
        airLocations: [],
        railLocations: railDirectLocations,
        assetLocations: railDirectLocations,
      };
    case 'INFRASTRUCTURE_FAILURE': {
      const isRailInfra =
        rootType === 'SIGNAL' ||
        rootType === 'TRACK' ||
        rootType === 'POWER' ||
        rootType === 'TRAINSET' ||
        RAIL_ONLY_LOCATIONS.has(code);
      if (isRailInfra) {
        return {
          resolvedScenarioType,
          includeFlights: false,
          includeTrains: true,
          focusRootAssetOnly: false,
          airLocations: [],
          railLocations: railDirectLocations,
          assetLocations: railDirectLocations,
        };
      }
      return {
        resolvedScenarioType,
        includeFlights: true,
        includeTrains: false,
        focusRootAssetOnly: false,
        airLocations,
        railLocations: [],
        assetLocations: airLocations,
      };
    }
    case 'SEVERE_WEATHER':
    default:
      return {
        resolvedScenarioType: 'SEVERE_WEATHER',
        includeFlights: true,
        includeTrains: true,
        focusRootAssetOnly: false,
        airLocations,
        railLocations: railCorridorLocations,
        assetLocations: Array.from(new Set([...airLocations, ...railCorridorLocations])),
      };
  }
}
