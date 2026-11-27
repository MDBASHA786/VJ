import '../../styles/components.css';

interface SkeletonProps {
  height?: string | number;
  width?:  string | number;
  style?:  React.CSSProperties;
}

export function SkeletonLine({ height = 16, width = '100%', style }: SkeletonProps) {
  return (
    <div
      className="skeleton"
      style={{ height, width, ...style }}
      aria-hidden="true"
    />
  );
}

export function SkeletonCard() {
  return (
    <div className="card">
      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SkeletonLine height={14} width="40%" />
        <SkeletonLine height={32} width="60%" />
        <SkeletonLine height={12} width="80%" />
      </div>
    </div>
  );
}

export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="data-table-wrap">
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
        <SkeletonLine height={12} width="30%" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ padding: '12px 16px', borderBottom: '1px solid var(--color-border)', display: 'flex', gap: 24 }}>
          <SkeletonLine height={12} width="15%" />
          <SkeletonLine height={12} width="25%" />
          <SkeletonLine height={12} width="20%" />
          <SkeletonLine height={12} width="18%" />
        </div>
      ))}
    </div>
  );
}
