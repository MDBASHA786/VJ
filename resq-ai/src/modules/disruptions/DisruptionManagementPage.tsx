import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Play, RefreshCw } from 'lucide-react';
import {
  PageHeader, SimBanner, Button, FilterBar, StatusBadge, DataTable, Card, SkeletonTable,
} from '../../components/ui';
import { SEVERITY_VARIANT } from '../../constants/navigation';
import RippleMapPanel from '../../components/intelligence/RippleMapPanel';
import {
  api,
  type DisruptionRecord,
  type SimulationScenario,
  type OperationalChangeRecord,
  type TimelineEventRecord,
  type WeatherAdvisoryRecord,
} from '../../services/api';

type DisruptionRow = DisruptionRecord & Record<string, unknown>;

export default function DisruptionManagementPage() {
  const navigate = useNavigate();
  const [disruptions, setDisruptions] = useState<DisruptionRow[]>([]);
  const [scenarios, setScenarios] = useState<SimulationScenario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');

  // Simulation launcher state
  const [selectedScenario, setSelectedScenario] = useState('SEVERE_WEATHER');
  const [simLocation, setSimLocation] = useState('BOM');
  const [simDuration, setSimDuration] = useState(150);
  const [simAssetCode, setSimAssetCode] = useState('BOM-RWY-27R');
  const [simulating, setSimulating] = useState(false);
  const [simFeedback, setSimFeedback] = useState<string | null>(null);

  // Selected disruption details + Step 8 changes & timeline
  const [selectedDisruption, setSelectedDisruption] = useState<DisruptionRow | null>(null);
  const [changes, setChanges] = useState<OperationalChangeRecord[]>([]);
  const [requiresReplan, setRequiresReplan] = useState(false);
  const [replanReasons, setReplanReasons] = useState<string[]>([]);
  const [timeline, setTimeline] = useState<TimelineEventRecord[]>([]);
  const [replanning, setReplanning] = useState(false);
  const [advisories, setAdvisories] = useState<WeatherAdvisoryRecord[]>([]);
  const [initiatingAdvisoryId, setInitiatingAdvisoryId] = useState<string | null>(null);

  const loadDisruptionExtras = useCallback(async (disruptionId: string) => {
    try {
      const [chgRes, tlRes] = await Promise.all([
        api.getDisruptionChanges(disruptionId),
        api.getDisruptionTimeline(disruptionId),
      ]);
      setChanges(chgRes.data.allChanges);
      setRequiresReplan(chgRes.data.requiresReplan);
      setReplanReasons(chgRes.data.reasons);
      setTimeline(tlRes.data.events);
    } catch {
      // keep existing state if extra fetch fails
    }
  }, []);

  useEffect(() => {
    if (selectedDisruption?.id) {
      void loadDisruptionExtras(selectedDisruption.id);
    }
  }, [selectedDisruption?.id, loadDisruptionExtras]);

  const handleTriggerReplan = async () => {
    if (!selectedDisruption) return;
    setReplanning(true);
    try {
      const res = await api.triggerDisruptionReplan(selectedDisruption.id);
      setSimFeedback(
        res.data.replanTriggered
          ? `Dynamic replanning triggered: ${res.data.newPlan?.code ?? 'new plan'} created as PENDING_APPROVAL.`
          : res.data.reason
      );
      await Promise.all([loadData(), loadDisruptionExtras(selectedDisruption.id)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger replanning');
    } finally {
      setReplanning(false);
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [disRes, scenRes, advRes] = await Promise.all([
        api.getDisruptions({ search, severity, status, category }),
        scenarios.length === 0 ? api.getSimulationScenarios() : Promise.resolve(null),
        api.getWeatherAdvisories().catch(() => null),
      ]);
      const rows = disRes.data as DisruptionRow[];
      setDisruptions(rows);
      if (scenRes) {
        setScenarios(scenRes.data);
      }
      if (advRes) {
        setAdvisories(advRes.data);
      }
      if (rows.length === 0) {
        setSelectedDisruption(null);
      } else if (!selectedDisruption || !rows.some((r) => r.id === selectedDisruption.id)) {
        setSelectedDisruption(rows[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load disruptions');
    } finally {
      setLoading(false);
    }
  }, [search, severity, status, category, scenarios.length, selectedDisruption]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleScenarioSelect = (scenarioType: string) => {
    setSelectedScenario(scenarioType);
    const match = scenarios.find((s) => s.scenarioType === scenarioType);
    if (match) {
      setSimLocation(match.defaultLocation);
      setSimDuration(match.expectedDurationMin);
      setSimAssetCode(match.defaultAssetCode ?? '');
    }
  };

  const handleTriggerSimulation = async () => {
    setSimulating(true);
    setError(null);
    setSimFeedback(null);
    try {
      const res = await api.simulateDisruption({
        scenarioType: selectedScenario,
        location: simLocation || undefined,
        expectedDurationMin: Number(simDuration) || undefined,
        assetCode: simAssetCode || undefined,
      });
      const created = res.data.disruption as DisruptionRow;
      setSelectedDisruption(created);
      setSimFeedback(
        `Simulated ${created.code} (${created.severity}) — Impact analysis complete: ${res.data.summary.totalAffectedFlights} flights, ${res.data.summary.totalAffectedTrains} trains, ${res.data.summary.totalAffectedPassengers} passengers.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to trigger simulation');
    } finally {
      setSimulating(false);
    }
  };

  return (
    <>
      <SimBanner />
      <PageHeader
        title="Disruption Management"
        subtitle="Trigger simulated disruption scenarios, classify events, and monitor multi-modal impact analysis."
        actions={
          <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={() => void loadData()}>
            Refresh
          </Button>
        }
      />

      {/* Simulation Launcher */}
      <Card title="Disruption Simulation Launcher (SIMULATED)" style={{ marginBottom: 16 }}>
        <div className="grid-3" style={{ gap: 12, marginBottom: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 4 }}>
              Scenario Type
            </label>
            <select
              className="select-input"
              style={{ width: '100%' }}
              value={selectedScenario}
              onChange={(e) => handleScenarioSelect(e.target.value)}
            >
              {scenarios.map((s) => (
                <option key={s.scenarioType} value={s.scenarioType}>
                  {s.name} ({s.defaultSeverity})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 4 }}>
              Location / Hub Code
            </label>
            <input
              type="text"
              className="search-input"
              style={{ paddingLeft: 12 }}
              value={simLocation}
              onChange={(e) => setSimLocation(e.target.value)}
              placeholder="e.g. BOM, DEL, PUNE, LHR"
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 4 }}>
                Duration (min)
              </label>
              <input
                type="number"
                className="search-input"
                style={{ paddingLeft: 12 }}
                min={15}
                max={720}
                value={simDuration}
                onChange={(e) => setSimDuration(Number(e.target.value))}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 4 }}>
                Asset Code (optional)
              </label>
              <input
                type="text"
                className="search-input"
                style={{ paddingLeft: 12 }}
                value={simAssetCode}
                onChange={(e) => setSimAssetCode(e.target.value)}
                placeholder="e.g. VT-ANL"
              />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', margin: 0 }}>
            {scenarios.find((s) => s.scenarioType === selectedScenario)?.description ?? 'Select a scenario to trigger deterministic classification & impact analysis.'}
          </p>
          <Button
            variant="primary"
            size="sm"
            icon={<Play size={14} />}
            onClick={() => void handleTriggerSimulation()}
            disabled={simulating}
          >
            {simulating ? 'Simulating & Analyzing…' : 'Trigger Disruption Simulation'}
          </Button>
        </div>

        {simFeedback && (
          <div style={{ marginTop: 12, padding: '10px 14px', background: 'var(--color-success-bg)', border: '1px solid #bbf7d0', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)', color: 'var(--color-success-text)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span>{simFeedback}</span>
            {selectedDisruption && (
              <Button variant="secondary" size="sm" onClick={() => navigate(`/network-impact?disruptionId=${selectedDisruption.id}`)}>
                View Impact Analysis →
              </Button>
            )}
          </div>
        )}
      </Card>

      <FilterBar
        searchPlaceholder="Search disruptions…"
        searchValue={search}
        onSearchChange={setSearch}
      >
        <select className="select-input" aria-label="Filter by severity" value={severity} onChange={(e) => setSeverity(e.target.value)}>
          <option value="">All Severities</option>
          <option>CRITICAL</option>
          <option>HIGH</option>
          <option>MEDIUM</option>
          <option>LOW</option>
        </select>
        <select className="select-input" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>DETECTED</option>
          <option>TRIAGING</option>
          <option>PLANNING</option>
          <option>PENDING_APPROVAL</option>
          <option>EXECUTING</option>
          <option>RESOLVED</option>
        </select>
        <select className="select-input" aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All Categories</option>
          <option>WEATHER</option>
          <option>INFRASTRUCTURE</option>
          <option>CREW</option>
          <option>ATC</option>
          <option>SECURITY</option>
        </select>
      </FilterBar>

      {error && (
        <div style={{ padding: '12px 16px', background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', color: 'var(--color-critical-text)', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadData()}>Retry</Button>
        </div>
      )}

      {loading ? (
        <SkeletonTable rows={5} />
      ) : (
        <DataTable<DisruptionRow>
          keyField="id"
          data={disruptions}
          emptyIcon={AlertTriangle}
          emptyTitle="No disruptions found"
          emptyDesc="No active disruptions match your current filters."
          columns={[
            { key: 'code', header: 'ID', width: '80px',
              render: (r) => <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>{r.code}</span> },
            { key: 'title', header: 'Disruption', render: (r) => (
              <div>
                <p style={{ fontWeight: 500 }}>{r.title}</p>
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{r.category} · {r.location}</p>
              </div>
            )},
            { key: 'severity', header: 'Severity', width: '110px',
              render: (r) => <StatusBadge variant={SEVERITY_VARIANT[r.severity]}>{r.severity}</StatusBadge> },
            { key: 'status', header: 'Status',
              render: (r) => <StatusBadge status={r.status}>{r.status.replace(/_/g, ' ')}</StatusBadge> },
            { key: 'impact', header: 'Impact Analysis',
              render: (r) => r.lastAnalyzedAt
                ? <StatusBadge status="RESOLVED" dot={false}>Analyzed ({r._count?.impacts ?? 0} legs)</StatusBadge>
                : <StatusBadge status="TRIAGING" dot={false}>Pending Analysis</StatusBadge> },
            { key: 'isSimulated', header: 'Source', width: '100px',
              render: (r) => r.isSimulated ? <StatusBadge variant="sim" dot={false}>Simulated</StatusBadge> : <StatusBadge variant="success" dot={false}>Live</StatusBadge> },
            { key: 'actions', header: '', width: '160px',
              render: (r) => (
                <div style={{ display: 'flex', gap: 6 }}>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedDisruption(r)}>Details</Button>
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/network-impact?disruptionId=${r.id}`)}>Impact →</Button>
                </div>
              ) },
          ]}
        />
      )}

      {selectedDisruption && (
        <>
          <hr className="section-divider" />
          <Card
            title={`Disruption Details — ${selectedDisruption.code}`}
            headerAction={
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="secondary" size="sm" onClick={() => void handleTriggerReplan()} disabled={replanning}>
                  {replanning ? 'Checking…' : requiresReplan ? 'Trigger Dynamic Replan' : 'Check Operational Drift'}
                </Button>
                <Button variant="primary" size="sm" onClick={() => navigate(`/network-impact?disruptionId=${selectedDisruption.id}`)}>
                  Open Network Impact Analysis →
                </Button>
              </div>
            }
          >
            <div className="grid-2" style={{ gap: 16 }}>
              <div>
                <div className="info-row"><span className="info-label">Title</span><span className="info-value">{selectedDisruption.title}</span></div>
                <div className="info-row"><span className="info-label">Location</span><span className="info-value">{selectedDisruption.location}</span></div>
                <div className="info-row"><span className="info-label">Category / Scenario</span><span className="info-value">{selectedDisruption.category} · {selectedDisruption.scenarioType ?? 'Standard'}</span></div>
              </div>
              <div>
                <div className="info-row"><span className="info-label">Severity & Lifecycle</span><span className="info-value">{selectedDisruption.severity} · {selectedDisruption.status}</span></div>
                <div className="info-row"><span className="info-label">Expected Duration</span><span className="info-value">{selectedDisruption.expectedDurationMin ?? 120} minutes</span></div>
                <div className="info-row"><span className="info-label">Replanning Status</span><span className="info-value">{requiresReplan ? `Replan Needed (${replanReasons.length} issue)` : 'Aligned with latest plan'}</span></div>
              </div>
            </div>
            <p style={{ marginTop: 12, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
              {selectedDisruption.description}
            </p>
          </Card>

          <div className="grid-2" style={{ gap: 16, marginTop: 16 }}>
            <Card title={`Detected Operational Changes (${changes.length})`}>
              {changes.length === 0 ? (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>No operational changes detected since last plan snapshot.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {changes.slice(0, 8).map((c) => (
                    <div key={c.id} className="info-row">
                      <div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>{c.changeType}</span>
                        <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{c.reason}</p>
                      </div>
                      <StatusBadge variant={c.impactLevel === 'CRITICAL' ? 'critical' : 'warning'} dot={false}>{c.impactLevel}</StatusBadge>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card title={`Operational Event Timeline (${timeline.length})`}>
              {timeline.length === 0 ? (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>No timeline events recorded yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                  {timeline.map((ev) => (
                    <div key={ev.id} style={{ padding: '8px 10px', background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)', borderLeft: `3px solid ${ev.severity === 'CRITICAL' ? 'var(--color-critical)' : ev.severity === 'WARNING' ? 'var(--color-warning)' : ev.severity === 'SUCCESS' ? 'var(--color-success)' : 'var(--color-primary)'}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                        <span>{ev.title}</span>
                        <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>{new Date(ev.timestamp).toLocaleTimeString()}</span>
                      </div>
                      <p style={{ margin: '2px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{ev.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <RippleMapPanel disruptionId={selectedDisruption.id} />
        </>
      )}

      {/* Step 11: Live Weather Advisories (Open-Meteo) */}
      <Card
        title={`Live Weather Advisories (${advisories.length})`}
        style={{ marginTop: 16 }}
        headerAction={
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={13} />}
            onClick={async () => {
              await api.refreshWeather({ force: true });
              await loadData();
            }}
          >
            Refresh Weather
          </Button>
        }
      >
        {advisories.length === 0 ? (
          <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            No active weather advisories. Weather risks (moderate/high/severe) detected from Open-Meteo appear here for controller review before initiating disruption analysis.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {advisories.slice(0, 6).map((adv) => (
              <div
                key={adv.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-surface-alt)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: 260 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                      {adv.locationCode} ({adv.locationType}) — {adv.weatherCondition}
                    </span>
                    <StatusBadge
                      variant={adv.riskLevel === 'SEVERE' ? 'critical' : adv.riskLevel === 'HIGH' ? 'warning' : 'info'}
                      dot={false}
                    >
                      Risk: {adv.riskLevel}
                    </StatusBadge>
                    <StatusBadge variant={adv.dataStatus === 'LIVE' ? 'success' : adv.dataStatus === 'STALE' ? 'warning' : 'info'} dot={false}>
                      {adv.dataStatus} · {adv.dataSource}
                    </StatusBadge>
                    <span style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
                      Observed: {new Date(adv.observedAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                    {adv.impactExplanation}
                  </p>
                  <p style={{ margin: '4px 0 0', fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
                    Temp {adv.observedValues.temperatureC?.toFixed(1) ?? '—'}°C · Wind {adv.observedValues.windSpeedKmh?.toFixed(0) ?? '—'} km/h (gusts {adv.observedValues.windGustsKmh?.toFixed(0) ?? '—'}) · Rain {adv.observedValues.rainMm?.toFixed(1) ?? '0'} mm · Vis {((adv.observedValues.visibilityMeters ?? 10000) / 1000).toFixed(1)} km
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {adv.disruptionId ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate(`/network-impact?disruptionId=${adv.disruptionId}`)}
                    >
                      View Impact Analysis →
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={initiatingAdvisoryId === adv.id}
                      onClick={async () => {
                        try {
                          setInitiatingAdvisoryId(adv.id);
                          const res = await api.initiateWeatherAnalysis(adv.id);
                          setSimFeedback(
                            `Initiated disruption analysis ${res.data.disruption.code} from ${adv.locationCode} weather advisory.`
                          );
                          await loadData();
                          setSelectedDisruption(res.data.disruption as DisruptionRow);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Failed to initiate disruption analysis');
                        } finally {
                          setInitiatingAdvisoryId(null);
                        }
                      }}
                    >
                      {initiatingAdvisoryId === adv.id ? 'Initiating…' : 'Initiate Disruption Analysis'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
