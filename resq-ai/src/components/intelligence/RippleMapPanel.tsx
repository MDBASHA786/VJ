import { useEffect, useMemo, useState } from 'react';
import { Card, StatusBadge } from '../ui';
import { api, type RippleGraphData, type RippleNode } from '../../services/api';

const LAYER_ORDER: RippleNode['type'][] = [
  'DISRUPTION',
  'INFRASTRUCTURE',
  'FLIGHT',
  'TRAIN',
  'CREW',
  'PASSENGER',
  'RECOVERY',
];

const NODE_COLOR: Record<RippleNode['status'], { border: string; bg: string; text: string }> = {
  DISRUPTED: { border: '#dc2626', bg: '#fef2f2', text: '#991b1b' },
  IMPACTED: { border: '#ea580c', bg: '#fff7ed', text: '#9a3412' },
  UNRESOLVED: { border: '#dc2626', bg: '#fef2f2', text: '#991b1b' },
  RECOVERED: { border: '#16a34a', bg: '#f0fdf4', text: '#166534' },
  INFO: { border: '#2563eb', bg: '#eff6ff', text: '#1e40af' },
};

export default function RippleMapPanel({ disruptionId }: { disruptionId: string }) {
  const [graph, setGraph] = useState<RippleGraphData | null>(null);
  const [selectedNode, setSelectedNode] = useState<RippleNode | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!disruptionId) return;
    setLoading(true);
    setSelectedNode(null);
    api.getRippleGraph(disruptionId)
      .then((res) => setGraph(res.data))
      .catch(() => setGraph(null))
      .finally(() => setLoading(false));
  }, [disruptionId]);

  const positions = useMemo(() => {
    if (!graph) return new Map<string, { x: number; y: number }>();
    const map = new Map<string, { x: number; y: number }>();
    const byLayer = new Map<string, RippleNode[]>();
    for (const n of graph.nodes) {
      const group = n.type === 'TRAIN' ? 'FLIGHT' : n.type;
      const arr = byLayer.get(group) ?? [];
      arr.push(n);
      byLayer.set(group, arr);
    }
    const colKeys = ['DISRUPTION', 'INFRASTRUCTURE', 'FLIGHT', 'CREW', 'PASSENGER', 'RECOVERY'].filter((k) =>
      byLayer.has(k)
    );
    colKeys.forEach((col, colIdx) => {
      const list = byLayer.get(col) ?? [];
      const x = 85 + colIdx * 155;
      list.forEach((node, rowIdx) => {
        const y = 52 + rowIdx * 78;
        map.set(node.id, { x, y });
      });
    });
    return map;
  }, [graph]);

  const maxRows = useMemo(() => {
    if (!graph) return 3;
    const counts = new Map<string, number>();
    for (const n of graph.nodes) {
      const g = n.type === 'TRAIN' ? 'FLIGHT' : n.type;
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return Math.max(3, ...Array.from(counts.values()));
  }, [graph]);

  if (loading) {
    return <Card title="Live Disruption Ripple Map"><p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>Building network propagation graph…</p></Card>;
  }
  if (!graph) return null;

  const svgHeight = Math.max(260, maxRows * 82 + 40);
  const svgWidth = 980;

  return (
    <Card
      title={`Live Disruption Ripple Map — ${graph.disruptionCode}`}
      style={{ marginTop: 16 }}
      headerAction={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusBadge variant="info" dot={false}>
            {graph.summary.totalNodes} Nodes · {graph.summary.totalEdges} Links
          </StatusBadge>
          <StatusBadge variant={graph.planStatus === 'EXECUTED' ? 'success' : 'critical'} dot={false}>
            {graph.planStatus === 'EXECUTED' ? 'Recovery Executed (Green = Recovered)' : 'Active Propagation (Red = Impacted)'}
          </StatusBadge>
        </div>
      }
    >
      <style>{`
        @keyframes rippleDash {
          to { stroke-dashoffset: -24; }
        }
        .ripple-edge-active {
          stroke-dasharray: 6 6;
          animation: rippleDash 1.1s linear infinite;
        }
      `}</style>
      <div style={{ overflowX: 'auto', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', background: 'var(--color-surface-alt)', padding: 8 }}>
        <svg width={svgWidth} height={svgHeight} style={{ display: 'block' }}>
          {/* Edges */}
          {graph.edges.map((e) => {
            const p1 = positions.get(e.source);
            const p2 = positions.get(e.target);
            if (!p1 || !p2) return null;
            const stroke = e.status === 'RECOVERED' ? '#16a34a' : '#dc2626';
            return (
              <g key={e.id}>
                <line
                  x1={p1.x + 60}
                  y1={p1.y}
                  x2={p2.x - 60}
                  y2={p2.y}
                  stroke={stroke}
                  strokeWidth={2}
                  className={e.animated ? 'ripple-edge-active' : undefined}
                />
              </g>
            );
          })}

          {/* Nodes */}
          {graph.nodes
            .slice()
            .sort((a, b) => LAYER_ORDER.indexOf(a.type) - LAYER_ORDER.indexOf(b.type))
            .map((n) => {
              const pos = positions.get(n.id);
              if (!pos) return null;
              const style = NODE_COLOR[n.status];
              const isSelected = selectedNode?.id === n.id;
              return (
                <g
                  key={n.id}
                  transform={`translate(${pos.x - 62}, ${pos.y - 24})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedNode(n)}
                >
                  <rect
                    width={124}
                    height={48}
                    rx={8}
                    fill={style.bg}
                    stroke={isSelected ? '#1d4ed8' : style.border}
                    strokeWidth={isSelected ? 2.5 : 1.5}
                  />
                  <text x={8} y={17} fontSize={9.5} fontWeight={700} fill={style.text}>
                    {n.type}
                  </text>
                  <text x={8} y={30} fontSize={10.5} fontWeight={600} fill="#0f172a">
                    {n.label.slice(0, 18)}
                  </text>
                  <text x={8} y={42} fontSize={8.5} fill="#475569">
                    {n.sublabel.slice(0, 22)}
                  </text>
                </g>
              );
            })}
        </svg>
      </div>

      {selectedNode ? (
        <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>
              {selectedNode.type}: {selectedNode.label}
            </span>
            <StatusBadge variant={selectedNode.status === 'RECOVERED' ? 'success' : 'critical'} dot={false}>
              {selectedNode.status}
            </StatusBadge>
          </div>
          <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{selectedNode.sublabel}</p>
          <pre style={{ marginTop: 6, fontSize: '0.68rem', color: 'var(--color-text-muted)', whiteSpace: 'pre-wrap' }}>
            {JSON.stringify(selectedNode.details, null, 2)}
          </pre>
        </div>
      ) : (
        <p style={{ marginTop: 8, fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Click any node in the propagation graph to inspect its database-backed status and relationships.
        </p>
      )}
    </Card>
  );
}
