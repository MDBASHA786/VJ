import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GitBranch, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { PageHeader, SimBanner, Card, StatusBadge, Button } from '../../components/ui';
import WarRoomPanel from '../../components/intelligence/WarRoomPanel';
import {
  api,
  type DisruptionRecord,
  type ImpactAnalysisResult,
  type RecoveryPlanComparison,
  type RecoveryPlanSummary,
} from '../../services/api';

function formatConstraintItem(c: unknown): string {
  if (typeof c === 'string') return c;
  if (typeof c === 'object' && c !== null && 'rule' in c) {
    const obj = c as { rule: unknown; passed?: unknown };
    return obj.passed === true ? `${String(obj.rule)} (Passed)` : String(obj.rule);
  }
  return JSON.stringify(c);
}

export default function RecoveryPlanningPage() {
  const navigate = useNavigate();
  const [disruptions, setDisruptions] = useState<DisruptionRecord[]>([]);
  const [selectedDisruptionId, setSelectedDisruptionId] = useState<string>('');
  const [impact, setImpact] = useState<ImpactAnalysisResult | null>(null);
  const [plans, setPlans] = useState<RecoveryPlanSummary[]>([]);
  const [comparison, setComparison] = useState<RecoveryPlanComparison | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadDisruptionContext = useCallback(async (disruptionId: string) => {
    if (!disruptionId) return;
    setError(null);
    const [impactRes, plansRes] = await Promise.all([
      api.getDisruptionImpact(disruptionId).catch(() => null),
      api.getDisruptionRecoveryPlans(disruptionId),
    ]);
    setImpact(impactRes?.data ?? null);
    setPlans(plansRes.data);
    if (plansRes.data.length > 0) {
      const compRes = await api.compareRecoveryPlan(plansRes.data[0].id);
      setComparison(compRes.data);
    } else {
      setComparison(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const res = await api.getDisruptions();
        setDisruptions(res.data);
        if (res.data.length > 0) {
          const firstId = res.data[0].id;
          setSelectedDisruptionId(firstId);
          await loadDisruptionContext(firstId);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load recovery planning data');
      } finally {
        setLoading(false);
      }
    })();
  }, [loadDisruptionContext]);

  const handleSelectDisruption = async (id: string) => {
    setSelectedDisruptionId(id);
    setFeedback(null);
    await loadDisruptionContext(id);
  };

  const handleGeneratePlan = async () => {
    if (!selectedDisruptionId) return;
    try {
      setBusy(true);
      setError(null);
      const res = await api.orchestrateDisruption(selectedDisruptionId);
      setFeedback(`Generated recovery plan ${res.data.recoveryPlan.code} via 6-agent pipeline.`);
      await loadDisruptionContext(selectedDisruptionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate recovery plan');
    } finally {
      setBusy(false);
    }
  };

  const handleRevalidate = async () => {
    if (!comparison) return;
    try {
      setBusy(true);
      setError(null);
      const res = await api.revalidateRecoveryPlan(comparison.plan.id);
      setComparison(res.data);
      setFeedback(`Business-rule validation re-run for ${comparison.plan.code}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to re-validate recovery plan');
    } finally {
      setBusy(false);
    }
  };

  const handleResimulate = async () => {
    if (!comparison) return;
    try {
      setBusy(true);
      setError(null);
      const res = await api.resimulateRecoveryPlan(comparison.plan.id);
      setComparison(res.data);
      setFeedback(`Deterministic recovery simulation re-run for ${comparison.plan.code}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to re-simulate recovery plan');
    } finally {
      setBusy(false);
    }
  };

  const handleDynamicReplanCheck = async () => {
    if (!selectedDisruptionId) return;
    try {
      setBusy(true);
      setError(null);
      const res = await api.checkDynamicReplan(selectedDisruptionId);
      setFeedback(
        res.data.replanNeeded
          ? `Dynamic Replan Recommended: ${res.data.replanReason}`
          : `Dynamic Replanning Check: ${res.data.replanReason}`
      );
      await loadDisruptionContext(selectedDisruptionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed dynamic replan check');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SimBanner />
      <PageHeader
        title="Recovery Planning"
        subtitle="AI-generated recovery options with deterministic simulation metrics and business-rule validation."
        badge={<StatusBadge variant="ai" dot={false}>AI Advisory · Deterministic Validation</StatusBadge>}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={handleDynamicReplanCheck}
              disabled={busy || !selectedDisruptionId}
            >
              Check Replan
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Play size={14} />}
              onClick={handleGeneratePlan}
              disabled={busy || !selectedDisruptionId}
            >
              {busy ? 'Working...' : 'Generate Recovery Plan'}
            </Button>
          </div>
        }
      />

      <div
        style={{
          marginBottom: 16,
          padding: '10px 14px',
          background: 'var(--color-ai-bg)',
          border: '1px solid #ddd6fe',
          borderRadius: 'var(--radius-md)',
          fontSize: 'var(--text-xs)',
          color: 'var(--color-ai-text)',
          fontWeight: 500,
        }}
      >
        🤖 &nbsp;AI ADVISORY — Recovery options are generated from live database records, validated deterministically, and require human Controller Approval before execution.
      </div>

      {error && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          Recovery Planning Error: {error}
        </div>
      )}
      {feedback && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          {feedback}
        </div>
      )}

      {comparison?.plan && (comparison.plan.status === 'EXPIRED' || comparison.plan.replanNeeded) && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          ⚠ {comparison.plan.status === 'EXPIRED' ? 'EXPIRED PLAN' : 'REPLANNING RECOMMENDED'}: {comparison.plan.replanReason ?? 'Operational conditions changed since this plan was generated.'}
        </div>
      )}

      {/* Active Disruption & Completed Impact Summary */}
      <Card title="Active Disruption & Impact Summary" style={{ marginBottom: 16 }}>
        {loading ? (
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>Loading...</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                value={selectedDisruptionId}
                onChange={(e) => void handleSelectDisruption(e.target.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border-strong)',
                  background: 'var(--color-surface)',
                  color: 'var(--color-text-primary)',
                  fontSize: 'var(--text-sm)',
                  minWidth: 320,
                }}
              >
                {disruptions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} – {d.title} ({d.severity} · {d.status})
                  </option>
                ))}
              </select>

              {plans.length > 0 && (
                <select
                  value={comparison?.plan.id ?? ''}
                  onChange={async (e) => {
                    const res = await api.compareRecoveryPlan(e.target.value);
                    setComparison(res.data);
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border-strong)',
                    background: 'var(--color-surface)',
                    color: 'var(--color-text-primary)',
                    fontSize: 'var(--text-sm)',
                  }}
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} (v{p.version} · {p.status})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {impact && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                <div style={{ background: 'var(--color-surface-alt)', padding: '8px 12px', borderRadius: 'var(--radius-md)' }}>
                  <p style={{ fontSize: '0.65rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Affected Services</p>
                  <p style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>
                    {impact.summary.totalAffectedFlights + impact.summary.totalAffectedTrains}
                  </p>
                </div>
                <div style={{ background: 'var(--color-surface-alt)', padding: '8px 12px', borderRadius: 'var(--radius-md)' }}>
                  <p style={{ fontSize: '0.65rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Affected Passengers</p>
                  <p style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{impact.summary.totalAffectedPassengers}</p>
                </div>
                <div style={{ background: 'var(--color-surface-alt)', padding: '8px 12px', borderRadius: 'var(--radius-md)' }}>
                  <p style={{ fontSize: '0.65rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Connections at Risk</p>
                  <p style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{impact.summary.totalConnectingJourneys}</p>
                </div>
                <div style={{ background: 'var(--color-surface-alt)', padding: '8px 12px', borderRadius: 'var(--radius-md)' }}>
                  <p style={{ fontSize: '0.65rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Crew Impacted</p>
                  <p style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{impact.summary.totalAffectedCrew}</p>
                </div>
                <div style={{ background: 'var(--color-surface-alt)', padding: '8px 12px', borderRadius: 'var(--radius-md)' }}>
                  <p style={{ fontSize: '0.65rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Est. Duration</p>
                  <p style={{ fontSize: 'var(--text-base)', fontWeight: 700 }}>{impact.summary.estimatedDurationMin} min</p>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Dynamic Replanning Alert */}
      {comparison?.plan.replanNeeded && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          ⚠ Dynamic Replanning Recommended: {comparison.plan.replanReason}
        </div>
      )}

      {/* Recommendation Banner */}
      {comparison && (
        <Card
          title={`Recommendation Summary – ${comparison.plan.code}`}
          style={{ marginBottom: 16 }}
          headerAction={
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="secondary" size="sm" icon={<ShieldCheck size={14} />} onClick={handleRevalidate} disabled={busy}>
                Re-validate Rules
              </Button>
              <Button variant="secondary" size="sm" icon={<GitBranch size={14} />} onClick={handleResimulate} disabled={busy}>
                Re-simulate Metrics
              </Button>
            </div>
          }
        >
          {comparison.noValidStrategyMessage ? (
            <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
              {comparison.noValidStrategyMessage}
            </div>
          ) : (
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-primary)', fontWeight: 500 }}>
              {comparison.plan.recommendationSummary}
            </p>
          )}
        </Card>
      )}

      {/* Side-by-Side Strategy Comparison Matrix */}
      {comparison && comparison.options.length > 0 && (
        <Card title="Strategy Comparison Matrix (Deterministic Simulation Metrics)" style={{ marginBottom: 16 }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th>Validation</th>
                  <th>Est. Recovery</th>
                  <th>Services</th>
                  <th>Pax Recovered / Remaining</th>
                  <th>Conn. Feasibility</th>
                  <th>Est. Cost</th>
                  <th>Constraints / Warnings</th>
                </tr>
              </thead>
              <tbody>
                {comparison.options.map((opt) => (
                  <tr key={`cmp-${opt.id}`}>
                    <td style={{ fontWeight: 600 }}>
                      {opt.label}
                      {opt.isRecommended && (
                        <span style={{ marginLeft: 6, fontSize: '0.68rem', color: 'var(--color-primary)', fontWeight: 700 }}>
                          ★ Recommended
                        </span>
                      )}
                    </td>
                    <td>
                      <StatusBadge
                        variant={opt.validationStatus === 'VALID' ? 'success' : opt.validationStatus === 'WARNING' ? 'warning' : 'critical'}
                        dot={false}
                      >
                        {opt.validationStatus}
                      </StatusBadge>
                    </td>
                    <td>{opt.estimatedRecoveryTimeMin} min (+{opt.expectedDelayMinutes}m delay)</td>
                    <td>{opt.servicesRecoveredCount}</td>
                    <td>{opt.passengersRecoveredCount} / {opt.passengersRemainingCount}</td>
                    <td>{Math.round(opt.connectionSuccessRate)}%</td>
                    <td>₹ {opt.estimatedCost.toLocaleString('en-IN')}</td>
                    <td style={{ fontSize: 'var(--text-xs)', color: opt.constraints.length > 0 ? 'var(--color-warning-text)' : 'var(--color-text-muted)' }}>
                      {opt.constraints.length > 0 ? opt.constraints.map(formatConstraintItem).join('; ') : 'None (all rules passed)'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Side-by-Side Recovery Option Comparison */}
      {!comparison ? (
        <Card title="Recovery Options">
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
            No recovery plan generated for this disruption yet. Click &quot;Generate Recovery Plan&quot; to run the 6-agent pipeline.
          </p>
        </Card>
      ) : (
        <div className="grid-2" style={{ gap: 16 }}>
          {comparison.options.map((opt) => (
            <Card
              key={opt.id}
              title={`${opt.label}${opt.isRecommended ? ' ★ Recommended' : ''}`}
              headerAction={
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <StatusBadge
                    variant={
                      opt.validationStatus === 'VALID'
                        ? 'success'
                        : opt.validationStatus === 'WARNING'
                        ? 'warning'
                        : 'critical'
                    }
                    dot={false}
                  >
                    {opt.validationStatus}
                  </StatusBadge>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-ai-text)', fontWeight: 600 }}>
                    Confidence: {Math.round(opt.confidenceScore * 100)}%
                  </span>
                </div>
              }
            >
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', marginBottom: 12 }}>
                {opt.summary}
              </p>

              {/* Confidence bar */}
              <div style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                    Confidence Score (Rule & Data Quality)
                  </span>
                  <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{Math.round(opt.confidenceScore * 100)}%</span>
                </div>
                <div style={{ height: 6, background: 'var(--color-surface-alt)', borderRadius: 99, overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.round(opt.confidenceScore * 100)}%`,
                      background:
                        opt.validationStatus === 'BLOCKED'
                          ? 'var(--color-critical)'
                          : opt.confidenceScore > 0.75
                          ? 'var(--color-success)'
                          : 'var(--color-warning)',
                      borderRadius: 99,
                    }}
                  />
                </div>
              </div>

              {/* Calculated Simulation Metrics */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
                {[
                  { label: 'Est. Cost (Calculated)', value: `₹ ${opt.estimatedCost.toLocaleString('en-IN')}` },
                  { label: 'Avg Delay / Recovery', value: `${opt.expectedDelayMinutes}m / ${opt.estimatedRecoveryTimeMin}m` },
                  { label: 'Pax Recovered', value: `${opt.passengersRecoveredCount} / ${opt.passengersAffectedCount}` },
                  { label: 'Pax Remaining', value: `${opt.passengersRemainingCount} · Conn: ${opt.connectionSuccessRate}%` },
                  { label: 'Crew Impact', value: opt.crewImpactSummary },
                  { label: 'Asset Status', value: opt.assetAvailabilitySummary },
                ].map((m) => (
                  <div key={m.label} style={{ background: 'var(--color-surface-alt)', borderRadius: 'var(--radius-md)', padding: '8px 10px' }}>
                    <p style={{ fontSize: '0.65rem', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 2 }}>
                      {m.label}
                    </p>
                    <p style={{ fontSize: 'var(--text-xs)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{m.value}</p>
                  </div>
                ))}
              </div>

              {/* Constraints */}
              {opt.constraints.length > 0 && (
                <div style={{ marginBottom: 12, padding: '8px 10px', borderRadius: 'var(--radius-md)', background: 'var(--color-surface-alt)' }}>
                  <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-warning-text)', marginBottom: 4 }}>
                    Operational Constraints ({opt.validationStatus})
                  </p>
                  {opt.constraints.map((c, idx) => {
                    const text = formatConstraintItem(c);
                    return (
                      <p key={`${idx}-${text}`} style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 2 }}>
                        • {text}
                      </p>
                    );
                  })}
                </div>
              )}

              {/* Pros / Cons */}
              <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
                <div>
                  <p style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-success-text)', marginBottom: 6 }}>✓ Advantages</p>
                  {opt.advantages.map((a) => (
                    <p key={a} style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 3 }}>• {a}</p>
                  ))}
                </div>
                <div>
                  <p style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-critical-text)', marginBottom: 6 }}>✗ Disadvantages</p>
                  {opt.disadvantages.map((d) => (
                    <p key={d} style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 3 }}>• {d}</p>
                  ))}
                </div>
              </div>

              {/* AI Explanation */}
              {opt.aiExplanation && (
                <div style={{ marginBottom: 14, padding: '8px 10px', borderRadius: 'var(--radius-md)', background: 'var(--color-ai-bg)', border: '1px solid #ddd6fe' }}>
                  <p style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--color-ai-text)', marginBottom: 2 }}>AI Advisory Explanation</p>
                  <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-ai-text)' }}>{opt.aiExplanation}</p>
                </div>
              )}

              <Button
                variant={opt.isExecutable ? 'primary' : 'secondary'}
                size="sm"
                style={{ width: '100%' }}
                disabled={!opt.isExecutable}
                onClick={() => navigate('/approval-workspace')}
              >
                {opt.isExecutable ? 'Review in Controller Approval Workspace →' : 'Blocked – Cannot Execute'}
              </Button>
            </Card>
          ))}
        </div>
      )}

      {comparison && <WarRoomPanel planId={comparison.plan.id} />}
    </>
  );
}
