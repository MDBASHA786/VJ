// Design system constants – single source of truth for colours, labels and routes

export const NAV_ITEMS = [
  {
    id: 'command-center',
    label: 'Command Center',
    path: '/command-center',
    icon: 'LayoutDashboard',
    section: 'Operations',
  },
  {
    id: 'disruptions',
    label: 'Disruption Management',
    path: '/disruptions',
    icon: 'AlertTriangle',
    section: 'Operations',
  },
  {
    id: 'network-impact',
    label: 'Network Impact Analysis',
    path: '/network-impact',
    icon: 'Network',
    section: 'Analysis',
  },
  {
    id: 'recovery-planning',
    label: 'Recovery Planning',
    path: '/recovery-planning',
    icon: 'GitBranch',
    section: 'Analysis',
  },
  {
    id: 'approval-workspace',
    label: 'Approval Workspace',
    path: '/approval-workspace',
    icon: 'ClipboardCheck',
    section: 'Control',
  },
  {
    id: 'passengers',
    label: 'Passenger Management',
    path: '/passengers',
    icon: 'Users',
    section: 'Control',
  },
  {
    id: 'asset-intelligence',
    label: 'Asset Intelligence',
    path: '/asset-intelligence',
    icon: 'Cpu',
    section: 'Infrastructure',
  },
  {
    id: 'agent-activity',
    label: 'AI Agent Activity',
    path: '/agent-activity',
    icon: 'Bot',
    section: 'AI & System',
  },
  {
    id: 'system-settings',
    label: 'System Settings',
    path: '/system-settings',
    icon: 'Settings',
    section: 'AI & System',
  },
] as const;

export type NavItemId = (typeof NAV_ITEMS)[number]['id'];

export const SEVERITY_LABELS: Record<string, string> = {
  CRITICAL: 'Critical',
  HIGH:     'High',
  MEDIUM:   'Medium',
  LOW:      'Low',
};

export const STATUS_VARIANT: Record<string, string> = {
  // Disruption lifecycle
  DETECTED:         'warning',
  TRIAGING:         'warning',
  PLANNING:         'info',
  PENDING_APPROVAL: 'primary',
  EXECUTING:        'info',
  RESOLVED:         'success',
  ESCALATED:        'critical',
  // Asset health
  OPERATIONAL:      'success',
  DEGRADED:         'warning',
  FAULTED:          'critical',
  MAINTENANCE:      'neutral',
  // Recovery option validation
  VALID:   'success',
  WARNING: 'warning',
  BLOCKED: 'critical',
  // Controller decision
  APPROVED: 'success',
  MODIFIED: 'warning',
  REJECTED: 'critical',
  REPLAN_REQUESTED: 'info',
  // Booking
  CONFIRMED: 'success',
  AT_RISK:   'warning',
  DISRUPTED: 'critical',
  REBOOKED:  'info',
  CANCELLED: 'neutral',
  // General
  SIMULATED: 'sim',
  AI_ADVISORY: 'ai',
};

export const SEVERITY_VARIANT: Record<string, string> = {
  CRITICAL: 'critical',
  HIGH:     'warning',
  MEDIUM:   'info',
  LOW:      'neutral',
};
