import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, CheckCircle, Loader2, Circle, AlertTriangle, Play, RefreshCw } from 'lucide-react';
import { PageHeader, SimBanner, Card, StatusBadge, Button } from '../../components/ui';
import { api, type AgentRunRecord, type DisruptionRecord, type OperationalChangeRecord } from '../../services/api';

const AGENT_PIPELINE: Array<{
  key: string;
  label: string;
  defaultNext: string;
  trigger: string;
  dataAnalyzed: string;
  validationRules: string;
}> = [
  {
    key: 'DisruptionDetection',
    label: 'Disruption Detection Agent',
    defaultNext: 'ImpactAnalysis, InfrastructureTriage',
    trigger: 'New disruption simulated or detected in network',
    dataAnalyzed: 'Disruption category, severity, location, root asset telemetry',
    validationRules: 'Deterministic severity & category classification rules',
  },
  {
    key: 'ImpactAnalysis',
    label: 'Network Impact Analysis Agent',
    defaultNext: 'RecoveryPlanning, PassengerExperience',
    trigger: 'Handoff from Disruption Detection',
    dataAnalyzed: 'Scheduled flights, trains, passenger PNRs, connecting journeys, crew rosters',
    validationRules: 'Deterministic MCT (45m flight / 60m rail) & FDTL 12h duty rules',
  },
  {
    key: 'InfrastructureTriage',
    label: 'Infrastructure Triage Agent',
    defaultNext: 'RecoveryPlanning',
    trigger: 'Root asset fault or hub infrastructure constraint',
    dataAnalyzed: 'Asset health scores, open maintenance work orders, spare fleet',
    validationRules: 'Asset operational readiness & draft work-order gate (no auto-dispatch)',
  },
  {
    key: 'RecoveryPlanning',
    label: 'Recovery Planning Agent',
    defaultNext: 'PassengerExperience',
    trigger: 'Completed network impact & infrastructure triage',
    dataAnalyzed: 'Available spare aircraft/trainsets, standby crew, alternative routes',
    validationRules: 'Deterministic VALID / WARNING / BLOCKED business-rule engine',
  },
  {
    key: 'PassengerExperience',
    label: 'Passenger Experience Agent',
    defaultNext: 'ControllerApprovalWorkspace',
    trigger: 'Recovery options generated',
    dataAnalyzed: 'VIP/Gold/Silver tiers, special assistance needs, connection risks',
    validationRules: 'Notification gate: blocked until controller approves & executes plan',
  },
  {
    key: 'DynamicReplanning',
    label: 'Dynamic Replanning Agent',
    defaultNext: 'ImpactAnalysis (if replan needed)',
    trigger: 'Monitoring cycle or drift check detects state change',
    dataAnalyzed: 'Current DB snapshot vs stored RecoveryPlan snapshotJson',
    validationRules: 'Deduplicated OperationalChange check; V1 EXPIRED → V2 PENDING_APPROVAL',
  },
];

const STATUS_ICON: Record<string, React.ReactNode> = {
  COMPLETED: <CheckCircle size={18} color="var(--color-success)" />,
  ACTIVE: <Loader2 size={18} color="var(--color-primary)" style={{ animation: 'spin 1s linear infinite' }} />,
  FAILED: <AlertTriangle size={18} color="var(--color-critical)" />,
  IDLE: <Circle size={18} color="var(--color-text-muted)" />,
};

function safeParseJson(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function summarizePayload(obj: Record<string, unknown>): string {
  const ai = obj.aiAdvisory as { summary?: string } | undefined;
  if (ai?.summary) return ai.summary;
  const entries = Object.entries(obj)
    .filter(([k]) => k !== 'isSimulated' && k !== 'aiAdvisory')
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  return entries.length > 0 ? entries.join(' · ') : '—';
}

export default function AgentActivityCenterPage() {
  const [disruptions, setDisruptions] = useState<DisruptionRecord[]>([]);
  const [selectedDisruptionId, setSelectedDisruptionId] = useState<string>('');
  const [runs, setRuns] = useState<AgentRunRecord[]>([]);
  const [changes, setChanges] = useState<OperationalChangeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadRuns = useCallback(async (disruptionId: string) => {
    if (!disruptionId) return;
    try {
      const [res, chgRes] = await Promise.all([
        api.getDisruptionAgentRuns(disruptionId),
        api.getDisruptionChanges(disruptionId).catch(() => null),
      ]);
      setRuns(res.data);
      if (chgRes) setChanges(chgRes.data.allChanges);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agent runs');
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
          await loadRuns(firstId);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load disruptions');
      } finally {
        setLoading(false);
      }
    })();
  }, [loadRuns]);

  const handleSelectDisruption = async (id: string) => {
    setSelectedDisruptionId(id);
    setFeedback(null);
    await loadRuns(id);
  };

  const handleOrchestrate = async () => {
    if (!selectedDisruptionId) return;
    try {
      setRunning(true);
      setError(null);
      setFeedback(null);
      const res = await api.orchestrateDisruption(selectedDisruptionId);
      setFeedback(
        `6-agent pipeline completed (Workflow ${res.data.workflowRunId}). Generated plan ${res.data.recoveryPlan.code} (${res.data.recoveryPlan.status}).`
      );
      await loadRuns(selectedDisruptionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run agent orchestration');
    } finally {
      setRunning(false);
    }
  };

  const handleReplanCheck = async () => {
    if (!selectedDisruptionId) return;
    try {
      setRunning(true);
      setError(null);
      const res = await api.checkDynamicReplan(selectedDisruptionId);
      setFeedback(
        res.data.replanNeeded
          ? `Dynamic Replanning Agent flagged drift: ${res.data.replanReason}`
          : `Dynamic Replanning Agent: ${res.data.replanReason}`
      );
      await loadRuns(selectedDisruptionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run dynamic replan check');
    } finally {
      setRunning(false);
    }
  };

  // Latest run per agent for the 6-agent pipeline overview
  const latestByAgent = useMemo(() => {
    const map = new Map<string, AgentRunRecord>();
    for (const r of runs) {
      map.set(r.agentName, r);
    }
    return map;
  }, [runs]);

  const timelineAgents = AGENT_PIPELINE.map((meta) => {
    const run = latestByAgent.get(meta.key);
    const inputObj = run ? safeParseJson(run.inputJson) : {};
    const outputObj = run ? safeParseJson(run.outputJson) : {};
    return {
      key: meta.key,
      name: meta.label,
      trigger: meta.trigger,
      dataAnalyzed: meta.dataAnalyzed,
      validationRules: meta.validationRules,
      status: run ? run.status : 'IDLE',
      rawInput: inputObj,
      rawOutput: outputObj,
      inputSummary: run ? summarizePayload(inputObj) : '—',
      outputSummary: run ? summarizePayload(outputObj) : '—',
      nextAgent: run?.nextAgent ?? meta.defaultNext,
      duration: run?.durationMs !== null && run?.durationMs !== undefined ? `${run.durationMs}ms` : '—',
      confidence: run?.confidence !== null && run?.confidence !== undefined ? Math.round(run.confidence * 100) : null,
      startedAt: run ? new Date(run.startedAt).toLocaleTimeString() : '—',
      completedAt: run?.completedAt ? new Date(run.completedAt).toLocaleTimeString() : '—',
      executionMode: run?.executionMode ?? 'IDLE',
      providerUsed: run?.providerUsed ?? '—',
      fallbackUsed: run?.fallbackUsed ?? false,
      errorMessage: run?.errorMessage ?? null,
    };
  });

  return (
    <>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <SimBanner />
      <PageHeader
        title="AI Agent Activity Center"
        subtitle="Simulated 6-agent advisory pipeline. Inspect inputs, outputs, handoffs, fallback status, and confidence scores."
        badge={<StatusBadge variant="ai" dot={false}>6 Agents · Simulated</StatusBadge>}
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={14} />}
              onClick={handleReplanCheck}
              disabled={running || !selectedDisruptionId}
            >
              Dynamic Replan Check
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Play size={14} />}
              onClick={handleOrchestrate}
              disabled={running || !selectedDisruptionId}
            >
              {running ? 'Running Pipeline...' : 'Run 6-Agent Pipeline'}
            </Button>
          </div>
        }
      />

      {error && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          Agent Orchestration Error: {error}
        </div>
      )}
      {feedback && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          {feedback}
        </div>
      )}

      {/* Disruption Selector */}
      <Card title="Select Active Disruption" style={{ marginBottom: 16 }}>
        {loading ? (
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>Loading disruptions...</p>
        ) : (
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
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
              Total recorded agent runs for disruption: <strong>{runs.length}</strong> (Simulated Activity)
            </span>
          </div>
        )}
      </Card>

      {/* Visual 6-Agent Communication Timeline */}
      <Card title="Agent Communication Timeline" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 0, overflowX: 'auto', padding: '8px 0' }}>
          {timelineAgents.map((agent, idx) => (
            <div key={agent.key} style={{ display: 'flex', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 130, gap: 6 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    border: `2px solid ${
                      agent.status === 'COMPLETED'
                        ? 'var(--color-success)'
                        : agent.status === 'ACTIVE'
                        ? 'var(--color-primary)'
                        : agent.status === 'FAILED'
                        ? 'var(--color-critical)'
                        : 'var(--color-border-strong)'
                    }`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: agent.status === 'ACTIVE' ? 'var(--color-primary-light)' : 'var(--color-surface-alt)',
                  }}
                >
                  {STATUS_ICON[agent.status] ?? STATUS_ICON.IDLE}
                </div>
                <p
                  style={{
                    fontSize: '0.68rem',
                    textAlign: 'center',
                    color: agent.status === 'IDLE' ? 'var(--color-text-muted)' : 'var(--color-text-primary)',
                    fontWeight: 600,
                    lineHeight: 1.3,
                    maxWidth: 115,
                  }}
                >
                  {agent.name}
                </p>
                <p style={{ fontSize: '0.62rem', color: 'var(--color-text-muted)' }}>
                  {agent.startedAt !== '—' ? `${agent.startedAt} (${agent.duration})` : 'IDLE'}
                </p>
                {agent.confidence !== null && (
                  <span
                    style={{
                      fontSize: '0.62rem',
                      background: 'var(--color-ai-bg)',
                      color: 'var(--color-ai-text)',
                      border: '1px solid #ddd6fe',
                      borderRadius: 99,
                      padding: '1px 6px',
                      fontWeight: 600,
                    }}
                  >
                    {agent.confidence}% · {agent.executionMode}
                  </span>
                )}
              </div>
              {idx < timelineAgents.length - 1 && (
                <div style={{ display: 'flex', alignItems: 'center', padding: '20px 4px 0', color: 'var(--color-border-strong)', fontSize: 18 }}>
                  →
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Detailed Step-by-Step Agent Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
        {timelineAgents.map((agent) => (
          <Card
            key={agent.key}
            title={agent.name}
            headerAction={
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {agent.fallbackUsed && <StatusBadge variant="warning" dot={false}>FALLBACK</StatusBadge>}
                <StatusBadge variant={agent.executionMode === 'AI_ADVISORY' || agent.executionMode === 'GEMINI' ? 'ai' : 'info'} dot={false}>
                  {agent.executionMode === 'DETERMINISTIC' ? 'Deterministic Rule Engine' : agent.executionMode === 'IDLE' ? 'Idle' : `AI Advisory (${agent.executionMode})`}
                </StatusBadge>
                <StatusBadge
                  variant={agent.status === 'COMPLETED' ? 'success' : agent.status === 'ACTIVE' ? 'primary' : agent.status === 'FAILED' ? 'critical' : 'neutral'}
                  dot={false}
                >
                  {agent.status}
                </StatusBadge>
                {agent.duration !== '—' && (
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>⏱ {agent.duration}</span>
                )}
              </div>
            }
          >
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid var(--color-border)', fontSize: '0.72rem', color: 'var(--color-text-secondary)' }}>
              <span><strong>Trigger:</strong> {agent.trigger}</span>
              <span><strong>Analyzes:</strong> {agent.dataAnalyzed}</span>
              <span><strong>Validated By:</strong> {agent.validationRules}</span>
            </div>
            <div className="grid-3" style={{ gap: 12 }}>
              <div>
                <p style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-muted)', marginBottom: 4, fontWeight: 600 }}>
                  {agent.rawInput.source === 'Open-Meteo'
                    ? `Source Weather Observation (${String(agent.rawInput.dataStatus ?? 'LIVE')} · Open-Meteo)`
                    : `Input Received (${agent.startedAt})`}
                </p>
                <p style={{ fontSize: 'var(--text-xs)', color: agent.inputSummary === '—' ? 'var(--color-text-muted)' : 'var(--color-text-primary)' }}>
                  {agent.inputSummary}
                </p>
              </div>
              <div>
                <p style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-muted)', marginBottom: 4, fontWeight: 600 }}>
                  {agent.rawInput.source === 'Open-Meteo'
                    ? `Agent Analysis (${agent.completedAt})`
                    : `Output Generated (${agent.completedAt})`}
                </p>
                <p style={{ fontSize: 'var(--text-xs)', color: agent.outputSummary === '—' ? 'var(--color-text-muted)' : 'var(--color-text-primary)' }}>
                  {agent.outputSummary}
                </p>
              </div>
              <div>
                <p style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-muted)', marginBottom: 4, fontWeight: 600 }}>
                  Handoff & Provider
                </p>
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-ai-text)', fontWeight: 500 }}>
                  → {agent.nextAgent}
                </p>
                <p style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginTop: 4 }}>
                  Provider: {agent.providerUsed} {agent.errorMessage ? `· Error: ${agent.errorMessage}` : ''}
                </p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Step 8: Operational Change Detection Results */}
      <Card title={`Dynamic Replanning & Change Detection (${changes.length})`} style={{ marginBottom: 16 }}>
        {changes.length === 0 ? (
          <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>No operational drift detected for this disruption.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {changes.slice(0, 6).map((c) => (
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

      {/* Chronological Execution Log */}
      <Card title="Chronological Execution History (Simulated Agent Runs)">
        {runs.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
            <Bot size={18} />
            <span>No agent runs recorded for this disruption yet. Click &quot;Run 6-Agent Pipeline&quot; to execute.</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-xs)' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)', textAlign: 'left', color: 'var(--color-text-secondary)' }}>
                  <th style={{ padding: '8px 6px' }}>Time</th>
                  <th style={{ padding: '8px 6px' }}>Workflow</th>
                  <th style={{ padding: '8px 6px' }}>Agent</th>
                  <th style={{ padding: '8px 6px' }}>Mode</th>
                  <th style={{ padding: '8px 6px' }}>Confidence</th>
                  <th style={{ padding: '8px 6px' }}>Duration</th>
                  <th style={{ padding: '8px 6px' }}>Handoff</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                    <td style={{ padding: '8px 6px' }}>{new Date(r.startedAt).toLocaleTimeString()}</td>
                    <td style={{ padding: '8px 6px', fontFamily: 'monospace' }}>{r.workflowRunId ?? '—'}</td>
                    <td style={{ padding: '8px 6px', fontWeight: 600 }}>{r.agentName}</td>
                    <td style={{ padding: '8px 6px' }}>
                      {r.executionMode} {r.fallbackUsed ? '(Fallback)' : ''}
                    </td>
                    <td style={{ padding: '8px 6px' }}>{r.confidence !== null && r.confidence !== undefined ? `${Math.round(r.confidence * 100)}%` : '—'}</td>
                    <td style={{ padding: '8px 6px' }}>{r.durationMs ?? 0}ms</td>
                    <td style={{ padding: '8px 6px', color: 'var(--color-ai-text)' }}>{r.nextAgent ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
