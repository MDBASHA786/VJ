import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Play, Edit3, XCircle, ShieldCheck } from 'lucide-react';
import { PageHeader, SimBanner, Card, StatusBadge, Button } from '../../components/ui';
import WarRoomPanel from '../../components/intelligence/WarRoomPanel';
import {
  api,
  type PlanApprovalDetails,
  type WorkspaceOption,
  type WorkspacePlanRecord,
} from '../../services/api';

type FilterPreset = 'ALL' | 'CRITICAL' | 'HIGH_PRIORITY' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'EXECUTED' | 'EXPIRED';

export default function ApprovalWorkspacePage() {
  const [plans, setPlans] = useState<WorkspacePlanRecord[]>([]);
  const [filter, setFilter] = useState<FilterPreset>('ALL');
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [details, setDetails] = useState<PlanApprovalDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Action states
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [rationale, setRationale] = useState('');
  const [ackWarnings, setAckWarnings] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Modification form state
  const [modifyingOption, setModifyingOption] = useState<WorkspaceOption | null>(null);
  const [modDelay, setModDelay] = useState('');
  const [modPax, setModPax] = useState('');
  const [modAsset, setModAsset] = useState('');
  const [modService, setModService] = useState('');
  const [modRationale, setModRationale] = useState('');

  const loadPlans = useCallback(async (preset: FilterPreset) => {
    const params: { status?: string; severity?: string; priority?: number } = {};
    if (preset === 'CRITICAL') params.severity = 'CRITICAL';
    else if (preset === 'HIGH_PRIORITY') params.severity = 'HIGH';
    else if (preset !== 'ALL') params.status = preset;

    const res = await api.getWorkspacePlans(params);
    setPlans(res.data);
    return res.data;
  }, []);

  const loadDetails = useCallback(async (planId: string) => {
    if (!planId) {
      setDetails(null);
      return;
    }
    const res = await api.getPlanApprovalDetails(planId);
    setDetails(res.data);
    const rec = res.data.options.find((o) => o.isRecommended && o.isExecutable) ?? res.data.options.find((o) => o.isExecutable);
    setSelectedOptionId(res.data.plan.selectedOptionId ?? rec?.id ?? '');
    setAckWarnings(false);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const list = await loadPlans(filter);
        if (list.length > 0) {
          const targetId = list.some((p) => p.id === selectedPlanId) ? selectedPlanId : list[0].id;
          setSelectedPlanId(targetId);
          await loadDetails(targetId);
        } else {
          setSelectedPlanId('');
          setDetails(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load approval workspace');
      } finally {
        setLoading(false);
      }
    })();
  }, [filter, loadPlans, loadDetails]);

  const handleSelectPlan = async (id: string) => {
    setSelectedPlanId(id);
    setFeedback(null);
    setError(null);
    setModifyingOption(null);
    await loadDetails(id);
  };

  const handleApprove = async () => {
    if (!details || !selectedOptionId) return;
    if (!rationale.trim()) {
      setError('Approval rationale is required.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const res = await api.approveRecoveryPlan(details.plan.id, {
        optionId: selectedOptionId,
        rationale: rationale.trim(),
        acknowledgeWarnings: ackWarnings,
      });
      setDetails(res.data);
      setFeedback(`Plan ${details.plan.code} approved. Ready for explicit execution.`);
      setRationale('');
      await loadPlans(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    } finally {
      setBusy(false);
    }
  };

  const handleExecute = async () => {
    if (!details) return;
    try {
      setBusy(true);
      setError(null);
      const res = await api.executeRecoveryPlan(details.plan.id);
      setFeedback(`Plan ${details.plan.code} executed atomically: ${JSON.stringify(res.data.result)}`);
      await loadDetails(details.plan.id);
      await loadPlans(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed');
      await loadDetails(details.plan.id).catch(() => null);
    } finally {
      setBusy(false);
    }
  };

  const handleRejectPlan = async () => {
    if (!details) return;
    if (!rejectReason.trim()) {
      setError('Rejection reason is required.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const res = await api.rejectRecoveryPlan(details.plan.id, { reason: rejectReason.trim() });
      setDetails(res.data);
      setFeedback(`Plan ${details.plan.code} rejected.`);
      setRejectReason('');
      await loadPlans(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectOption = async (optionId: string) => {
    if (!details) return;
    const reason = rejectReason.trim() || 'Controller rejected option after trade-off review';
    try {
      setBusy(true);
      setError(null);
      const res = await api.rejectRecoveryOption(details.plan.id, optionId, { reason });
      setDetails(res.data);
      setFeedback('Recovery option rejected.');
      await loadPlans(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Option rejection failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveModification = async () => {
    if (!details || !modifyingOption) return;
    if (!modRationale.trim()) {
      setError('Modification rationale is required.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const res = await api.modifyRecoveryOption(details.plan.id, modifyingOption.id, {
        rationale: modRationale.trim(),
        proposedDelayMinutes: modDelay ? Number(modDelay) : undefined,
        passengerRebookingCount: modPax ? Number(modPax) : undefined,
        alternativeAssetCode: modAsset.trim() || undefined,
        alternativeServiceCode: modService.trim() || undefined,
      });
      setDetails(res.data);
      setModifyingOption(null);
      setModRationale('');
      setFeedback('Option modified, revalidated, and re-simulated. Fresh approval is required.');
      await loadPlans(filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification failed');
    } finally {
      setBusy(false);
    }
  };

  const pendingCount = plans.filter((p) => p.status === 'PENDING_APPROVAL').length;
  const activeOption = details?.options.find((o) => o.id === selectedOptionId) ?? null;

  return (
    <>
      <SimBanner />
      <PageHeader
        title="Controller Approval Workspace"
        subtitle="Human-in-the-loop decision gate. Review recovery plans, modify/validate options, approve, and execute atomically."
        badge={<StatusBadge variant={pendingCount > 0 ? 'critical' : 'success'}>{pendingCount} Pending</StatusBadge>}
      />

      <div style={{ marginBottom: 16, padding: '10px 14px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)', color: '#9a3412', fontWeight: 500 }}>
        ⚠ &nbsp;CONTROLLER GATE — No operational action executes without explicit controller approval. Execution commits schedule, booking, and work-order updates atomically (notifications are not dispatched in this step).
      </div>

      {error && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          {error}
        </div>
      )}
      {feedback && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
          {feedback}
        </div>
      )}

      {/* Filters & Plan List */}
      <Card title="Recovery Plans Queue" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {(
            [
              { key: 'ALL', label: 'All Plans' },
              { key: 'PENDING_APPROVAL', label: 'Pending Approval' },
              { key: 'CRITICAL', label: 'Critical Disruptions' },
              { key: 'HIGH_PRIORITY', label: 'High Priority' },
              { key: 'APPROVED', label: 'Approved' },
              { key: 'EXECUTED', label: 'Executed' },
              { key: 'REJECTED', label: 'Rejected' },
              { key: 'EXPIRED', label: 'Expired / Outdated' },
            ] as Array<{ key: FilterPreset; label: string }>
          ).map((f) => (
            <Button
              key={f.key}
              variant={filter === f.key ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>

        {loading ? (
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>Loading recovery plans...</p>
        ) : plans.length === 0 ? (
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
            No recovery plans match the selected filter. Generate a plan in Recovery Planning first.
          </p>
        ) : (
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }}>
            {plans.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => void handleSelectPlan(p.id)}
                style={{
                  textAlign: 'left',
                  minWidth: 240,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: p.id === selectedPlanId ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                  background: p.id === selectedPlanId ? 'var(--color-primary-light)' : 'var(--color-surface)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <strong style={{ fontSize: 'var(--text-xs)' }}>{p.code} (v{p.version})</strong>
                  <StatusBadge status={p.status} dot={false}>{p.status}</StatusBadge>
                </div>
                <p style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                  {p.disruption.code} · {p.disruption.severity}
                </p>
                <p style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>{p.disruption.title}</p>
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Detailed Plan Review */}
      {details && (
        <>
          <Card
            title={`${details.plan.code} — ${details.disruption.code}: ${details.disruption.title}`}
            style={{ marginBottom: 16 }}
            headerAction={
              <div style={{ display: 'flex', gap: 8 }}>
                <StatusBadge status={details.disruption.severity}>{details.disruption.severity}</StatusBadge>
                <StatusBadge status={details.plan.status} dot={false}>{details.plan.status}</StatusBadge>
              </div>
            }
          >
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', marginBottom: 8 }}>
              {details.plan.recommendationSummary}
            </p>
            {details.plan.replanNeeded && (
              <div style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontSize: 'var(--text-xs)', marginBottom: 8 }}>
                ⚠ Replan Recommended: {details.plan.replanReason}
              </div>
            )}
            {details.plan.executionResult && (
              <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', color: 'var(--color-success-text)', fontSize: 'var(--text-xs)', marginTop: 8 }}>
                <strong>Execution Result ({details.plan.executedAt ? new Date(details.plan.executedAt).toLocaleString() : ''}):</strong>{' '}
                {JSON.stringify(details.plan.executionResult)}
              </div>
            )}
            {details.plan.executionError && (
              <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', marginTop: 8 }}>
                <strong>Execution Error:</strong> {details.plan.executionError}
              </div>
            )}
          </Card>

          {/* Side-by-Side Options */}
          <div className="grid-2" style={{ gap: 16, marginBottom: 16 }}>
            {details.options.map((opt) => {
              const isSelected = opt.id === selectedOptionId;
              return (
                <Card
                  key={opt.id}
                  title={`${opt.label}${opt.isModified ? ' (Modified)' : ''}${opt.isRejected ? ' (Rejected)' : ''}`}
                  headerAction={
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <StatusBadge
                        variant={opt.validationStatus === 'VALID' ? 'success' : opt.validationStatus === 'WARNING' ? 'warning' : 'critical'}
                        dot={false}
                      >
                        {opt.validationStatus}
                      </StatusBadge>
                      <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{Math.round(opt.confidenceScore * 100)}%</span>
                    </div>
                  }
                >
                  <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 10 }}>{opt.summary}</p>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                    <div style={{ background: 'var(--color-surface-alt)', padding: '6px 8px', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)' }}>
                      Cost: <strong>₹ {opt.estimatedCost.toLocaleString('en-IN')}</strong>
                    </div>
                    <div style={{ background: 'var(--color-surface-alt)', padding: '6px 8px', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)' }}>
                      Delay: <strong>{opt.expectedDelayMinutes} min</strong>
                    </div>
                    <div style={{ background: 'var(--color-surface-alt)', padding: '6px 8px', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)' }}>
                      Pax Recovered: <strong>{opt.passengersRecoveredCount}/{opt.passengersAffectedCount}</strong>
                    </div>
                    <div style={{ background: 'var(--color-surface-alt)', padding: '6px 8px', borderRadius: 'var(--radius-md)', fontSize: 'var(--text-xs)' }}>
                      Crew: <strong>{opt.crewImpactSummary}</strong>
                    </div>
                  </div>

                  {opt.isModified && opt.originalMetrics && (
                    <div style={{ padding: '6px 8px', borderRadius: 'var(--radius-md)', background: 'var(--color-ai-bg)', fontSize: '0.68rem', color: 'var(--color-ai-text)', marginBottom: 8 }}>
                      Diff vs Original: Delay {opt.originalMetrics.expectedDelayMinutes}m → {opt.expectedDelayMinutes}m · Pax {opt.originalMetrics.passengersRecoveredCount} → {opt.passengersRecoveredCount}
                    </div>
                  )}

                  {opt.constraints.length > 0 && (
                    <div style={{ padding: '6px 8px', borderRadius: 'var(--radius-md)', background: 'var(--color-warning-bg)', fontSize: '0.68rem', color: 'var(--color-warning-text)', marginBottom: 8 }}>
                      {opt.constraints.map((c, idx) => {
                        const text = typeof c === 'string' ? c : typeof c === 'object' && c !== null && 'rule' in c ? String((c as { rule: unknown }).rule) : JSON.stringify(c);
                        return <div key={`${idx}-${text}`}>• {text}</div>;
                      })}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    <Button
                      variant={isSelected ? 'primary' : 'secondary'}
                      size="sm"
                      disabled={!opt.isExecutable || details.plan.status === 'EXECUTED'}
                      onClick={() => {
                        setSelectedOptionId(opt.id);
                        setAckWarnings(false);
                      }}
                    >
                      {isSelected ? 'Selected for Approval' : opt.isExecutable ? 'Select Option' : 'Blocked / Rejected'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<Edit3 size={13} />}
                      disabled={opt.isRejected || ['EXECUTED', 'REJECTED'].includes(details.plan.status)}
                      onClick={() => {
                        setModifyingOption(opt);
                        setModDelay(String(opt.expectedDelayMinutes));
                        setModPax(String(opt.passengersRecoveredCount));
                        setModAsset('');
                        setModService('');
                      }}
                    >
                      Modify
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      icon={<XCircle size={13} />}
                      disabled={opt.isRejected || ['EXECUTED', 'REJECTED'].includes(details.plan.status)}
                      onClick={() => void handleRejectOption(opt.id)}
                    >
                      Reject Option
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Modification Panel */}
          {modifyingOption && (
            <Card title={`Modify ${modifyingOption.label}`} style={{ marginBottom: 16 }}>
              <div className="grid-2" style={{ gap: 10, marginBottom: 10 }}>
                <input
                  type="number"
                  placeholder="Proposed Delay (min)"
                  value={modDelay}
                  onChange={(e) => setModDelay(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)' }}
                />
                <input
                  type="number"
                  placeholder="Passenger Rebooking Count"
                  value={modPax}
                  onChange={(e) => setModPax(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)' }}
                />
                <input
                  type="text"
                  placeholder="Alternative Operational Asset Code (optional)"
                  value={modAsset}
                  onChange={(e) => setModAsset(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)' }}
                />
                <input
                  type="text"
                  placeholder="Alternative Service Number (optional)"
                  value={modService}
                  onChange={(e) => setModService(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)' }}
                />
              </div>
              <input
                type="text"
                placeholder="Modification rationale (required)"
                value={modRationale}
                onChange={(e) => setModRationale(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', marginBottom: 10 }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="primary" size="sm" onClick={handleSaveModification} disabled={busy}>
                  Save, Revalidate & Re-simulate
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setModifyingOption(null)}>
                  Cancel
                </Button>
              </div>
            </Card>
          )}

          {/* Controller Gate Actions */}
          <Card title="Controller Decision & Execution Gate" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {activeOption?.validationStatus === 'WARNING' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-xs)', color: 'var(--color-warning-text)', fontWeight: 600 }}>
                  <input type="checkbox" checked={ackWarnings} onChange={(e) => setAckWarnings(e.target.checked)} />
                  I acknowledge the operational WARNING constraints on {activeOption.code} and accept responsibility for approval.
                </label>
              )}

              <div className="grid-2" style={{ gap: 10 }}>
                <input
                  type="text"
                  placeholder="Approval rationale (required to approve)"
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-sm)' }}
                />
                <input
                  type="text"
                  placeholder="Rejection reason (required to reject plan)"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-sm)' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<ClipboardCheck size={14} />}
                  disabled={busy || !selectedOptionId || ['APPROVED', 'EXECUTED', 'REJECTED', 'EXPIRED'].includes(details.plan.status)}
                  onClick={handleApprove}
                >
                  Approve Selected Option
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Play size={14} />}
                  disabled={busy || details.plan.status !== 'APPROVED'}
                  onClick={handleExecute}
                >
                  Execute Approved Plan
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  icon={<XCircle size={14} />}
                  disabled={busy || ['EXECUTED', 'REJECTED'].includes(details.plan.status)}
                  onClick={handleRejectPlan}
                >
                  Reject Entire Plan
                </Button>
              </div>
            </div>
          </Card>

          {/* Decision History & Audit Trail */}
          <div className="grid-2" style={{ gap: 16 }}>
            <Card title="Controller Decision History">
              {details.decisions.length === 0 ? (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>No controller decisions recorded yet.</p>
              ) : (
                details.decisions.map((d) => (
                  <div key={d.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--color-border)', fontSize: 'var(--text-xs)' }}>
                    <strong>{d.decision}</strong> by {d.controllerName} · {new Date(d.decidedAt).toLocaleString()}
                    <div style={{ color: 'var(--color-text-secondary)' }}>{d.rationale}</div>
                  </div>
                ))
              )}
            </Card>

            <Card title="Immutable Audit Trail" headerAction={<ShieldCheck size={16} color="var(--color-success)" />}>
              {details.auditLogs.length === 0 ? (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>No audit entries recorded yet.</p>
              ) : (
                details.auditLogs.slice(0, 10).map((a) => (
                  <div key={a.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--color-border)', fontSize: 'var(--text-xs)' }}>
                    <strong>{a.action}</strong> ({a.actorType}: {a.actorId}) · {new Date(a.createdAt).toLocaleTimeString()}
                  </div>
                ))
              )}
            </Card>
          </div>

          <WarRoomPanel planId={details.plan.id} />
        </>
      )}
    </>
  );
}
