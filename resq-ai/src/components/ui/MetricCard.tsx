import type { LucideIcon } from 'lucide-react';
import '../../styles/components.css';

interface MetricCardProps {
  label:    string;
  value:    string | number;
  delta?:   string;
  icon?:    LucideIcon;
  iconBg?:  string;
  iconColor?:string;
  accent?:  string; // CSS color for top-left accent bar
}

export default function MetricCard({
  label, value, delta, icon: Icon, iconBg, iconColor, accent,
}: MetricCardProps) {
  return (
    <div
      className="metric-card"
      style={accent ? { borderTop: `3px solid ${accent}` } : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <p className="metric-card-label">{label}</p>
          <p className="metric-card-value tabular-nums">{value}</p>
          {delta && <p className="metric-card-delta">{delta}</p>}
        </div>
        {Icon && (
          <div
            className="metric-card-icon"
            style={{ background: iconBg ?? 'var(--color-surface-alt)', color: iconColor ?? 'var(--color-text-secondary)' }}
          >
            <Icon size={20} strokeWidth={2} />
          </div>
        )}
      </div>
    </div>
  );
}
