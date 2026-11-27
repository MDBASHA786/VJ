import { useEffect, useState } from 'react';
import { Card, StatusBadge } from '../ui';
import { api, type PlanIntelligenceData } from '../../services/api';

export default function WarRoomPanel({ planId }: { planId: string }) {
  const [intel, setIntel] = useState<PlanIntelligenceData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!planId) return;
    setLoading(true);
    api.getPlanIntelligence(planId)
      .then((res) => setIntel(res.data))
      .catch(() => setIntel(null))
      .finally(() => setLoading(false));
  }, [planId]);

  if (loading) {
    return <Card title="AI War Room & Judge Debate"><p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>Loading multi-perspective evaluation…</p></Card>;
  }
  if (!intel) return null;

  const { warRoom, costTicker, options } = intel;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }}>
      {/* Part 3: AI War Room */}
      <Card
        title={`AI War Room & Agent Debate — ${intel.planCode}`}
        headerAction={
          <StatusBadge variant="ai" dot={false}>
            Advisory Only · Controller Approval Mandatory
          </StatusBadge>
        }
      >
        <div className="grid-3" style={{ gap: 12, marginBottom: 14 }}>
          <div style={{ padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#0369a1', marginBottom: 4 }}>COST SAVER AGENT</div>
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: 4 }}>{warRoom.costSaver.recommendedLabel}</div>
            <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{warRoom.costSaver.argument}</p>
          </div>
          <div style={{ padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#7c3aed', marginBottom: 4 }}>PASSENGER EXPERIENCE AGENT</div>
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: 4 }}>{warRoom.passengerExperience.recommendedLabel}</div>
            <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{warRoom.passengerExperience.argument}</p>
          </div>
          <div style={{ padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#15803d', marginBottom: 4 }}>SAFETY &amp; REGULATION AGENT</div>
            <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: 4 }}>{warRoom.safetyRegulation.recommendedLabel}</div>
            <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{warRoom.safetyRegulation.argument}</p>
          </div>
        </div>

        <div style={{ padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-primary)', background: 'var(--color-primary-light)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--color-primary)' }}>
              JUDGE AGENT RECOMMENDATION: {warRoom.judge.recommendedLabel}
            </span>
            <StatusBadge variant="info" dot={false}>BLOCKED Options Never Win</StatusBadge>
          </div>
          <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-primary)' }}>{warRoom.judge.rationale}</p>
          {warRoom.judge.disagreements.length > 0 && (
            <div style={{ marginTop: 6, fontSize: '0.7rem', color: 'var(--color-text-secondary)' }}>
              <strong>Disagreements Identified:</strong> {warRoom.judge.disagreements.join(' ')}
            </div>
          )}
          {warRoom.judge.whyOthersNotSelected.length > 0 && (
            <div style={{ marginTop: 6, fontSize: '0.7rem', color: 'var(--color-text-secondary)' }}>
              <strong>Other Options:</strong>{' '}
              {warRoom.judge.whyOthersNotSelected.map((w) => `${w.label} (${w.status}: ${w.reason})`).join(' · ')}
            </div>
          )}
        </div>
      </Card>

      {/* Parts 4, 5, 8: Fairness Meter, Explainable Confidence, Carbon & Cost Ticker */}
      <div className="grid-2" style={{ gap: 16 }}>
        <Card title="Passenger Fairness &amp; Carbon Comparison">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {options.map((opt) => (
              <div key={opt.id} style={{ padding: 10, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>{opt.label}</span>
                  <StatusBadge variant={opt.fairness.score >= 70 ? 'success' : opt.fairness.score >= 45 ? 'warning' : 'critical'} dot={false}>
                    Fairness: {opt.fairness.score}/100
                  </StatusBadge>
                </div>
                <div style={{ height: 6, background: 'var(--color-border)', borderRadius: 99, overflow: 'hidden', marginBottom: 6 }}>
                  <div style={{ height: '100%', width: `${opt.fairness.score}%`, background: opt.fairness.score >= 70 ? '#16a34a' : opt.fairness.score >= 45 ? '#d97706' : '#dc2626' }} />
                </div>
                <p style={{ margin: 0, fontSize: '0.7rem', color: 'var(--color-text-secondary)' }}>{opt.fairness.explanation}</p>
                <div style={{ marginTop: 6, fontSize: '0.68rem', color: 'var(--color-text-muted)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <span>Est. CO2: <strong>{opt.carbon.estimatedCo2Kg.toLocaleString()} kg</strong> ({opt.carbon.co2DeltaKg <= 0 ? `${opt.carbon.co2DeltaKg} kg vs flight` : `+${opt.carbon.co2DeltaKg} kg`})</span>
                  <span>Freshness: {Math.round(opt.confidenceBreakdown.dataFreshness * 100)}% · Slack: {Math.round(opt.confidenceBreakdown.constraintSlack * 100)}% · Weather: {Math.round(opt.confidenceBreakdown.weatherCertainty * 100)}%</span>
                </div>
                <div style={{ marginTop: 4, fontSize: '0.66rem', color: 'var(--color-ai-text)' }}>
                  Sensitivity: {opt.confidenceBreakdown.sensitivityNote}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Estimated Disruption Cost Ticker (Simulated)">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="info-row"><span className="info-label">Delay Cost</span><span className="info-value">₹ {costTicker.delayCost.toLocaleString('en-IN')}</span></div>
            <div className="info-row"><span className="info-label">Passenger Care &amp; Assistance</span><span className="info-value">₹ {costTicker.passengerAssistanceCost.toLocaleString('en-IN')}</span></div>
            <div className="info-row"><span className="info-label">Rebooking Cost</span><span className="info-value">₹ {costTicker.rebookingCost.toLocaleString('en-IN')}</span></div>
            <div className="info-row"><span className="info-label">Operational Recovery Cost</span><span className="info-value">₹ {costTicker.operationalRecoveryCost.toLocaleString('en-IN')}</span></div>
            <div className="info-row" style={{ borderTop: '2px solid var(--color-border-strong)', paddingTop: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Estimated Total Cost</span>
              <span style={{ fontWeight: 700, fontSize: 'var(--text-base)', color: 'var(--color-critical)' }}>
                ₹ {costTicker.totalEstimatedCost.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
          <p style={{ marginTop: 10, fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
            {costTicker.assumption}
          </p>
        </Card>
      </div>
    </div>
  );
}
