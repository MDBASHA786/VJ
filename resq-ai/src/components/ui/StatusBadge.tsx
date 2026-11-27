import type { ReactNode } from 'react';
import { STATUS_VARIANT } from '../../constants/navigation';
import '../../styles/components.css';

interface BadgeProps {
  status?: string;
  variant?: string;
  dot?: boolean;
  children: ReactNode;
}

/**
 * StatusBadge – maps a status string to a colour variant automatically,
 * or accept an explicit variant prop.
 */
export default function StatusBadge({ status, variant, dot = true, children }: BadgeProps) {
  const resolved = variant ?? (status ? STATUS_VARIANT[status] ?? 'neutral' : 'neutral');
  return (
    <span className={`badge badge-${resolved}`}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
