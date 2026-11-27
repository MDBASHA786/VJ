import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, AlertTriangle, Network, GitBranch,
  ClipboardCheck, Users, Cpu, Bot, Settings, Zap,
  type LucideIcon,
} from 'lucide-react';
import { NAV_ITEMS } from '../../constants/navigation';
import '../../styles/components.css';

const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  AlertTriangle,
  Network,
  GitBranch,
  ClipboardCheck,
  Users,
  Cpu,
  Bot,
  Settings,
};

// Demo badge counts – will be replaced by real data in later phases
const DEMO_BADGES: Record<string, number> = {
  'disruptions':         3,
  'approval-workspace':  2,
};

/** Groups nav items by their section label, preserving insertion order. */
function groupBySection(items: typeof NAV_ITEMS) {
  const map: Record<string, typeof NAV_ITEMS[number][]> = {};
  for (const item of items) {
    if (!map[item.section]) map[item.section] = [];
    map[item.section].push(item);
  }
  return map;
}

export default function Sidebar() {
  const location = useLocation();
  const grouped = groupBySection(NAV_ITEMS);

  return (
    <aside className="sidebar">
      {/* Logo / Brand */}
      <div className="sidebar-logo">
        <div className="sidebar-logo-icon">
          <Zap size={18} color="#fff" strokeWidth={2.5} />
        </div>
        <div className="sidebar-logo-text">
          <h1>RESQ AI</h1>
          <span>Disruption Orchestrator</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="sidebar-nav" aria-label="Main navigation">
        {Object.entries(grouped).map(([section, items]) => (
          <div key={section}>
            <p className="sidebar-section-label">{section}</p>
            {items.map((item) => {
              const IconComponent = ICON_MAP[item.icon];
              const isActive = location.pathname === item.path || location.pathname.startsWith(item.path + '/');
              const badge = DEMO_BADGES[item.id];

              return (
                <NavLink
                  key={item.id}
                  to={item.path}
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {IconComponent && (
                    <IconComponent size={16} className="nav-item-icon" strokeWidth={isActive ? 2.5 : 2} />
                  )}
                  <span style={{ flex: 1 }}>{item.label}</span>
                  {badge !== undefined && (
                    <span className="nav-item-badge" aria-label={`${badge} pending`}>{badge}</span>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer status */}
      <div className="sidebar-footer">
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
          <span className="sidebar-status-dot" />
          <span className="sidebar-status-text">All systems operational</span>
        </div>
        <span className="sidebar-status-text" style={{ fontSize: '0.65rem', display: 'block', marginTop: 2 }}>
          RESQ AI v0.1 &nbsp;·&nbsp; Simulation Mode
        </span>
      </div>
    </aside>
  );
}
