import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, Plane, Train, Users, Clock,
  CheckCircle, TrendingUp, Activity, RefreshCw, Play, CloudRain,
} from 'lucide-react';
import {
  PageHeader, MetricCard, Card, StatusBadge, SimBanner,
  Button, SkeletonCard,
} from '../../components/ui';
import LocationAnalysisPanel from '../../components/intelligence/LocationAnalysisPanel';
import AnalyzeDisruptionPanel from '../../components/intelligence/AnalyzeDisruptionPanel';
import DataUploadCenterPanel from '../../components/intelligence/DataUploadCenterPanel';
import {
  api,
  type CommandCenterOverview,
  type MonitoringOverview,
  type WeatherObservationRecord,
  type WeatherServiceStatus,
  type PredictiveRadarData,
  type CrowdDensityData,
  type NormalModeSummary,
} from '../../services/api';

function formatRelativeTime(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const hrs = Math.floor(diffMin / 60);
  return `${hrs}h ${diffMin % 60}m ago`;
}

export default function CommandCenterPage() {
  const [overview, setOverview] = useState<CommandCenterOverview | null>(null);
  const [monOverview, setMonOverview] = useState<MonitoringOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pollIntervalMs, setPollIntervalMs] = useState<number>(30_000);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [runningCycle, setRunningCycle] = useState(false);
  const [weatherObs, setWeatherObs] = useState<WeatherObservationRecord[]>([]);
  const [weatherStatus, setWeatherStatus] = useState<WeatherServiceStatus | null>(null);
  const [refreshingWeather, setRefreshingWeather] = useState(false);
  const [radar, setRadar] = useState<PredictiveRadarData | null>(null);
  const [crowd, setCrowd] = useState<CrowdDensityData | null>(null);
  const [normalSummary, setNormalSummary] = useState<NormalModeSummary | null>(null);
  const [analyzePrefill, setAnalyzePrefill] = useState<{ locationCode: string; description: string } | null>(null);
  const analyzeSectionRef = useRef<HTMLDivElement | null>(null);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const [res, monRes, wxRes, radarRes, crowdRes, normRes] = await Promise.all([
        api.getCommandCenterOverview(),
        api.getMonitoringOverview().catch(() => null),
        api.getWeatherObservations().catch(() => null),
        api.getPredictiveRadar().catch(() => null),
        api.getCrowdDensity().catch(() => null),
        api.getNormalModeSummary().catch(() => null),
      ]);
      setOverview(res.data);
      if (monRes) setMonOverview(monRes.data);
      if (wxRes) {
        setWeatherObs(wxRes.data.observations);
        setWeatherStatus(wxRes.data.status);
      }
      if (radarRes) setRadar(radarRes.data);
      if (crowdRes) setCrowd(crowdRes.data);
      if (normRes) setNormalSummary(normRes.data);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load command center overview');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRefreshWeather = async () => {
    setRefreshingWeather(true);
    try {
      await api.refreshWeather({ force: true });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Weather refresh failed');
    } finally {
      setRefreshingWeather(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (pollIntervalMs <= 0) return;
    const id = setInterval(() => {
      void loadOverview();
    }, pollIntervalMs);
    return () => clearInterval(id);
  }, [pollIntervalMs, loadOverview]);

  const handleRunMonitoring = async () => {
    setRunningCycle(true);
    try {
      await api.runMonitoringCycle({ autoReplan: true });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Monitoring cycle failed');
    } finally {
      setRunningCycle(false);
    }
  };

  const kpis = overview?.kpis;

  const metrics = kpis
    ? [
        { label: 'Active Disruptions', value: kpis.activeDisruptions, delta: `${kpis.criticalDisruptions} critical · ${kpis.highDisruptions} high`, accent: '#dc2626', icon: AlertTriangle, iconBg: '#fef2f2', iconColor: '#dc2626' },
        { label: 'Flights Affected', value: kpis.flightsAffected, delta: `${kpis.delayedFlights} delayed · ${kpis.cancelledFlights} cancelled (of ${kpis.totalFlights})`, accent: '#d97706', icon: Plane, iconBg: '#fffbeb', iconColor: '#d97706' },
        { label: 'Trains Affected', value: kpis.trainsAffected, delta: `${kpis.delayedTrains} delayed · ${kpis.cancelledTrains} cancelled (of ${kpis.totalTrains})`, accent: '#d97706', icon: Train, iconBg: '#fffbeb', iconColor: '#d97706' },
        { label: 'Passengers at Risk', value: kpis.passengersAtRisk, delta: `${kpis.disruptedBookings} disrupted · ${kpis.rebookedBookings} rebooked`, accent: '#dc2626', icon: Users, iconBg: '#fef2f2', iconColor: '#dc2626' },
        { label: 'Avg Delay (min)', value: kpis.avgDelayMinutes, delta: 'Across delayed flights', accent: '#7c3aed', icon: Clock, iconBg: '#f5f3ff', iconColor: '#7c3aed' },
        { label: 'Recovery Rate', value: `${kpis.recoveryRate}%`, delta: 'Target: 85%', accent: '#16a34a', icon: TrendingUp, iconBg: '#f0fdf4', iconColor: '#16a34a' },
        { label: 'Pending Approvals', value: kpis.pendingApprovals, delta: `${kpis.openWorkOrders} open work orders`, accent: '#1d4ed8', icon: CheckCircle, iconBg: '#dbeafe', iconColor: '#1d4ed8' },
        { label: 'Faulted Assets', value: kpis.faultedAssets, delta: `${kpis.degradedAssets} degraded assets`, accent: '#dc2626', icon: Activity, iconBg: '#fef2f2', iconColor: '#dc2626' },
      ]
    : [];

  return (
    <>
      <SimBanner />
      <PageHeader
        title="Operations Command Center"
        subtitle={`Real-time overview of all active disruptions, impacted services and AI recovery status.${lastUpdated ? ` Last updated: ${lastUpdated}` : ''}`}
        badge={<StatusBadge variant="ai" dot={false}>AI-Assisted · Sim Monitoring</StatusBadge>}
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="select-input"
              aria-label="Monitoring poll interval"
              value={pollIntervalMs}
              onChange={(e) => setPollIntervalMs(Number(e.target.value))}
            >
              <option value={15000}>Poll: 15s</option>
              <option value={30000}>Poll: 30s</option>
              <option value={0}>Poll: Off</option>
            </select>
            <Button variant="primary" size="sm" icon={<Play size={14} />} onClick={() => void handleRunMonitoring()} disabled={runningCycle}>
              {runningCycle ? 'Scanning…' : 'Run Monitoring'}
            </Button>
            <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={() => void loadOverview()}>
              Refresh
            </Button>
          </div>
        }
      />

      {error && (
        <div style={{ padding: '12px 16px', background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', color: 'var(--color-critical-text)', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Failed to load operational overview: {error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadOverview()}>Retry</Button>
        </div>
      )}

      {loading ? (
        <div className="metric-grid">
          {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : (
        <div className="metric-grid">
          {metrics.map((m) => (
            <MetricCard key={m.label} {...m} />
          ))}
        </div>
      )}

      {/* User-Driven Data Upload Center, Location Selection & Natural-Language Disruption Analysis */}
      <div className="section-stack" style={{ marginBottom: 24 }}>
        {normalSummary && (
          <Card title="Uploaded Operational Data Summary (Normal Mode)">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
              {[
                { label: 'Imported Flights', value: normalSummary.flights },
                { label: 'Aircraft Records', value: normalSummary.aircraft },
                { label: 'Passenger Records', value: normalSummary.passengers },
                { label: 'Bookings', value: normalSummary.bookings },
                { label: 'Crew Records', value: normalSummary.crew },
                { label: 'Assets', value: normalSummary.assets },
                { label: 'Railway Schedules', value: normalSummary.trains },
                { label: 'Active Disruptions', value: normalSummary.activeDisruptions },
                { label: 'Recovery Plans', value: normalSummary.recoveryPlans },
              ].map((item) => (
                <div key={item.label} style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-surface-alt)', border: '1px solid var(--color-border)' }}>
                  <div style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>{item.label}</div>
                  <div style={{ fontSize: 'var(--text-xl)', fontWeight: 700, marginTop: 2 }}>{item.value}</div>
                </div>
              ))}
            </div>
            {!normalSummary.hasUploadedData && (
              <p style={{ marginTop: 10, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                No operational schedules uploaded yet in Normal Mode. Upload CSV or Excel XLSX files below, or toggle Demo Mode in the header to explore sample scenarios.
              </p>
            )}
          </Card>
        )}
        <DataUploadCenterPanel onImported={() => void loadOverview()} />
        <LocationAnalysisPanel
          onAnalyzeWithResq={(prefill) => {
            setAnalyzePrefill(prefill);
            analyzeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
        <div ref={analyzeSectionRef}>
          <AnalyzeDisruptionPanel prefill={analyzePrefill} onCreated={() => void loadOverview()} />
        </div>
      </div>

      <div className="grid-2" style={{ gap: 20 }}>
        {/* Active Incidents */}
        <Card title="Active Disruptions" style={{ marginBottom: 0 }}>
          {loading ? (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>Loading active disruptions…</p>
          ) : !overview || overview.recentDisruptions.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>No active disruptions in the network.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {overview.recentDisruptions.map((inc) => (
                <div key={inc.id} style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '10px 12px',
                  background: 'var(--color-surface-alt)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', minWidth: 56 }}>{inc.code}</span>
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 'var(--text-sm)', fontWeight: 500, color: 'var(--color-text-primary)' }}>{inc.title}</p>
                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{inc.location} · {inc.category}</p>
                  </div>
                  <StatusBadge status={inc.severity}>{inc.severity}</StatusBadge>
                  <StatusBadge status={inc.status}>{inc.status.replace(/_/g, ' ')}</StatusBadge>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>{formatRelativeTime(inc.detectedAt)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Recent Audit Trail & Agent Readiness */}
        <Card title="Recent Operational Audit Trail">
          {loading ? (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>Loading audit events…</p>
          ) : !overview || overview.recentAuditLogs.length === 0 ? (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>No audit entries recorded yet.</p>
          ) : (
            <div>
              {overview.recentAuditLogs.slice(0, 6).map((log) => (
                <div key={log.id} className="info-row">
                  <span className="info-label" style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>{log.action}</span>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <StatusBadge variant="neutral" dot={false}>{log.entityType}</StatusBadge>
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                      by {log.actorId} · {formatRelativeTime(log.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <hr className="section-divider" />

      {/* Step 8: Real-Time Monitoring, Operational Changes & Latest Agent Activity */}
      {monOverview && (
        <>
          <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 16 }}>
            <div className="metric-card" style={{ borderTop: '3px solid #d97706' }}>
              <p className="metric-card-label">Replanning Required</p>
              <p className="metric-card-value tabular-nums">{monOverview.summary.replanningRequiredCount}</p>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{monOverview.summary.expiredPlansCount} expired plans</p>
            </div>
            <div className="metric-card" style={{ borderTop: '3px solid #16a34a' }}>
              <p className="metric-card-label">Asset Availability</p>
              <p className="metric-card-value tabular-nums">{monOverview.summary.assetAvailabilityPct}%</p>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{monOverview.summary.operationalAssetsCount} / {monOverview.summary.totalAssetsCount} operational</p>
            </div>
            <div className="metric-card" style={{ borderTop: '3px solid #1d4ed8' }}>
              <p className="metric-card-label">Executed Recoveries</p>
              <p className="metric-card-value tabular-nums">{monOverview.summary.executedPlansCount}</p>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{monOverview.summary.pendingApprovalsCount} awaiting approval</p>
            </div>
            <div className="metric-card" style={{ borderTop: '3px solid #7c3aed' }}>
              <p className="metric-card-label">Monitoring Cycles (Sim)</p>
              <p className="metric-card-value tabular-nums">{monOverview.monitoring.totalCycles}</p>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                {monOverview.monitoring.lastRunAt ? `Last: ${formatRelativeTime(monOverview.monitoring.lastRunAt)}` : 'On-demand / Polling'}
              </p>
            </div>
          </div>

          <div className="grid-2" style={{ gap: 16 }}>
            <Card title="Recent Operational Changes (Simulated Monitoring)">
              {monOverview.recentChanges.length === 0 ? (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>No operational drift detected across active disruptions.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {monOverview.recentChanges.slice(0, 6).map((c) => (
                    <div key={c.id} className="info-row">
                      <div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                          {c.disruption?.code ?? c.disruptionId.slice(0, 8)} · {c.changeType}
                        </span>
                        <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{c.reason}</p>
                      </div>
                      <StatusBadge variant={c.impactLevel === 'CRITICAL' ? 'critical' : c.impactLevel === 'HIGH' ? 'warning' : 'info'} dot={false}>
                        {c.impactLevel}
                      </StatusBadge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card title="Latest AI Agent Activities">
              {monOverview.latestAgentRuns.length === 0 ? (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>No agent runs recorded yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {monOverview.latestAgentRuns.slice(0, 6).map((r) => (
                    <div key={r.id} className="info-row">
                      <div>
                        <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{r.agentName}</span>
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginLeft: 8 }}>
                          {r.disruption?.code ?? '—'} · {r.executionMode}
                        </span>
                      </div>
                      <StatusBadge status={r.status} dot={false}>{r.status}</StatusBadge>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      {/* Step 11: Live Weather Conditions & Risk Alerts (Open-Meteo) */}
      <Card
        title="Live Weather Conditions & Operational Risk (Open-Meteo)"
        style={{ marginTop: 16 }}
        headerAction={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {(() => {
              const anyStale = weatherObs.some((w) => w.dataStatus === 'STALE');
              const anyLive = weatherObs.some((w) => w.dataStatus === 'LIVE');
              const label = weatherObs.length === 0 ? 'NO DATA YET' : anyStale ? 'STALE DATA' : anyLive ? 'LIVE DATA' : 'CACHED DATA';
              const variant = weatherObs.length === 0 ? 'neutral' : anyStale ? 'warning' : anyLive ? 'success' : 'info';
              return <StatusBadge variant={variant} dot={false}>{label}</StatusBadge>;
            })()}
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
              {weatherStatus?.lastSuccessAt ? `Updated: ${formatRelativeTime(weatherStatus.lastSuccessAt)}` : 'Not fetched yet'}
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon={<CloudRain size={13} />}
              onClick={handleRefreshWeather}
              disabled={refreshingWeather}
            >
              {refreshingWeather ? 'Fetching…' : 'Refresh Weather'}
            </Button>
          </div>
        }
      >
        {weatherObs.length === 0 ? (
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            Click <strong>Refresh Weather</strong> to retrieve live observations from Open-Meteo for configured airport &amp; railway hubs.
          </p>
        ) : (
          <>
            {weatherObs.filter((w) => w.riskLevel !== 'LOW').length > 0 && (
              <div style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                Weather Risk Locations:{' '}
                {weatherObs
                  .filter((w) => w.riskLevel !== 'LOW')
                  .map((w) => `${w.locationCode} (${w.riskLevel}: ${w.weatherCondition})`)
                  .join(' · ')}
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
              {weatherObs.slice(0, 8).map((w) => (
                <div
                  key={w.locationCode}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: `1px solid ${w.riskLevel === 'SEVERE' || w.riskLevel === 'HIGH' ? 'var(--color-warning)' : 'var(--color-border)'}`,
                    background: 'var(--color-surface-alt)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                      {w.locationCode} <span style={{ fontWeight: 400, color: 'var(--color-text-muted)' }}>({w.locationType})</span>
                    </span>
                    <StatusBadge
                      variant={w.dataStatus === 'LIVE' ? 'success' : w.dataStatus === 'STALE' ? 'warning' : 'info'}
                      dot={false}
                    >
                      {w.dataStatus}
                    </StatusBadge>
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: 4 }}>
                    {w.weatherCondition} · {w.temperatureC.toFixed(1)}°C
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>
                    Wind {w.windSpeedKmh.toFixed(0)} km/h (gusts {w.windGustsKmh.toFixed(0)}) · Rain {w.rainMm.toFixed(1)} mm · Vis {(w.visibilityMeters / 1000).toFixed(1)} km
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>
                    <span>{w.provider}</span>
                    <StatusBadge variant={w.riskLevel === 'SEVERE' || w.riskLevel === 'HIGH' ? 'warning' : 'neutral'} dot={false}>
                      Risk: {w.riskLevel}
                    </StatusBadge>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* Step 12: Predictive Disruption Radar & Simulated Crowd Density */}
      <div className="grid-2" style={{ gap: 16, marginTop: 16 }}>
        <Card
          title={`Predictive Disruption Radar (${radar?.total ?? 0})`}
          headerAction={<StatusBadge variant="warning" dot={false}>Advisory Only · 30–60 Min Horizon</StatusBadge>}
        >
          {!radar || radar.predictions.length === 0 ? (
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
              No emerging weather or asset-health risks predicted in the next 30–60 minutes.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
              {radar.predictions.slice(0, 6).map((p) => (
                <div key={p.id} className="info-row">
                  <div>
                    <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>
                      {p.location} — {p.predictedRisk} ({p.expectedWindow})
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>
                      {p.evidence.join(' ')} {p.atRiskServices.length > 0 ? `· At-risk: ${p.atRiskServices.join(', ')}` : ''}
                    </div>
                  </div>
                  <StatusBadge variant={p.severity === 'HIGH' ? 'warning' : 'info'} dot={false}>
                    PREDICTED · {p.severity}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="Terminal Crowd &amp; Queue Density"
          headerAction={<StatusBadge variant="sim" dot={false}>SIMULATED DEMO DATA</StatusBadge>}
        >
          {crowd ? (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {crowd.zones.map((z) => (
                  <div key={z.zone} className="info-row">
                    <div>
                      <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{z.zone} ({z.densityPct}%)</div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>{z.suggestedAlternative}</div>
                    </div>
                    <StatusBadge variant={z.status === 'HIGH' ? 'critical' : z.status === 'MODERATE' ? 'warning' : 'success'} dot={false}>
                      {z.status}
                    </StatusBadge>
                  </div>
                ))}
              </div>
              <p style={{ marginTop: 8, fontSize: '0.66rem', color: 'var(--color-text-muted)' }}>{crowd.disclaimer}</p>
            </>
          ) : null}
        </Card>
      </div>
    </>
  );
}
