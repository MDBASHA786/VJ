import { useCallback, useEffect, useState } from 'react';
import { Users, Bell, Eye, RefreshCw, Search } from 'lucide-react';
import {
  PageHeader, SimBanner, FilterBar, StatusBadge, DataTable,
  Card, Button, SkeletonTable,
} from '../../components/ui';
import {
  api,
  type PassengerRecord,
  type PassengerJourneyRecord,
  type SelfServiceResult,
  type PassengerAssistantReply,
} from '../../services/api';

function PassengerAssistantPanel() {
  const [pnr, setPnr] = useState('');
  const [email, setEmail] = useState('');
  const [question, setQuestion] = useState('Will I make my connection?');
  const [reply, setReply] = useState<PassengerAssistantReply | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pnr.trim() || !email.trim() || !question.trim()) return;
    setLoading(true);
    setErr(null);
    try {
      const res = await api.askPassengerAssistant({ pnr, email, question });
      setReply(res.data);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Lookup failed');
      setReply(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Passenger AI Assistant &amp; Compensation Rights (DGCA / EU261)" style={{ marginTop: 16 }}>
      <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 10 }}>
        Authenticated by PNR + Email. Reads only the verified passenger&apos;s booking, notification, and compensation eligibility records.
      </p>
      <form onSubmit={handleAsk} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <input
          type="text"
          placeholder="PNR (e.g. PNR-1001)"
          value={pnr}
          onChange={(e) => setPnr(e.target.value)}
          style={{ padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)', width: 150 }}
        />
        <input
          type="email"
          placeholder="Passenger Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={{ padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)', width: 200 }}
        />
        <select
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          style={{ padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)', flex: 1, minWidth: 200 }}
        >
          <option value="Will I make my connection?">Will I make my connection?</option>
          <option value="Has my flight been rebooked?">Has my flight been rebooked?</option>
          <option value="Can I get a hotel?">Can I get a hotel?</option>
          <option value="Am I eligible for assistance?">Am I eligible for assistance?</option>
        </select>
        <Button type="submit" variant="primary" size="sm" disabled={loading}>
          {loading ? 'Checking…' : 'Ask Assistant'}
        </Button>
      </form>
      {err && <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-critical-text)' }}>{err}</p>}
      {reply && (
        <div style={{ padding: '10px 12px', borderRadius: 'var(--radius-md)', background: 'var(--color-surface-alt)', border: '1px solid var(--color-border)', fontSize: 'var(--text-xs)' }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            {reply.passengerName} · {reply.pnr} ({reply.bookingStatus})
          </div>
          <p style={{ margin: '0 0 4px', color: 'var(--color-text-primary)' }}>{reply.answer}</p>
          <span style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
            Service: {reply.serviceSummary} · Notifications: {reply.notificationsCount}
          </span>
        </div>
      )}
    </Card>
  );
}

type PaxRow = PassengerRecord & Record<string, unknown>;

const TIER_VARIANT: Record<string, string> = {
  VIP: 'critical', GOLD: 'warning', SILVER: 'info', STANDARD: 'neutral',
};

const NOTIF_STATUS_MAP: Record<string, string> = {
  DELIVERED: 'RESOLVED', SENT: 'RESOLVED', PENDING: 'PLANNING', DRAFT: 'neutral',
  FAILED: 'critical', RETRY_PENDING: 'warning',
};

// ─── Passenger Journey Modal ─────────────────────────────────────────────────
function JourneyModal({ journey, onClose }: { journey: PassengerJourneyRecord; onClose: () => void }) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
      }}
      onClick={onClose}
    >
      <div
        style={{ background: 'var(--color-surface)', borderRadius: 'var(--radius-lg)', padding: 24, width: '100%', maxWidth: 680, maxHeight: '80vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 'var(--text-lg)', fontWeight: 600 }}>{journey.passenger.fullName}</h3>
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
              {journey.passenger.tier} · {journey.passenger.contactMasked}
              {journey.passenger.specialNeeds && <> · <StatusBadge variant="warning" dot={false}>{journey.passenger.specialNeeds}</StatusBadge></>}
            </span>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>✕</Button>
        </div>

        <h4 style={{ margin: '12px 0 8px', fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Bookings</h4>
        {journey.bookings.map((b) => (
          <div key={b.id} style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 12, marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{b.pnr}</span>
              <StatusBadge status={b.status}>{b.status.replace(/_/g, ' ')}</StatusBadge>
            </div>
            {b.originalJourney && (
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 4 }}>
                <strong>Original:</strong> {JSON.stringify(b.originalJourney)}
              </div>
            )}
            {b.updatedJourney && (
              <div style={{ fontSize: 'var(--text-xs)' }}>
                <strong>Updated:</strong> {b.updatedJourney.type} {b.updatedJourney.serviceNumber} — {b.updatedJourney.origin} → {b.updatedJourney.destination}
                {b.updatedJourney.delayMinutes && b.updatedJourney.delayMinutes > 0 && (
                  <span style={{ marginLeft: 8 }}><StatusBadge variant="warning" dot={false}>+{b.updatedJourney.delayMinutes} min</StatusBadge></span>
                )}
              </div>
            )}
            {b.rebookedAt && (
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginTop: 4 }}>Rebooked {new Date(b.rebookedAt).toLocaleString()}</div>
            )}
          </div>
        ))}

        <h4 style={{ margin: '12px 0 8px', fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Notifications</h4>
        {journey.notifications.length === 0 ? (
          <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>No notifications sent.</p>
        ) : (
          journey.notifications.map((n) => (
            <div key={n.id} style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 10, marginBottom: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 500 }}>{n.channel} · {n.templateType}</span>
                <StatusBadge variant={NOTIF_STATUS_MAP[n.status] ?? 'neutral'} dot={false}>{n.status}</StatusBadge>
              </div>
              {n.subject && <p style={{ margin: '0 0 4px', fontSize: 'var(--text-xs)', fontWeight: 500 }}>{n.subject}</p>}
              <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{n.messageBody}</p>
              {n.sentAt && <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>Sent {new Date(n.sentAt).toLocaleString()}</p>}
              {n.acknowledgedAt && <p style={{ margin: '2px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-success-text)' }}>✓ Acknowledged {new Date(n.acknowledgedAt).toLocaleString()}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── Self-Service Portal Panel ───────────────────────────────────────────────
function SelfServicePanel() {
  const [pnr, setPnr] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SelfServiceResult | null>(null);
  const [ackId, setAckId] = useState<string | null>(null);
  const [ackNote, setAckNote] = useState('');
  const [ackLoading, setAckLoading] = useState(false);
  const [ackDone, setAckDone] = useState<string | null>(null);

  const lookup = async () => {
    if (!pnr.trim() || !email.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await api.selfServiceLookup({ pnr: pnr.trim().toUpperCase(), email: email.trim() });
      setResult(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLoading(false);
    }
  };

  const acknowledge = async (notifId: string) => {
    if (!result) return;
    setAckLoading(true);
    try {
      await api.acknowledgeNotification(notifId, {
        pnr: pnr.trim().toUpperCase(),
        email: email.trim(),
        note: ackNote || undefined,
      });
      setAckDone(notifId);
      setAckId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Acknowledge failed');
    } finally {
      setAckLoading(false);
    }
  };

  return (
    <Card title="Passenger Self-Service Portal">
      <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', marginBottom: 12 }}>
        Enter your booking reference (PNR) and email address to view your journey status, disruption information, and notifications.
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <input
          className="select-input"
          placeholder="Booking Reference (PNR)"
          value={pnr}
          onChange={(e) => setPnr(e.target.value.toUpperCase())}
          style={{ fontFamily: 'var(--font-mono)', flex: '1 1 160px' }}
        />
        <input
          className="select-input"
          placeholder="Email address"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={{ flex: '2 1 200px' }}
        />
        <Button variant="primary" size="sm" icon={<Search size={14} />} onClick={() => void lookup()} disabled={loading || !pnr || !email}>
          {loading ? 'Looking up…' : 'Look Up'}
        </Button>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', color: 'var(--color-critical-text)', fontSize: 'var(--text-sm)', marginBottom: 12 }}>
          {error}
        </div>
      )}

      {result && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
            <div>
              <p style={{ margin: 0, fontWeight: 600 }}>{result.passenger.fullName}</p>
              <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                {result.passenger.tier}
                {result.passenger.specialNeeds && ` · ${result.passenger.specialNeeds}`}
              </p>
            </div>
            <StatusBadge status={result.booking.status}>{result.booking.status.replace(/_/g, ' ')}</StatusBadge>
          </div>

          {/* Booking & Journey */}
          <div style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 12, marginBottom: 12 }}>
            <p style={{ margin: '0 0 4px', fontWeight: 500, fontFamily: 'var(--font-mono)' }}>PNR: {result.booking.pnr}</p>
            <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
              {result.booking.seatClass} · Seat {result.booking.seatNumber}
            </p>
            {result.booking.updatedJourney && (
              <div style={{ marginTop: 8, fontSize: 'var(--text-xs)' }}>
                <strong>Current Journey:</strong> {result.booking.updatedJourney.type} {result.booking.updatedJourney.serviceNumber} — {result.booking.updatedJourney.origin} → {result.booking.updatedJourney.destination}
                {result.booking.updatedJourney.delayMinutes && result.booking.updatedJourney.delayMinutes > 0 && (
                  <> · <StatusBadge variant="warning" dot={false}>+{result.booking.updatedJourney.delayMinutes} min delay</StatusBadge></>
                )}
              </div>
            )}
            {result.booking.rebookedAt && (
              <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-success-text)' }}>✓ Rebooked {new Date(result.booking.rebookedAt).toLocaleString()}</p>
            )}
          </div>

          {/* Disruption */}
          {result.disruption && (
            <div style={{ background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', padding: 12, marginBottom: 12 }}>
              <p style={{ margin: '0 0 4px', fontWeight: 500, color: 'var(--color-critical-text)' }}>Active Disruption: {result.disruption.code}</p>
              <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>{result.disruption.title} · {result.disruption.location}</p>
              {result.disruption.recoverySummary && (
                <p style={{ margin: '6px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{result.disruption.recoverySummary}</p>
              )}
            </div>
          )}

          {/* Notifications */}
          {result.notifications.length > 0 && (
            <div>
              <h4 style={{ margin: '0 0 8px', fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Your Notifications</h4>
              {result.notifications.map((n) => (
                <div key={n.id} style={{ background: 'var(--color-bg)', borderRadius: 'var(--radius-md)', padding: 10, marginBottom: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 'var(--text-xs)', fontWeight: 500 }}>{n.channel} · {n.templateType?.replace(/_/g, ' ')}</span>
                    <StatusBadge variant={NOTIF_STATUS_MAP[n.status] ?? 'neutral'} dot={false}>{n.status}</StatusBadge>
                  </div>
                  {n.subject && <p style={{ margin: '0 0 4px', fontSize: 'var(--text-xs)', fontWeight: 500 }}>{n.subject}</p>}
                  <p style={{ margin: 0, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{n.messageBody}</p>
                  {n.sentAt && <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>Sent {new Date(n.sentAt).toLocaleString()}</p>}
                  {ackDone === n.id || n.acknowledgedAt ? (
                    <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-success-text)' }}>✓ Acknowledged</p>
                  ) : (
                    ackId === n.id ? (
                      <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                        <input
                          className="select-input"
                          placeholder="Optional note…"
                          value={ackNote}
                          onChange={(e) => setAckNote(e.target.value)}
                          style={{ flex: 1, fontSize: 'var(--text-xs)' }}
                        />
                        <Button variant="primary" size="sm" onClick={() => void acknowledge(n.id)} disabled={ackLoading}>
                          {ackLoading ? '…' : 'Confirm'}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setAckId(null)}>Cancel</Button>
                      </div>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => setAckId(n.id)} style={{ marginTop: 4 }}>Acknowledge</Button>
                    )
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────
export default function PassengerManagementPage() {
  const [passengers, setPassengers] = useState<PaxRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [tier, setTier] = useState('');
  const [status, setStatus] = useState('');
  const [affectedFilter, setAffectedFilter] = useState('');

  const [journeyLoading, setJourneyLoading] = useState(false);
  const [journeyData, setJourneyData] = useState<PassengerJourneyRecord | null>(null);

  const [dispatchLoading, setDispatchLoading] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<{ dispatched: number; failed: number } | null>(null);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  const loadPassengers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPassengers({ search, tier, status });
      setPassengers(res.data as PaxRow[]);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load passengers');
    } finally {
      setLoading(false);
    }
  }, [search, tier, status]);

  useEffect(() => {
    void loadPassengers();
  }, [loadPassengers]);

  const displayedPassengers = affectedFilter
    ? passengers.filter((p) => {
        switch (affectedFilter) {
          case 'DISRUPTED': return p.bookings.some((b) => b.status === 'DISRUPTED');
          case 'AT_RISK':   return p.bookings.some((b) => b.status === 'AT_RISK');
          case 'REBOOKED':  return p.bookings.some((b) => b.status === 'REBOOKED');
          case 'NOTIFIED':  return p.notifications.some((n) => n.status === 'SENT' || n.status === 'DELIVERED');
          case 'FAILED':    return p.notifications.some((n) => n.status === 'FAILED');
          default: return true;
        }
      })
    : passengers;

  const disruptedCount = passengers.filter((p) => p.bookings.some((b) => b.status === 'DISRUPTED')).length;
  const atRiskCount = passengers.filter((p) => p.bookings.some((b) => b.status === 'AT_RISK')).length;
  const rebookedCount = passengers.filter((p) => p.bookings.some((b) => b.status === 'REBOOKED')).length;
  const notifiedCount = passengers.filter((p) => p.notifications.some((n) => n.status === 'SENT' || n.status === 'DELIVERED')).length;

  const openJourney = async (passengerId: string) => {
    setJourneyLoading(true);
    try {
      const data = await api.getPassengerJourney(passengerId);
      setJourneyData(data);
    } catch {
      // silent – journey modal won't open
    } finally {
      setJourneyLoading(false);
    }
  };

  const dispatchAll = async () => {
    setDispatchLoading(true);
    setDispatchError(null);
    setDispatchResult(null);
    try {
      const r = await api.dispatchNotifications();
      setDispatchResult({ dispatched: r.deliveredCount ?? 0, failed: r.failedCount ?? 0 });
    } catch (err) {
      setDispatchError(err instanceof Error ? err.message : 'Dispatch failed');
    } finally {
      setDispatchLoading(false);
    }
  };

  return (
    <>
      <SimBanner />
      <PageHeader
        title="Passenger Management"
        subtitle="Affected passenger manifest, recovery status, rebooking assignments and notification management."
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<Bell size={14} />}
            onClick={() => void dispatchAll()}
            disabled={dispatchLoading}
          >
            {dispatchLoading ? 'Dispatching…' : 'Dispatch Notifications'}
          </Button>
        }
      />

      {/* Dispatch Result Banner */}
      {dispatchResult && (
        <div style={{ padding: '10px 16px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 'var(--radius-md)', color: '#15803d', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>✓ Dispatched {dispatchResult.dispatched} notification(s). {dispatchResult.failed > 0 ? `${dispatchResult.failed} failed.` : 'No failures.'}</span>
          <Button variant="ghost" size="sm" onClick={() => setDispatchResult(null)}>✕</Button>
        </div>
      )}
      {dispatchError && (
        <div style={{ padding: '10px 16px', background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', color: 'var(--color-critical-text)', marginBottom: 12 }}>
          Dispatch error: {dispatchError}
        </div>
      )}

      {/* Metric Cards */}
      <div className="metric-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 16 }}>
        {[
          { label: 'Total Passengers', value: total, accent: '#1d4ed8' },
          { label: 'Disrupted', value: disruptedCount, accent: '#dc2626' },
          { label: 'At Risk', value: atRiskCount, accent: '#d97706' },
          { label: 'Rebooked', value: rebookedCount, accent: '#16a34a' },
        ].map((m) => (
          <div key={m.label} className="metric-card" style={{ borderTop: `3px solid ${m.accent}` }}>
            <p className="metric-card-label">{m.label}</p>
            <p className="metric-card-value tabular-nums">{m.value}</p>
          </div>
        ))}
      </div>

      {/* Quick Filter Chips */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {[
          { label: 'All', value: '' },
          { label: `Disrupted (${disruptedCount})`, value: 'DISRUPTED' },
          { label: `At Risk (${atRiskCount})`, value: 'AT_RISK' },
          { label: `Rebooked (${rebookedCount})`, value: 'REBOOKED' },
          { label: `Notified (${notifiedCount})`, value: 'NOTIFIED' },
          { label: 'Failed Notif', value: 'FAILED' },
        ].map((chip) => (
          <button
            key={chip.value}
            onClick={() => setAffectedFilter(chip.value)}
            style={{
              padding: '4px 12px', borderRadius: 'var(--radius-full)', fontSize: 'var(--text-xs)', fontWeight: 500,
              border: `1px solid ${affectedFilter === chip.value ? 'var(--color-primary)' : 'var(--color-border)'}`,
              background: affectedFilter === chip.value ? 'var(--color-primary)' : 'transparent',
              color: affectedFilter === chip.value ? '#fff' : 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <FilterBar searchPlaceholder="Search by name, email or PNR…" searchValue={search} onSearchChange={setSearch}>
        <select className="select-input" aria-label="Filter by tier" value={tier} onChange={(e) => setTier(e.target.value)}>
          <option value="">All Tiers</option>
          <option>VIP</option><option>GOLD</option><option>SILVER</option><option>STANDARD</option>
        </select>
        <select className="select-input" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option>DISRUPTED</option><option>AT_RISK</option><option>REBOOKED</option><option>CONFIRMED</option>
        </select>
        <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={() => void loadPassengers()}>Refresh</Button>
      </FilterBar>

      {error && (
        <div style={{ padding: '12px 16px', background: 'var(--color-critical-bg)', border: '1px solid #fecaca', borderRadius: 'var(--radius-md)', color: 'var(--color-critical-text)', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadPassengers()}>Retry</Button>
        </div>
      )}

      {loading ? (
        <SkeletonTable rows={6} />
      ) : (
        <DataTable<PaxRow>
          keyField="id"
          data={displayedPassengers}
          emptyIcon={Users}
          emptyTitle="No passengers found"
          emptyDesc="No passengers match the selected filters."
          columns={[
            {
              key: 'fullName', header: 'Passenger',
              render: (r) => {
                const primaryBooking = r.bookings[0];
                return (
                  <div>
                    <p style={{ fontWeight: 500, margin: 0 }}>{r.fullName}</p>
                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', fontFamily: 'var(--font-mono)', margin: 0 }}>
                      {primaryBooking ? primaryBooking.pnr : r.email}
                    </p>
                  </div>
                );
              },
            },
            {
              key: 'service', header: 'Service',
              render: (r) => {
                const b = r.bookings[0];
                const svc = b?.flight?.flightNumber ?? b?.train?.trainNumber ?? '—';
                return <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--text-xs)' }}>{svc}</span>;
              },
            },
            {
              key: 'tier', header: 'Tier',
              render: (r) => <StatusBadge variant={TIER_VARIANT[r.tier]} dot={false}>{r.tier}</StatusBadge>,
            },
            {
              key: 'specialNeeds', header: 'Special',
              render: (r) => !r.specialNeeds
                ? <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                : <StatusBadge variant="warning" dot={false}>{r.specialNeeds}</StatusBadge>,
            },
            {
              key: 'status', header: 'Booking Status',
              render: (r) => {
                const st = r.bookings[0]?.status ?? 'CONFIRMED';
                return <StatusBadge status={st}>{st.replace(/_/g, ' ')}</StatusBadge>;
              },
            },
            {
              key: 'notification', header: 'Notification',
              render: (r) => {
                const notif = r.notifications[0]?.status ?? 'NONE';
                const variant = NOTIF_STATUS_MAP[notif] ?? 'neutral';
                return <StatusBadge variant={variant} dot={false}>{notif}</StatusBadge>;
              },
            },
            {
              key: 'actions', header: '', width: '100px',
              render: (r) => (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={journeyLoading ? <RefreshCw size={12} /> : <Eye size={12} />}
                  onClick={() => void openJourney(r.id)}
                  disabled={journeyLoading}
                >
                  View
                </Button>
              ),
            },
          ]}
        />
      )}

      {journeyData && <JourneyModal journey={journeyData} onClose={() => setJourneyData(null)} />}

      <hr className="section-divider" />
      <SelfServicePanel />
      <PassengerAssistantPanel />
    </>
  );
}
