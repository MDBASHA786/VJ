import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Presentation, ChevronDown, ChevronUp, Play, Zap, ArrowRight, X } from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import {
  api,
  type DemoScenarioDefinition,
  type DemoScenarioKey,
  type PreparedDemoScenarioResult,
} from '../../services/api';

interface DemoModeBarProps {
  active: boolean;
  onExit: () => void;
}

const DEMO_STEPS = [
  {
    step: 1,
    title: 'Problem & Situation',
    route: '/command-center',
    module: 'Operations Command Center',
    summary: 'Show live KPIs, active disruptions, flights/trains at risk, and asset availability.',
  },
  {
    step: 2,
    title: 'Disruption Detection',
    route: '/disruptions',
    module: 'Disruption Management',
    summary: 'Inspect the prepared demo disruption, root asset, severity, and event timeline.',
  },
  {
    step: 3,
    title: 'Cascading Impact',
    route: '/network-impact',
    module: 'Network Impact Analysis',
    summary: 'Review deterministic affected flights, trains, passenger connections, and crew FDTL risks.',
  },
  {
    step: 4,
    title: '6-Agent AI Intelligence',
    route: '/agent-activity',
    module: 'AI Agent Activity Center',
    summary: 'Run the 6-agent pipeline and show AI advisory vs deterministic validation handoffs.',
  },
  {
    step: 5,
    title: 'Strategy Comparison',
    route: '/recovery-planning',
    module: 'Recovery Planning',
    summary: 'Compare recovery options side-by-side (VALID / WARNING / BLOCKED, cost, delay, passengers).',
  },
  {
    step: 6,
    title: 'Human Approval & Execution',
    route: '/approval-workspace',
    module: 'Controller Approval Workspace',
    summary: 'Human controller approves a valid option (with rationale) and executes atomically.',
  },
  {
    step: 7,
    title: 'Passenger Notifications & Replanning',
    route: '/passengers',
    module: 'Passenger Management',
    summary: 'Generate & dispatch passenger notifications, then inject drift (Scenario C) for V2 replanning.',
  },
];

export default function DemoModeBar({ active, onExit }: DemoModeBarProps) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(true);
  const [scenarios, setScenarios] = useState<DemoScenarioDefinition[]>([]);
  const [selectedKey, setSelectedKey] = useState<DemoScenarioKey>('SCENARIO_A_WEATHER');
  const [prepared, setPrepared] = useState<PreparedDemoScenarioResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    api.getDemoScenarios()
      .then((res) => setScenarios(res.data))
      .catch(() => {});
  }, [active]);

  if (!active) return null;

  const currentScenario = scenarios.find((s) => s.key === selectedKey);

  const handlePrepare = async () => {
    try {
      setBusy(true);
      setError(null);
      setFeedback(null);
      const res = await api.prepareDemoScenario(selectedKey);
      setPrepared(res.data);
      setFeedback(
        `${res.data.scenario.code} ready (${res.data.disruption.severity} · ${res.data.impactSummary.totalAffectedFlights + res.data.impactSummary.totalAffectedTrains} services, ${res.data.impactSummary.totalAffectedPassengers} passengers impacted)${res.data.latestPlanCode ? ` · Plan ${res.data.latestPlanCode} (${res.data.latestPlanStatus})` : ''}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare demo scenario');
    } finally {
      setBusy(false);
    }
  };

  const handleInjectDrift = async () => {
    if (!prepared?.disruption.id) return;
    try {
      setBusy(true);
      setError(null);
      const res = await api.simulateDemoDrift(prepared.disruption.id);
      setFeedback(
        `Operational drift injected on ${res.data.disruption.code}: duration ${res.data.previousDurationMin}m → ${res.data.newDurationMin}m, severity ${res.data.previousSeverity} → ${res.data.newSeverity}. Run Monitoring or Dynamic Replan next.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inject operational drift');
    } finally {
      setBusy(false);
    }
  };

  const handleGoStep = (stepNum: number, route: string) => {
    setCurrentStep(stepNum);
    navigate(route);
  };

  return (
    <div
      style={{
        background: 'var(--color-surface)',
        borderBottom: '2px solid var(--color-primary)',
        padding: '10px 24px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
      }}
    >
      {/* Top compact bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <StatusBadge variant="ai" dot={false}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Presentation size={12} /> DEMO MODE · SIMULATED DATA
            </span>
          </StatusBadge>
          <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
            Hackathon Live Showcase Guide
          </span>
          {prepared && (
            <StatusBadge variant="info" dot={false}>
              Active: {prepared.disruption.code} ({prepared.disruption.location})
            </StatusBadge>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button
            variant="secondary"
            size="sm"
            icon={expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Collapse Guide' : 'Expand Guide'}
          </Button>
          <Button variant="ghost" size="sm" icon={<X size={13} />} onClick={onExit}>
            Exit Demo Mode
          </Button>
        </div>
      </div>

      {/* Expandable guided walkthrough */}
      {expanded && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <label style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
              Recommended Scenario:
            </label>
            <select
              value={selectedKey}
              onChange={(e) => {
                setSelectedKey(e.target.value as DemoScenarioKey);
                setFeedback(null);
              }}
              style={{
                padding: '6px 10px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border-strong)',
                background: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
                fontSize: 'var(--text-xs)',
                minWidth: 300,
              }}
            >
              <option value="SCENARIO_A_WEATHER">Scenario A: Severe Weather Disruption (BOM Hub · End-to-End)</option>
              <option value="SCENARIO_B_RUNWAY">Scenario B: Airport Runway Closure (DEL 28L · Constraints)</option>
              <option value="SCENARIO_C_DYNAMIC">Scenario C: Dynamic Disruption Change (Pune · V1 → Drift → V2)</option>
            </select>

            <Button variant="primary" size="sm" icon={<Play size={13} />} onClick={handlePrepare} disabled={busy}>
              {busy ? 'Preparing...' : 'Prepare Scenario'}
            </Button>

            {prepared && selectedKey === 'SCENARIO_C_DYNAMIC' && (
              <Button variant="secondary" size="sm" icon={<Zap size={13} />} onClick={handleInjectDrift} disabled={busy}>
                Inject Operational Drift (+90m / Escalate)
              </Button>
            )}
          </div>

          {currentScenario && (
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 10 }}>
              <strong>Demonstrates:</strong> {currentScenario.highlights.join(' → ')}
            </p>
          )}

          {error && (
            <div style={{ marginBottom: 8, padding: '6px 10px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
              {error}
            </div>
          )}
          {feedback && (
            <div style={{ marginBottom: 8, padding: '6px 10px', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
              {feedback}
            </div>
          )}

          {/* 7-Stage Stepper */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
            {DEMO_STEPS.map((s) => {
              const isActive = currentStep === s.step;
              return (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => handleGoStep(s.step, s.route)}
                  style={{
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-md)',
                    border: `1px solid ${isActive ? 'var(--color-primary)' : 'var(--color-border)'}`,
                    background: isActive ? 'var(--color-primary-light)' : 'var(--color-surface-alt)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                      STAGE {s.step}
                    </span>
                    <ArrowRight size={11} color="var(--color-text-muted)" />
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                    {s.title}
                  </div>
                  <div style={{ fontSize: '0.67rem', color: 'var(--color-text-secondary)', lineHeight: 1.35 }}>
                    {s.summary}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
