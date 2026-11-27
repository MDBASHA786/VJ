import { useCallback, useEffect, useState } from 'react';
import { Cpu, Wrench } from 'lucide-react';
import { PageHeader, SimBanner, FilterBar, StatusBadge, DataTable, Card, Button, MetricCard, PlaceholderPanel, SkeletonTable } from '../../components/ui';
import { api, type AssetRecord, type WorkOrderRecord } from '../../services/api';

type AssetRow = AssetRecord & Record<string, unknown>;

const HEALTH_COLOR = (h: number) => h >= 80 ? 'var(--color-success)' : h >= 50 ? 'var(--color-warning)' : 'var(--color-critical)';

export default function AssetIntelligencePage() {
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [assetRes, woRes] = await Promise.all([
        api.getAssets({ search, type, status }),
        api.getWorkOrders(),
      ]);
      setAssets(assetRes.data as AssetRow[]);
      setTotal(assetRes.total);
      setWorkOrders(woRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load asset intelligence');
    } finally {
      setLoading(false);
    }
  }, [search, type, status]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const operationalCount = assets.filter((a) => a.status === 'OPERATIONAL').length;
  const degradedOrFaultedCount = assets.filter((a) => a.status === 'DEGRADED' || a.status === 'FAULTED').length;
  const openWoCount = workOrders.filter((w) => w.status === 'OPEN' || w.status === 'IN_PROGRESS').length;

  return (
    <>
      <SimBanner />
      <PageHeader
        title="Asset Intelligence"
        subtitle="Fleet, rolling stock, runway, gate and infrastructure health monitor with live telemetry and work order management."
        actions={
          <Button variant="primary" size="sm" icon={<Wrench size={14} />} disabled>
            New Work Order — Phase 4
          </Button>
        }
      />

      <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 16 }}>
        <MetricCard label="Total Assets" value={total} delta="Under monitoring" accent="#1d4ed8" />
        <MetricCard label="Operational" value={operationalCount} delta="Filtered view" accent="#16a34a" />
        <MetricCard label="Degraded / Faulted" value={degradedOrFaultedCount} delta="Requires attention" accent="#dc2626" />
        <MetricCard label="Open Work Orders" value={openWoCount} delta={`${workOrders.length} total`} accent="#d97706" />
      </div>

      <FilterBar
        searchPlaceholder="Search assets by code, type or location…"
        searchValue={search}
        onSearchChange={setSearch}
      >
        <select className="select-input" aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All Types</option>
          <option>AIRCRAFT</option><option>TRAINSET</option><option>RUNWAY</option>
          <option>GATE</option><option>SIGNAL</option><option>TRACK</option><option>POWER</option>
        </select>
        <select className="select-input" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>OPERATIONAL</option><option>DEGRADED</option><option>FAULTED</option><option>MAINTENANCE</option>
        </select>
      </FilterBar>

      {error && (
        <div style={{ padding: '12px 16px', background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', color: 'var(--color-critical-text)', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadAssets()}>Retry</Button>
        </div>
      )}

      {loading ? (
        <SkeletonTable rows={6} />
      ) : (
        <DataTable<AssetRow>
          keyField="id"
          data={assets}
          emptyIcon={Cpu}
          emptyTitle="No assets found"
          emptyDesc="No assets match your current filter selection."
          columns={[
            { key: 'code', header: 'Asset Code',
              render: (r) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>{r.code}</span> },
            { key: 'type', header: 'Type',
              render: (r) => <div><StatusBadge variant="neutral" dot={false}>{r.type}</StatusBadge><p style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', marginTop: 2 }}>{r.subtype}</p></div> },
            { key: 'location', header: 'Location', render: (r) => r.location },
            { key: 'healthScore', header: 'Health', render: (r) => (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, height: 6, background: 'var(--color-surface-alt)', borderRadius: 99, overflow: 'hidden', minWidth: 60 }}>
                  <div style={{ height: '100%', width: `${r.healthScore}%`, background: HEALTH_COLOR(r.healthScore), borderRadius: 99 }} />
                </div>
                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: HEALTH_COLOR(r.healthScore), fontVariantNumeric: 'tabular-nums', minWidth: 32 }}>{r.healthScore}%</span>
              </div>
            )},
            { key: 'status', header: 'Status',
              render: (r) => <StatusBadge status={r.status}>{r.status}</StatusBadge> },
            { key: 'relations', header: 'Disruptions / WOs',
              render: (r) => (
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                  {r._count?.disruptions ?? 0} disr · {r._count?.workOrders ?? 0} WO
                </span>
              ) },
            { key: 'lastTelemetryAt', header: 'Last Telemetry',
              render: (r) => <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>{new Date(r.lastTelemetryAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span> },
            { key: 'actions', header: '', width: '100px',
              render: () => <Button variant="ghost" size="sm" disabled>Details →</Button> },
          ]}
        />
      )}

      <hr className="section-divider" />
      <Card title="Work Orders">
        {workOrders.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {workOrders.map((wo) => (
              <div key={wo.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>{wo.code}</span>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 'var(--text-sm)', fontWeight: 500 }}>{wo.title}</p>
                  <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{wo.asset.code} · {wo.assignedTeam}</p>
                </div>
                <StatusBadge variant={wo.priority === 'URGENT' ? 'critical' : 'warning'} dot={false}>{wo.priority}</StatusBadge>
                <StatusBadge variant="info" dot={false}>{wo.status}</StatusBadge>
              </div>
            ))}
          </div>
        ) : (
          <PlaceholderPanel
            icon={Wrench}
            label="Work Order Management"
            desc="Create, assign and track maintenance work orders linked to faulted assets."
          />
        )}
      </Card>
    </>
  );
}
