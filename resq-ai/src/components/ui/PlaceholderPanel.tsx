import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import '../../styles/components.css';

interface PlaceholderPanelProps {
  icon?:    LucideIcon;
  label?:   string;
  desc?:    string;
  children?: ReactNode;
}

/** Dashed-border placeholder block used to mark sections awaiting future feature implementation. */
export default function PlaceholderPanel({ icon: Icon, label, desc, children }: PlaceholderPanelProps) {
  return (
    <div className="placeholder-panel">
      {Icon && (
        <div className="empty-state-icon" style={{ marginBottom: 0 }}>
          <Icon size={24} strokeWidth={1.5} />
        </div>
      )}
      {label && <p className="placeholder-panel-label">{label}</p>}
      {desc  && <p className="placeholder-panel-desc">{desc}</p>}
      {children}
    </div>
  );
}
