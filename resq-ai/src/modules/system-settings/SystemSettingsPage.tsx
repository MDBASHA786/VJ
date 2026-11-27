import { useState, useEffect } from 'react';
import { Settings, RefreshCw, CheckCircle, AlertCircle } from 'lucide-react';
import { PageHeader, Card, Button, StatusBadge, SimBanner, DataSourceTag } from '../../components/ui';
import { api, type WeatherServiceStatus, type ProvidersHealthResult } from '../../services/api';

interface HealthData {
  status: string;
  version: string;
  environment: string;
  uptime: number;
}

export default function SystemSettingsPage() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [monitoringEnabled, setMonitoringEnabled] = useState(false);
  const [monitoringLoading, setMonitoringLoading] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [weatherStatus, setWeatherStatus] = useState<WeatherServiceStatus | null>(null);
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [providersHealth, setProvidersHealth] = useState<ProvidersHealthResult | null>(null);

  useEffect(() => {
    // Load health, monitoring, and weather status
    fetch('/api/v1/health')
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => setHealthError(true));

    api.getMonitoringStatus()
      .then((d) => setMonitoringEnabled(d.data.enabled))
      .catch(() => {});

    api.getWeatherStatus()
      .then((d) => setWeatherStatus(d.data))
      .catch(() => {});

    api.getProvidersHealth()
      .then((d) => setProvidersHealth(d.data))
      .catch(() => {});
  }, []);

  const handleToggleMonitoring = async () => {
    setMonitoringLoading(true);
    try {
      const res = await api.configureMonitoring({ enabled: !monitoringEnabled, intervalMs: 30000 });
      setMonitoringEnabled(res.data.enabled);
    } catch {
      // ignore
    } finally {
      setMonitoringLoading(false);
    }
  };

  const uptimeLabel = health?.uptime
    ? health.uptime >= 3600
      ? `${Math.floor(health.uptime / 3600)}h ${Math.floor((health.uptime % 3600) / 60)}m`
      : `${Math.floor(health.uptime / 60)}m ${health.uptime % 60}s`
    : '—';

  return (
    <>
      <SimBanner message="System Settings — read-only demo mode. All data is simulated. No real operations are affected." />
      <PageHeader
        title="System Settings"
        subtitle="Simulation mode, AI provider configuration, business rule thresholds, and notification channels."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={14} />}
            onClick={() => window.location.reload()}
          >
            Refresh
          </Button>
        }
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Backend Health */}
        <Card title="Backend Health">
          <div>
            {healthError ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-error)' }}>
                <AlertCircle size={16} />
                <span style={{ fontSize: 'var(--text-sm)' }}>Backend unreachable — check that the server is running on port 4000.</span>
              </div>
            ) : (
              [
                { label: 'API Status',      value: health?.status === 'ok' ? 'Online' : 'Checking…', status: health?.status === 'ok' ? 'success' : 'warning', note: 'GET /api/v1/health' },
                { label: 'Version',         value: health?.version ?? '—',                             status: 'info',    note: 'resq-ai-backend' },
                { label: 'Environment',     value: health?.environment ?? '—',                         status: 'info',    note: 'NODE_ENV' },
                { label: 'Uptime',          value: uptimeLabel,                                        status: 'success', note: 'since last restart' },
              ].map((r) => (
                <div key={r.label} className="info-row">
                  <span className="info-label">{r.label}</span>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <StatusBadge variant={r.status as string} dot={false}>{r.value}</StatusBadge>
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{r.note}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* Simulation Mode */}
        <Card title="Simulation &amp; Demo Mode">
          <div>
            {[
              { label: 'Simulation Mode',        value: 'Enabled',   note: 'All disruptions and data are simulated', status: 'sim' },
              { label: 'Demo Dataset',            value: 'Loaded',    note: '58 assets · 70 services · 160 passengers · 5 disruption scenarios', status: 'success' },
              { label: 'Auto-detect Disruptions', value: 'Enabled',   note: '6-agent AI pipeline in deterministic simulation mode', status: 'success' },
              { label: 'Real-time Monitoring',    value: monitoringEnabled ? 'Enabled' : 'Paused', note: monitoringEnabled ? 'Polling every 30s' : 'Manual cycle available', status: monitoringEnabled ? 'success' : 'warning' },
            ].map((r) => (
              <div key={r.label} className="info-row">
                <span className="info-label">{r.label}</span>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <StatusBadge variant={r.status as string} dot={false}>{r.value}</StatusBadge>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{r.note}</span>
                </div>
              </div>
            ))}
            <div style={{ marginTop: 12 }}>
              <Button
                variant={monitoringEnabled ? 'danger' : 'primary'}
                size="sm"
                icon={<Settings size={13} />}
                onClick={handleToggleMonitoring}
                disabled={monitoringLoading}
              >
                {monitoringLoading ? 'Updating…' : monitoringEnabled ? 'Pause Auto-Monitoring' : 'Enable Auto-Monitoring'}
              </Button>
            </div>
          </div>
        </Card>

        {/* AI Provider */}
        <Card title="AI Provider Configuration">
          <div>
            {[
              { label: 'AI Mode',           value: 'Deterministic Simulation', note: 'No external LLM calls — pure rule-based advisory pipeline' },
              { label: 'External Provider', value: 'Optional',                 note: 'Set GEMINI_API_KEY in backend .env to enable AI explanations' },
              { label: 'Agent Pipeline',    value: '6 Agents Active',          note: 'All agents operational — fallback to deterministic on AI error' },
              { label: 'Fallback',          value: 'Always Available',         note: 'Missing AI credentials never crash the application' },
            ].map((r) => (
              <div key={r.label} className="info-row">
                <span className="info-label">{r.label}</span>
                <div>
                  <span style={{ fontSize: 'var(--text-sm)', fontWeight: 500 }}>{r.value}</span>
                  <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{r.note}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Business Rules */}
        <Card title="Business Rule Thresholds">
          <div className="grid-2" style={{ gap: 16 }}>
            {[
              { label: 'Max Crew Duty Hours',                   value: '12 hours' },
              { label: 'Min Connection Time (Flight→Flight)',    value: '45 minutes' },
              { label: 'Min Connection Time (Flight→Train)',     value: '60 minutes' },
              { label: 'Aircraft Turnaround Buffer',            value: '30 minutes' },
              { label: 'Train Turnaround Buffer',               value: '20 minutes' },
              { label: 'Auto-Notify Delay Threshold',           value: '30 minutes' },
              { label: 'SLA Breach Threshold',                  value: '3 hours' },
              { label: 'VIP Priority Override',                 value: 'Enabled' },
            ].map((r) => (
              <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{r.label}</span>
                <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>{r.value}</span>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 12, fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            Thresholds are enforced deterministically. These values match the validation rules in the backend.
          </p>
        </Card>

        {/* Notification Channels */}
        <Card title="Notification Channels">
          <div>
            {[
              { channel: 'Email',        status: 'SIMULATED', note: 'Simulated dispatch with delivery tracking' },
              { channel: 'SMS',          status: 'SIMULATED', note: 'Simulated dispatch with delivery tracking' },
              { channel: 'Push (App)',   status: 'SIMULATED', note: 'Simulated push notification' },
              { channel: 'Gate Display', status: 'SIMULATED', note: 'Simulated gate board update' },
            ].map((r) => (
              <div key={r.channel} className="info-row">
                <span className="info-label">{r.channel}</span>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <StatusBadge variant="sim" dot={false}>{r.status}</StatusBadge>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{r.note}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Live Weather Provider (Step 11) */}
        <Card title="Live Weather Provider (Open-Meteo)">
          <div>
            {[
              {
                label: 'Provider',
                value: weatherStatus?.provider ?? 'Open-Meteo',
                status: weatherStatus?.lastError ? 'warning' : 'success',
                note: 'Real-time external weather API (no API key exposed to frontend)',
              },
              {
                label: 'Provider Status',
                value: weatherStatus?.lastError ? 'Fallback / Cached' : weatherStatus?.lastSuccessAt ? 'Online (LIVE)' : 'Ready',
                status: weatherStatus?.lastError ? 'warning' : 'success',
                note: weatherStatus?.lastError ?? 'Returns cached/stale observations if unreachable',
              },
              {
                label: 'Last Successful Refresh',
                value: weatherStatus?.lastSuccessAt ? new Date(weatherStatus.lastSuccessAt).toLocaleString() : 'Never',
                status: weatherStatus?.lastSuccessAt ? 'info' : 'neutral',
                note: 'Persisted in WeatherObservation table',
              },
              {
                label: 'Auto-Refresh',
                value: weatherStatus?.autoRefreshEnabled ? `Enabled (${Math.round((weatherStatus.refreshIntervalMs ?? 300000) / 60000)}m)` : 'Manual',
                status: weatherStatus?.autoRefreshEnabled ? 'success' : 'neutral',
                note: `Stale threshold: ${Math.round((weatherStatus?.staleAfterMs ?? 900000) / 60000)} min`,
              },
            ].map((r) => (
              <div key={r.label} className="info-row">
                <span className="info-label">{r.label}</span>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <StatusBadge variant={r.status as string} dot={false}>{r.value}</StatusBadge>
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{r.note}</span>
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            <label style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>Refresh Interval:</label>
            <select
              value={weatherStatus?.refreshIntervalMs ?? 300000}
              disabled={weatherBusy}
              onChange={async (e) => {
                setWeatherBusy(true);
                try {
                  const res = await api.configureWeather({ refreshIntervalMs: Number(e.target.value) });
                  setWeatherStatus(res.data);
                } finally {
                  setWeatherBusy(false);
                }
              }}
              style={{ padding: '4px 8px', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border-strong)', fontSize: 'var(--text-xs)' }}
            >
              <option value={60000}>1 minute</option>
              <option value={300000}>5 minutes</option>
              <option value={900000}>15 minutes</option>
            </select>
            <Button
              variant={weatherStatus?.autoRefreshEnabled ? 'danger' : 'secondary'}
              size="sm"
              disabled={weatherBusy}
              onClick={async () => {
                setWeatherBusy(true);
                try {
                  const res = await api.configureWeather({ autoRefreshEnabled: !weatherStatus?.autoRefreshEnabled });
                  setWeatherStatus(res.data);
                } finally {
                  setWeatherBusy(false);
                }
              }}
            >
              {weatherStatus?.autoRefreshEnabled ? 'Disable Auto-Refresh' : 'Enable Auto-Refresh'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={weatherBusy}
              onClick={async () => {
                setWeatherBusy(true);
                try {
                  await api.refreshWeather({ force: true });
                  const st = await api.getWeatherStatus();
                  setWeatherStatus(st.data);
                } finally {
                  setWeatherBusy(false);
                }
              }}
            >
              {weatherBusy ? 'Refreshing…' : 'Refresh Weather Now'}
            </Button>
          </div>
        </Card>

        {/* Data Management */}
        <Card title="Demo Data Management">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--color-success)' }}>
              <CheckCircle size={14} />
              <span style={{ fontSize: 'var(--text-sm)' }}>Demo dataset active</span>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={confirmReset}
                  onChange={(e) => setConfirmReset(e.target.checked)}
                />
                Confirm clean demo-scenario reset
              </label>
              <Button
                variant="danger"
                size="sm"
                disabled={!confirmReset || resetBusy}
                onClick={async () => {
                  try {
                    setResetBusy(true);
                    setResetMsg(null);
                    const res = await api.resetDemoData('RESET_DEMO_DATA');
                    setResetMsg(`Reset complete: removed ${res.data.removedCount} temporary demo disruption(s). Seeded baseline preserved.`);
                    setConfirmReset(false);
                  } catch (err) {
                    setResetMsg(err instanceof Error ? err.message : 'Failed to reset demo scenarios');
                  } finally {
                    setResetBusy(false);
                  }
                }}
              >
                {resetBusy ? 'Resetting...' : 'Reset Demo Scenarios'}
              </Button>
            </div>
          </div>
          {resetMsg && (
            <p style={{ marginTop: 10, fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
              {resetMsg}
            </p>
          )}
          <p style={{ marginTop: 12, fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            Demo dataset: 58 assets · 70 combined services · 90 crew · 160 passengers · 210 bookings · 5 baseline disruption scenarios.
          </p>
          <p style={{ marginTop: 6, fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            For a full database reseed, run: <code style={{ background: 'var(--color-surface-elevated)', padding: '2px 6px', borderRadius: 4 }}>npx tsx prisma/seed.ts --reset</code> in the backend directory.
          </p>
        </Card>

        {providersHealth && (
          <Card title="External Transport, Aviation Weather & AI Providers">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                { name: 'Location Search & Geolocation', info: providersHealth.locationSearch.provider, ok: providersHealth.locationSearch.configured, tag: 'LIVE DATA', detail: `${providersHealth.locationSearch.supportedCount} curated airport & railway hubs` },
                { name: 'Weather & Forecast', info: providersHealth.weather.provider, ok: providersHealth.weather.configured, tag: 'LIVE DATA', detail: 'Open-Meteo public API (no key required)' },
                { name: 'Aviation Weather (METAR/TAF)', info: providersHealth.aviationWeather.provider, ok: providersHealth.aviationWeather.configured, tag: 'LIVE DATA', detail: `${providersHealth.aviationWeather.cachedLocations} cached airports` },
                { name: 'Live Flight Status', info: providersHealth.flightStatus.provider, ok: providersHealth.flightStatus.configured, tag: providersHealth.flightStatus.configured ? 'LIVE DATA' : 'UNCONFIGURED', detail: providersHealth.flightStatus.configured ? 'Configured via backend .env' : 'Set FLIGHT_STATUS_API_KEY & FLIGHT_STATUS_BASE_URL in backend .env' },
                { name: 'Live Railway Status', info: providersHealth.railwayStatus.provider, ok: providersHealth.railwayStatus.configured, tag: providersHealth.railwayStatus.configured ? 'LIVE DATA' : 'UNCONFIGURED', detail: providersHealth.railwayStatus.configured ? 'Configured via backend .env' : 'Set RAILWAY_STATUS_API_KEY & RAILWAY_STATUS_BASE_URL in backend .env' },
                { name: 'Natural-Language Extractor', info: providersHealth.aiExtractor.provider, ok: providersHealth.aiExtractor.configured, tag: providersHealth.aiExtractor.configured ? 'AI-GENERATED ANALYSIS' : 'USER PROVIDED', detail: providersHealth.aiExtractor.configured ? 'Gemini API configured' : 'Using deterministic NLP fallback (no GEMINI_API_KEY set)' },
              ].map((p) => (
                <div key={p.name} className="info-row">
                  <span className="info-label">{p.name}</span>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <DataSourceTag label={p.tag} />
                    <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>{p.info}</span>
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>{p.detail}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

      </div>
    </>
  );
}
