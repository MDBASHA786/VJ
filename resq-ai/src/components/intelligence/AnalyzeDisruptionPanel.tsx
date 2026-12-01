import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Play, SlidersHorizontal, ArrowRight, AlertCircle } from 'lucide-react';
import { Card, Button, StatusBadge, DataSourceTag } from '../ui';
import {
  api,
  type ExtractedProblemResult,
  type UserDrivenSimulationResult,
} from '../../services/api';

const EXAMPLE_PROMPTS = [
  'Heavy rainfall is expected at Chennai Airport (MAA) for the next three hours.',
  'There is a runway closure at Mumbai Airport (BOM) for 2 hours.',
  'A railway signal has failed near Chennai Central (MAS).',
  'Aircraft AI-401 has developed a technical fault at DEL.',
];

export default function AnalyzeDisruptionPanel({
  prefill,
  onCreated,
}: {
  prefill?: { locationCode: string; description: string } | null;
  onCreated?: () => void;
}) {
  const navigate = useNavigate();
  const [description, setDescription] = useState('');
  const [locationCode, setLocationCode] = useState('');
  const [durationMin, setDurationMin] = useState('');
  const [serviceCode, setServiceCode] = useState('');
  const [constraints, setConstraints] = useState('');

  const [extracted, setExtracted] = useState<ExtractedProblemResult | null>(null);
  const [simResult, setSimResult] = useState<UserDrivenSimulationResult | null>(null);
  const [whatIf, setWhatIf] = useState({
    stormExtensionMin: 0,
    cancelService: false,
    useAlternativeAsset: false,
    rerouteTrain: false,
    rebookPassengers: false,
  });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdNotice, setCreatedNotice] = useState<{ disruptionCode: string; planCode: string } | null>(null);

  useEffect(() => {
    if (prefill) {
      setDescription(prefill.description);
      setLocationCode(prefill.locationCode);
      setExtracted(null);
      setSimResult(null);
      setCreatedNotice(null);
    }
  }, [prefill]);

  const handleExtract = async () => {
    if (description.trim().length < 5) {
      setError('Please describe the disruption in at least 5 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    setSimResult(null);
    setCreatedNotice(null);
    try {
      const res = await api.extractNaturalLanguageProblem({
        description: description.trim(),
        locationCode: locationCode.trim() || undefined,
        expectedDurationMin: durationMin ? Number(durationMin) : undefined,
        affectedServiceCode: serviceCode.trim() || undefined,
        constraints: constraints.trim() || undefined,
      });
      setExtracted(res.data);
      if (res.data.locationCode) setLocationCode(res.data.locationCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract disruption details');
    } finally {
      setBusy(false);
    }
  };

  const runSimulation = async (customWhatIf = whatIf) => {
    if (!extracted) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.simulateUserProblem({
        title: extracted.title,
        locationCode: extracted.locationCode || locationCode || null,
        category: extracted.category,
        expectedDurationMin: extracted.expectedDurationMin,
        affectedServiceCode: extracted.affectedServiceCode,
        whatIf: customWhatIf,
      });
      setSimResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFullPlan = async () => {
    if (!extracted) return;
    const targetLoc = (extracted.locationCode || locationCode).trim().toUpperCase();
    if (!targetLoc) {
      setError('Please confirm a valid airport or railway station code (e.g., MAA, BOM, MAS) before creating a recovery plan.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.createAndAnalyzeUserDisruption({
        title: extracted.title,
        description: extracted.description,
        locationCode: targetLoc,
        category: extracted.category,
        severity: extracted.severity,
        expectedDurationMin: extracted.expectedDurationMin,
        affectedServiceCode: extracted.affectedServiceCode,
      });
      setCreatedNotice({
        disruptionCode: res.data.disruption.code,
        planCode: res.data.recoveryPlan.code,
      });
      onCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create recovery plan');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Analyze My Disruption (User-Driven Natural Language Workflow)"
      headerAction={<DataSourceTag label="USER PROVIDED" />}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
          Describe any operational problem in plain English. RESQ AI extracts structured details for your confirmation, lets you test read-only what-if recovery scenarios, and orchestrates the 6-agent recovery pipeline.
        </p>

        {/* Quick Examples */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {EXAMPLE_PROMPTS.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setDescription(ex)}
              style={{
                padding: '4px 10px',
                borderRadius: 99,
                border: '1px solid var(--color-border-strong)',
                background: 'var(--color-surface-alt)',
                fontSize: '0.7rem',
                color: 'var(--color-text-secondary)',
              }}
            >
              {ex}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Example: Heavy rainfall is expected at Chennai Airport for the next three hours, or runway closure at Mumbai Airport..."
          style={{
            width: '100%',
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border-strong)',
            fontSize: 'var(--text-sm)',
            fontFamily: 'inherit',
          }}
        />

        <div className="grid-3">
          <input
            type="text"
            value={locationCode}
            onChange={(e) => setLocationCode(e.target.value.toUpperCase())}
            placeholder="Optional Location Code (e.g. MAA, MAS)"
            style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)' }}
          />
          <input
            type="number"
            value={durationMin}
            onChange={(e) => setDurationMin(e.target.value)}
            placeholder="Optional Duration (minutes)"
            style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)' }}
          />
          <input
            type="text"
            value={serviceCode}
            onChange={(e) => setServiceCode(e.target.value.toUpperCase())}
            placeholder="Optional Flight / Train (e.g. AI-401)"
            style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)' }}
          />
        </div>

        <input
          type="text"
          value={constraints}
          onChange={(e) => setConstraints(e.target.value)}
          placeholder="Optional constraints (e.g., Crew FDTL limit approaching; priority medical passengers)"
          style={{ padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)' }}
        />

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Button variant="primary" size="sm" icon={<Sparkles size={14} />} onClick={() => void handleExtract()} disabled={busy}>
            {busy ? 'Analyzing...' : 'Extract & Review Problem Details'}
          </Button>
        </div>

        {error && (
          <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600 }}>
            {error}
          </div>
        )}

        {/* Step 2: Extracted Problem Confirmation */}
        {extracted && (
          <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-primary)', background: 'var(--color-surface-alt)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700 }}>Confirm Extracted Disruption Details</span>
              <DataSourceTag label={extracted.extractionSource === 'AI-GENERATED ANALYSIS' ? 'AI-GENERATED ANALYSIS' : 'USER PROVIDED'} />
            </div>

            <div className="grid-3">
              <div><span style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>TITLE</span><div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{extracted.title}</div></div>
              <div><span style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>LOCATION / MODE</span><div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{extracted.locationCode ?? 'Unspecified'} · {extracted.transportType}</div></div>
              <div><span style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>CATEGORY / SEVERITY</span><div style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{extracted.category} · {extracted.severity} ({extracted.expectedDurationMin}m)</div></div>
            </div>

            {extracted.missingInformation.length > 0 && (
              <div style={{ padding: '8px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontSize: 'var(--text-xs)' }}>
                <AlertCircle size={12} style={{ verticalAlign: 'middle' }} /> <strong>Missing Info:</strong> {extracted.missingInformation.join(' ')}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button variant="secondary" size="sm" icon={<SlidersHorizontal size={14} />} onClick={() => void runSimulation()} disabled={busy}>
                Simulate Recovery Options (Read-Only)
              </Button>
              <Button variant="primary" size="sm" icon={<Play size={14} />} onClick={() => void handleCreateFullPlan()} disabled={busy}>
                Run Full 6-Agent Pipeline &amp; Save
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Read-only What-If Simulation */}
        {simResult && (
          <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', background: 'var(--color-surface)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700 }}>What-If Recovery Simulation</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <DataSourceTag label="SIMULATED RESULT" />
                <StatusBadge variant="info" dot={false}>DB Mutated: No · Notifications: 0</StatusBadge>
              </div>
            </div>

            {(simResult.assumptions.passengerImpactLabel || simResult.assumptions.crewImpactLabel) && (
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 'var(--text-xs)', padding: '6px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface-alt)' }}>
                <span><strong>Passenger Impact:</strong> {simResult.assumptions.passengerImpactLabel ?? 'UNKNOWN'}</span>
                <span><strong>Crew Impact:</strong> {simResult.assumptions.crewImpactLabel ?? 'UNKNOWN'}</span>
              </div>
            )}

            {/* Interactive What-If Assumptions */}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 'var(--text-xs)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="checkbox"
                  checked={whatIf.stormExtensionMin === 120}
                  onChange={(e) => {
                    const next = { ...whatIf, stormExtensionMin: e.target.checked ? 120 : 0 };
                    setWhatIf(next);
                    void runSimulation(next);
                  }}
                />
                Storm continues +2h
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="checkbox"
                  checked={whatIf.useAlternativeAsset}
                  onChange={(e) => {
                    const next = { ...whatIf, useAlternativeAsset: e.target.checked };
                    setWhatIf(next);
                    void runSimulation(next);
                  }}
                />
                Use alternative aircraft/asset
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="checkbox"
                  checked={whatIf.rerouteTrain}
                  onChange={(e) => {
                    const next = { ...whatIf, rerouteTrain: e.target.checked };
                    setWhatIf(next);
                    void runSimulation(next);
                  }}
                />
                Reroute service
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="checkbox"
                  checked={whatIf.rebookPassengers}
                  onChange={(e) => {
                    const next = { ...whatIf, rebookPassengers: e.target.checked };
                    setWhatIf(next);
                    void runSimulation(next);
                  }}
                />
                Move passengers to another service
              </label>
            </div>

            <div className="grid-2">
              {simResult.options.map((opt) => (
                <div key={opt.strategyType} style={{ padding: 10, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>{opt.label}</span>
                    <StatusBadge variant={opt.validationStatus === 'VALID' ? 'success' : opt.validationStatus === 'WARNING' ? 'warning' : 'critical'} dot={false}>
                      {opt.validationStatus}
                    </StatusBadge>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)' }}>
                    Delay: <strong>{opt.expectedDelayMinutes}m</strong> · Recovery: <strong>{opt.estimatedRecoveryTimeMin}m</strong> · Est. Cost: <strong>₹{opt.estimatedCost.toLocaleString('en-IN')}</strong>
                  </div>
                  {opt.constraints.length > 0 && (
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-warning-text)', marginTop: 4 }}>
                      {opt.constraints.join(' · ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {createdNotice && (
          <div style={{ padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--color-success-bg)', border: '1px solid #86efac', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-success-text)', fontWeight: 600 }}>
              Created disruption <strong>{createdNotice.disruptionCode}</strong> and recovery plan <strong>{createdNotice.planCode}</strong> (Controller approval mandatory before execution).
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="secondary" size="sm" icon={<ArrowRight size={14} />} onClick={() => navigate('/recovery-planning')}>
                Open Recovery Planning
              </Button>
              <Button variant="primary" size="sm" icon={<ArrowRight size={14} />} onClick={() => navigate('/approval-workspace')}>
                Open Approval Workspace
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
