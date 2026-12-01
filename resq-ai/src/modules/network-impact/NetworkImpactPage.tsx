import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, Users, Plane, Train, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  PageHeader, SimBanner, Card, StatusBadge, MetricCard, Button, SkeletonCard, SkeletonTable,
} from '../../components/ui';
import { api, type DisruptionRecord, type ImpactAnalysisResult, type WeatherObservationRecord } from '../../services/api';
import DigitalTwinPanel from '../../components/intelligence/DigitalTwinPanel';
import RippleMapPanel from '../../components/intelligence/RippleMapPanel';

export default function NetworkImpactPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [disruptions, setDisruptions] = useState<DisruptionRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('disruptionId') ?? '');
  const [impact, setImpact] = useState<ImpactAnalysisResult | null>(null);
  const [weatherObs, setWeatherObs] = useState<WeatherObservationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDisruptions = useCallback(async () => {
    const res = await api.getDisruptions();
    setDisruptions(res.data);
    if (res.data.length === 0) {
      setSelectedId('');
      setImpact(null);
    } else if (!selectedId || !res.data.some((d) => d.id === selectedId)) {
      setSelectedId(res.data[0].id);
    }
    return res.data;
  }, [selectedId]);

  const loadImpact = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDisruptionImpact(id);
      setImpact(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load impact analysis');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDisruptions();
    api.getWeatherObservations().then((res) => setWeatherObs(res.data.observations)).catch(() => {});
  }, [loadDisruptions]);

  useEffect(() => {
    if (selectedId) {
      void loadImpact(selectedId);
    } else {
      setLoading(false);
    }
  }, [selectedId, loadImpact]);

  const handleSelectChange = (id: string) => {
    setSelectedId(id);
    setSearchParams({ disruptionId: id });
  };

  const handleRunAnalysis = async () => {
    if (!selectedId) return;
    setAnalyzing(true);
    setError(null);
    try {
      const res = await api.analyzeDisruption(selectedId);
      setImpact(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run impact analysis');
    } finally {
      setAnalyzing(false);
    }
  };

  const s = impact?.summary;

  return (
    <>
      <SimBanner />
      <PageHeader
        title="Network Impact Analysis"
        subtitle="Deterministic multi-modal impact across flights, trains, connecting journeys, crew duty hours and assets."
        badge={
          impact ? (
            <StatusBadge variant={impact.disruption.severity === 'CRITICAL' ? 'critical' : 'warning'} dot={false}>
              {impact.disruption.code} · {impact.disruption.severity}
            </StatusBadge>
          ) : undefined
        }
        actions={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="select-input"
              aria-label="Select disruption"
              value={selectedId}
              onChange={(e) => handleSelectChange(e.target.value)}
            >
              {disruptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.title}
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={() => void handleRunAnalysis()}
              disabled={analyzing || !selectedId}
            >
              {analyzing ? 'Analyzing…' : 'Run Impact Analysis'}
            </Button>
          </div>
        }
      />

      {error && (
        <div style={{ padding: '12px 16px', background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', color: 'var(--color-critical-text)', marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loading ? (
        <>
          {(() => {
            const locCode = s ? impact!.disruption.location.toUpperCase() : '';
            const matchedWx = weatherObs.find(
              (w) => locCode === w.locationCode || locCode.includes(w.locationCode)
            );
            if (!matchedWx) return null;
            return (
              <Card
                title={`Weather Context at ${matchedWx.locationCode} (${matchedWx.locationName})`}
                style={{ marginBottom: 16 }}
                headerAction={
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <StatusBadge
                      variant={matchedWx.dataStatus === 'LIVE' ? 'success' : matchedWx.dataStatus === 'STALE' ? 'warning' : 'info'}
                      dot={false}
                    >
                      {matchedWx.dataStatus} · {matchedWx.provider}
                    </StatusBadge>
                    <StatusBadge
                      variant={matchedWx.riskLevel === 'SEVERE' || matchedWx.riskLevel === 'HIGH' ? 'warning' : 'neutral'}
                      dot={false}
                    >
                      Risk: {matchedWx.riskLevel}
                    </StatusBadge>
                  </div>
                }
              >
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 'var(--text-xs)' }}>
                  <span><strong>Condition:</strong> {matchedWx.weatherCondition}</span>
                  <span><strong>Temp:</strong> {matchedWx.temperatureC.toFixed(1)}°C</span>
                  <span><strong>Wind:</strong> {matchedWx.windSpeedKmh.toFixed(0)} km/h (gusts {matchedWx.windGustsKmh.toFixed(0)})</span>
                  <span><strong>Rain:</strong> {matchedWx.rainMm.toFixed(1)} mm</span>
                  <span><strong>Visibility:</strong> {(matchedWx.visibilityMeters / 1000).toFixed(1)} km</span>
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    <strong>Observed:</strong> {new Date(matchedWx.observedAt).toLocaleTimeString()}
                  </span>
                </div>
              </Card>
            );
          })()}

          <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 24 }}>
            {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
          <SkeletonTable rows={5} />
        </>
      ) : !impact || !s ? (
        <Card title="No Impact Data">
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            Select a disruption and click <strong>Run Impact Analysis</strong> to calculate affected services, passengers, crew and assets.
          </p>
        </Card>
      ) : (
        <>
          {(() => {
            const locCode = s ? impact!.disruption.location.toUpperCase() : '';
            const matchedWx = weatherObs.find(
              (w) => locCode === w.locationCode || locCode.includes(w.locationCode)
            );
            if (!matchedWx) return null;
            return (
              <Card
                title={`Weather Context at ${matchedWx.locationCode} (${matchedWx.locationName})`}
                style={{ marginBottom: 16 }}
                headerAction={
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <StatusBadge
                      variant={matchedWx.dataStatus === 'LIVE' ? 'success' : matchedWx.dataStatus === 'STALE' ? 'warning' : 'info'}
                      dot={false}
                    >
                      {matchedWx.dataStatus} · {matchedWx.provider}
                    </StatusBadge>
                    <StatusBadge
                      variant={matchedWx.riskLevel === 'SEVERE' || matchedWx.riskLevel === 'HIGH' ? 'warning' : 'neutral'}
                      dot={false}
                    >
                      Risk: {matchedWx.riskLevel}
                    </StatusBadge>
                  </div>
                }
              >
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 'var(--text-xs)' }}>
                  <span><strong>Condition:</strong> {matchedWx.weatherCondition}</span>
                  <span><strong>Temp:</strong> {matchedWx.temperatureC.toFixed(1)}°C</span>
                  <span><strong>Wind:</strong> {matchedWx.windSpeedKmh.toFixed(0)} km/h (gusts {matchedWx.windGustsKmh.toFixed(0)})</span>
                  <span><strong>Rain:</strong> {matchedWx.rainMm.toFixed(1)} mm</span>
                  <span><strong>Visibility:</strong> {(matchedWx.visibilityMeters / 1000).toFixed(1)} km</span>
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    <strong>Observed:</strong> {new Date(matchedWx.observedAt).toLocaleTimeString()}
                  </span>
                </div>
              </Card>
            );
          })()}

          <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 24 }}>
            <MetricCard
              label="Total Services Affected"
              value={s.totalAffectedFlights + s.totalAffectedTrains}
              delta={`${s.totalAffectedFlights} flights · ${s.totalAffectedTrains} trains`}
              icon={AlertCircle}
              iconBg="#fef2f2"
              iconColor="#dc2626"
              accent="#dc2626"
            />
            <MetricCard
              label="Passengers Affected"
              value={s.totalAffectedPassengers}
              delta={`${s.criticalPassengerCount} priority/special · ${s.totalConnectingJourneys} connections`}
              icon={Users}
              iconBg="#fffbeb"
              iconColor="#d97706"
              accent="#d97706"
            />
            <MetricCard
              label="Crew Impacted"
              value={s.totalAffectedCrew}
              delta={`${impact.affectedCrew.filter((c) => c.dutyViolationRisk).length} duty-limit risk`}
              icon={Plane}
              iconBg="#f5f3ff"
              iconColor="#7c3aed"
              accent="#7c3aed"
            />
            <MetricCard
              label="Assets Evaluated"
              value={s.totalAffectedAssets}
              delta={`${impact.workOrders.length} work order(s)`}
              icon={Train}
              iconBg="#ecfeff"
              iconColor="#0891b2"
              accent="#0891b2"
            />
          </div>

          <div className="grid-2" style={{ gap: 16, marginBottom: 16 }}>
            <Card title={`Affected Services (${impact.affectedServices.length})`}>
              {impact.affectedServices.length === 0 ? (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>No flights or trains affected at this location.</p>
              ) : (
                <div className="data-table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
                  <table className="data-table">
                    <thead>
                      <tr><th>Service</th><th>Type</th><th>Action</th><th>Delay</th><th>Pax</th><th>Conn</th></tr>
                    </thead>
                    <tbody>
                      {impact.affectedServices.map((svc) => {
                        const isFlight = Boolean(svc.flight);
                        const label = svc.flight
                          ? `${svc.flight.flightNumber} (${svc.flight.origin}-${svc.flight.destination})`
                          : svc.train
                          ? `${svc.train.trainNumber} (${svc.train.originStation}-${svc.train.destStation})`
                          : '—';
                        return (
                          <tr key={svc.id}>
                            <td><span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>{label}</span></td>
                            <td><StatusBadge variant={isFlight ? 'primary' : 'info'} dot={false}>{isFlight ? 'Flight' : 'Train'}</StatusBadge></td>
                            <td><StatusBadge variant={svc.serviceAction === 'CANCELLED' ? 'critical' : 'warning'} dot={false}>{svc.serviceAction}</StatusBadge></td>
                            <td className="tabular-nums" style={{ fontSize: 'var(--text-xs)' }}>{svc.estimatedDelayMin}m</td>
                            <td className="tabular-nums" style={{ fontSize: 'var(--text-xs)' }}>{svc.passengersAffected}</td>
                            <td className="tabular-nums" style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{svc.connectionsAtRisk}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Impact Calculation Summary">
              <div>
                {[
                  { label: 'Disruption', value: `${impact.disruption.code} — ${impact.disruption.title}` },
                  { label: 'Overall Severity', value: s.overallImpactSeverity },
                  { label: 'Estimated Duration', value: `${s.estimatedDurationMin} minutes` },
                  { label: 'Unique Passengers Affected', value: `${s.totalAffectedPassengers} (${s.criticalPassengerCount} VIP/Gold/Special)` },
                  { label: 'Connecting Journeys at Risk', value: `${s.totalConnectingJourneys} bookings` },
                  { label: 'Crew Requiring Replacement', value: `${impact.affectedCrew.filter((c) => c.requiresReplacement).length} of ${s.totalAffectedCrew} assigned` },
                  { label: 'Last Analyzed At', value: new Date(s.analyzedAt).toLocaleString('en-GB') },
                ].map((r) => (
                  <div key={r.label} className="info-row">
                    <span className="info-label">{r.label}</span>
                    <span className="info-value">{r.value}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid-2" style={{ gap: 16 }}>
            <Card title={`Crew Duty Impact (${impact.affectedCrew.length})`}>
              {impact.affectedCrew.length === 0 ? (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>No crew assigned to affected services.</p>
              ) : (
                <div className="data-table-wrap" style={{ border: 'none', boxShadow: 'none' }}>
                  <table className="data-table">
                    <thead><tr><th>Crew</th><th>Service</th><th>Duty</th><th>Projected</th><th>Status</th></tr></thead>
                    <tbody>
                      {impact.affectedCrew.slice(0, 10).map((c) => (
                        <tr key={c.id}>
                          <td>
                            <p style={{ fontWeight: 500, fontSize: 'var(--text-xs)' }}>{c.name}</p>
                            <p style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>{c.employeeCode} · {c.role}</p>
                          </td>
                          <td style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>{c.assignedService}</td>
                          <td className="tabular-nums" style={{ fontSize: 'var(--text-xs)' }}>{c.dutyHoursUsed}h / {c.maxDutyHours}h</td>
                          <td className="tabular-nums" style={{ fontSize: 'var(--text-xs)' }}>{c.projectedDutyHours}h</td>
                          <td>
                            {c.dutyViolationRisk ? (
                              <StatusBadge variant="critical" dot={false}>LIMIT VIOLATION</StatusBadge>
                            ) : c.requiresReplacement ? (
                              <StatusBadge variant="warning" dot={false}>REPLACEMENT NEEDED</StatusBadge>
                            ) : (
                              <StatusBadge variant="success" dot={false}>WITHIN LIMIT</StatusBadge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title={`Asset Impact & Suggested Work Orders (${impact.affectedAssets.length})`}>
              {impact.affectedAssets.length === 0 ? (
                <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>No assets directly affected.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {impact.affectedAssets.slice(0, 6).map((a) => (
                    <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                      <div>
                        <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>{a.code} · {a.type}</p>
                        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{a.location} · Health {a.healthScore}%</p>
                      </div>
                      <StatusBadge status={a.status}>{a.status}</StatusBadge>
                    </div>
                  ))}
                  {impact.workOrders.length > 0 && (
                    <div style={{ marginTop: 6, padding: '8px 12px', background: 'var(--color-warning-bg)', border: '1px solid #fde68a', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)', color: 'var(--color-warning-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <ShieldAlert size={14} />
                      <span>{impact.workOrders.length} work order(s) linked (including suggested DRAFT orders awaiting approval).</span>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>

          <DigitalTwinPanel
            disruptionId={selectedId}
            flights={impact.affectedServices
              .filter((svc) => Boolean(svc.flight))
              .map((svc) => ({ id: svc.flight!.id, flightNumber: svc.flight!.flightNumber }))}
          />
          <RippleMapPanel disruptionId={selectedId} />
        </>
      )}
    </>
  );
}
