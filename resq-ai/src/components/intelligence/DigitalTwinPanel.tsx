import { useEffect, useState } from 'react';
import { Play, Pause, Sliders } from 'lucide-react';
import { Button, Card, StatusBadge } from '../ui';
import { api, type DigitalTwinResult } from '../../services/api';

const PRESET_DURATIONS = [
  { label: 'Current / 1h', mins: 60 },
  { label: 'Storm 2h', mins: 120 },
  { label: 'Storm 4h', mins: 240 },
  { label: 'Storm 6h', mins: 360 },
];

export default function DigitalTwinPanel({
  disruptionId,
  flights,
}: {
  disruptionId: string;
  flights: Array<{ id: string; flightNumber: string }>;
}) {
  const [durationMin, setDurationMin] = useState(120);
  const [cancelFlightId, setCancelFlightId] = useState('');
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<DigitalTwinResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!disruptionId) return;
    setLoading(true);
    api.simulateDigitalTwin(disruptionId, {
      durationMin,
      cancelFlightId: cancelFlightId || undefined,
    })
      .then((res) => setResult(res.data))
      .catch(() => setResult(null))
      .finally(() => setLoading(false));
  }, [disruptionId, durationMin, cancelFlightId]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setDurationMin((prev) => {
        if (prev >= 360) {
          setPlaying(false);
          return 360;
        }
        return prev + 60;
      });
    }, 1200);
    return () => clearInterval(id);
  }, [playing]);

  return (
    <Card
      title="Digital Twin What-If Simulator (Read-Only Future Projection)"
      style={{ marginTop: 16 }}
      headerAction={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <StatusBadge variant="sim" dot={false}>SIMULATED FUTURE · NO DB MUTATION</StatusBadge>
          <Button
            variant="secondary"
            size="sm"
            icon={playing ? <Pause size={13} /> : <Play size={13} />}
            onClick={() => {
              if (!playing && durationMin >= 360) setDurationMin(60);
              setPlaying((p) => !p);
            }}
          >
            {playing ? 'Pause 6h' : 'Play Next 6h'}
          </Button>
        </div>
      }
    >
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--text-xs)', marginBottom: 4 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
              <Sliders size={13} /> Simulated Duration: {(durationMin / 60).toFixed(1)}h ({durationMin} min)
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              {PRESET_DURATIONS.map((p) => (
                <button
                  key={p.mins}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setDurationMin(p.mins);
                  }}
                  style={{
                    padding: '2px 8px',
                    fontSize: '0.68rem',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--color-border-strong)',
                    background: durationMin === p.mins ? 'var(--color-primary)' : 'var(--color-surface-alt)',
                    color: durationMin === p.mins ? '#fff' : 'var(--color-text-primary)',
                    cursor: 'pointer',
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <input
            type="range"
            min={60}
            max={360}
            step={30}
            value={durationMin}
            onChange={(e) => {
              setPlaying(false);
              setDurationMin(Number(e.target.value));
            }}
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.68rem', color: 'var(--color-text-secondary)', marginBottom: 4 }}>
            What-If Cancel Flight:
          </label>
          <select
            value={cancelFlightId}
            onChange={(e) => setCancelFlightId(e.target.value)}
            style={{ padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)' }}
          >
            <option value="">None (Current Services)</option>
            {flights.map((f) => (
              <option key={f.id} value={f.id}>Cancel {f.flightNumber}</option>
            ))}
          </select>
        </div>
      </div>

      {loading && !result ? (
        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>Recalculating Digital Twin projection…</p>
      ) : result ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 14 }}>
            <div style={{ padding: 10, background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Est. Avg Delay</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{result.metrics.estimatedDelayMinutes} min</div>
            </div>
            <div style={{ padding: 10, background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Services Impacted</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{result.metrics.affectedServicesCount}</div>
            </div>
            <div style={{ padding: 10, background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Pax Impacted</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{result.metrics.affectedPassengersCount}</div>
            </div>
            <div style={{ padding: 10, background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Conn. Failures</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--color-critical)' }}>{result.metrics.connectionFailuresCount}</div>
            </div>
            <div style={{ padding: 10, background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Recovery Time</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{result.metrics.estimatedRecoveryTimeMin} min</div>
            </div>
            <div style={{ padding: 10, background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)' }}>
              <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Est. Cost</div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>₹ {result.metrics.estimatedTotalCost.toLocaleString('en-IN')}</div>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th>Validation</th>
                  <th>Recovery Time</th>
                  <th>Pax Recovered / Left</th>
                  <th>Conn. %</th>
                  <th>Est. Cost</th>
                </tr>
              </thead>
              <tbody>
                {result.strategies.map((st) => (
                  <tr key={st.strategyType}>
                    <td style={{ fontWeight: 600 }}>{st.strategyType}</td>
                    <td>
                      <StatusBadge variant={st.validationStatus === 'VALID' ? 'success' : st.validationStatus === 'WARNING' ? 'warning' : 'critical'} dot={false}>
                        {st.validationStatus}
                      </StatusBadge>
                    </td>
                    <td>{st.estimatedRecoveryTimeMin} min</td>
                    <td>{st.passengersRecoveredCount} / {st.passengersRemainingCount}</td>
                    <td>{Math.round(st.connectionSuccessRate)}%</td>
                    <td>₹ {st.estimatedCost.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ marginTop: 8, fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
            {result.readOnlyNotice}
          </p>
        </>
      ) : null}
    </Card>
  );
}
