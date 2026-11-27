import { useEffect, useState } from 'react';
import {
  MapPin, Search, Navigation, RefreshCw, CloudRain, Wind, Eye,
  Plane, Train, AlertTriangle, ShieldAlert, Sparkles, CheckCircle2,
} from 'lucide-react';
import { Card, Button, StatusBadge, DataSourceTag, SkeletonCard } from '../ui';
import {
  api,
  type LocationSearchItem,
  type LocationAnalysisResult,
} from '../../services/api';

const QUICK_HUBS = [
  { code: 'MAA', label: 'Chennai Airport (MAA)' },
  { code: 'BLR', label: 'Bengaluru Airport (BLR)' },
  { code: 'BOM', label: 'Mumbai Airport (BOM)' },
  { code: 'DEL', label: 'Delhi Airport (DEL)' },
  { code: 'MAS', label: 'Chennai Central (MAS)' },
  { code: 'SBC', label: 'Bengaluru City (SBC)' },
];

export default function LocationAnalysisPanel({
  onAnalyzeWithResq,
}: {
  onAnalyzeWithResq?: (prefill: { locationCode: string; description: string }) => void;
}) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'AIRPORT' | 'RAILWAY'>('ALL');
  const [results, setResults] = useState<LocationSearchItem[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>('MAA');
  const [analysis, setAnalysis] = useState<LocationAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [nearestCandidate, setNearestCandidate] = useState<LocationSearchItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .searchLocations(query, typeFilter === 'ALL' ? undefined : typeFilter)
        .then((res) => setResults(res.data.slice(0, 8)))
        .catch(() => setResults([]));
    }, 150);
    return () => clearTimeout(timer);
  }, [query, typeFilter]);

  const loadLocationAnalysis = async (code: string, refresh = true) => {
    if (!code) return;
    setSelectedCode(code);
    setLoading(true);
    setError(null);
    try {
      const res = await api.analyzeLocation(code, refresh);
      setAnalysis(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze location');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLocationAnalysis('MAA', false);
  }, []);

  const handleUseCurrentLocation = () => {
    setGeoMessage(null);
    setNearestCandidate(null);
    if (!navigator.geolocation) {
      setGeoMessage('Browser geolocation is unavailable. Please search and select an airport or railway station manually.');
      return;
    }
    setGeoMessage('Requesting browser location permission...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await api.findNearestLocation(
            pos.coords.latitude,
            pos.coords.longitude,
            typeFilter === 'ALL' ? undefined : typeFilter
          );
          if (res.data.nearest) {
            setNearestCandidate(res.data.nearest);
            setGeoMessage(
              `Detected coordinates (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}). Nearest supported hub: ${res.data.nearest.name} (${res.data.nearest.code}, ${res.data.nearest.distanceKm ?? '?'} km away). Confirm to load.`
            );
          } else {
            setGeoMessage('No nearby supported hub found. Please search manually.');
          }
        } catch {
          setGeoMessage('Could not resolve nearest hub from coordinates. Please select manually.');
        }
      },
      () => {
        setGeoMessage('Location permission denied. You can search and select any airport or railway station manually.');
      },
      { timeout: 8000 }
    );
  };

  return (
    <Card
      title="Location Selection & Live Disruption Intelligence"
      headerAction={
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <DataSourceTag label="LIVE DATA" />
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw size={14} />}
            onClick={() => void loadLocationAnalysis(selectedCode, true)}
            disabled={loading || !selectedCode}
          >
            {loading ? 'Refreshing...' : 'Refresh Location'}
          </Button>
        </div>
      }
    >
      {/* Search & Geolocation Bar */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 280px' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search airport or railway station by name or code (e.g., MAA, BLR, MAS, SBC)..."
              style={{
                width: '100%',
                padding: '9px 12px 9px 32px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border-strong)',
                background: 'var(--color-surface)',
                fontSize: 'var(--text-sm)',
              }}
            />
          </div>

          <select
            className="select-input"
            aria-label="Filter location transport type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'AIRPORT' | 'RAILWAY')}
          >
            <option value="ALL">All Hubs (Air + Rail)</option>
            <option value="AIRPORT">Airports Only</option>
            <option value="RAILWAY">Railway Stations Only</option>
          </select>

          <Button
            variant="secondary"
            size="sm"
            icon={<Navigation size={14} />}
            onClick={handleUseCurrentLocation}
          >
            Use My Current Location
          </Button>
        </div>

        {/* Quick Hub Chips */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', fontWeight: 600 }}>Quick Hubs:</span>
          {QUICK_HUBS.map((hub) => (
            <button
              key={hub.code}
              type="button"
              onClick={() => void loadLocationAnalysis(hub.code, true)}
              style={{
                padding: '4px 10px',
                borderRadius: 99,
                fontSize: '0.72rem',
                fontWeight: 600,
                border: selectedCode === hub.code ? '1px solid var(--color-primary)' : '1px solid var(--color-border-strong)',
                background: selectedCode === hub.code ? 'var(--color-primary-light)' : 'var(--color-surface-alt)',
                color: selectedCode === hub.code ? 'var(--color-primary)' : 'var(--color-text-secondary)',
              }}
            >
              {hub.label}
            </button>
          ))}
        </div>

        {/* Search Dropdown Results when user types */}
        {query.trim().length > 0 && results.length > 0 && (
          <div style={{ border: '1px solid var(--color-border-strong)', borderRadius: 'var(--radius-md)', background: 'var(--color-surface)', padding: 6, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 6 }}>
            {results.map((loc) => (
              <button
                key={loc.code}
                type="button"
                onClick={() => {
                  setQuery('');
                  void loadLocationAnalysis(loc.code, true);
                }}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  background: selectedCode === loc.code ? 'var(--color-primary-light)' : 'var(--color-surface-alt)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                    {loc.code} · {loc.name}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>
                    {loc.type} ({loc.latitude.toFixed(2)}, {loc.longitude.toFixed(2)})
                  </div>
                </div>
                {loc.type === 'AIRPORT' ? <Plane size={14} /> : <Train size={14} />}
              </button>
            ))}
          </div>
        )}

        {/* Geolocation Confirmation */}
        {geoMessage && (
          <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-info-bg)', border: '1px solid #a5f3fc', fontSize: 'var(--text-xs)', color: 'var(--color-info-text)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span>{geoMessage}</span>
            {nearestCandidate && (
              <Button
                variant="primary"
                size="sm"
                icon={<CheckCircle2 size={14} />}
                onClick={() => {
                  const code = nearestCandidate.code;
                  setNearestCandidate(null);
                  setGeoMessage(null);
                  void loadLocationAnalysis(code, true);
                }}
              >
                Confirm {nearestCandidate.code}
              </Button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-critical-bg)', color: 'var(--color-critical-text)', fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: 14 }}>
          {error}
        </div>
      )}

      {loading && !analysis ? (
        <div className="grid-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : analysis && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* 1. Selected Location + 2. Current Weather + 3. Weather Risk */}
          <div className="grid-3">
            <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Selected Location</span>
                <StatusBadge variant="info" dot={false}>{analysis.selectedLocation.type}</StatusBadge>
              </div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={16} color="var(--color-primary)" />
                {analysis.selectedLocation.code} — {analysis.selectedLocation.name}
              </div>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginTop: 6 }}>
                Coordinates: {analysis.selectedLocation.latitude.toFixed(4)}, {analysis.selectedLocation.longitude.toFixed(4)}
                {analysis.selectedLocation.icaoCode ? ` · ICAO: ${analysis.selectedLocation.icaoCode}` : ''}
              </p>
            </div>

            <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Current Weather</span>
                <DataSourceTag label={analysis.currentWeather?.dataTag ?? 'UNAVAILABLE'} />
              </div>
              {analysis.currentWeather ? (
                <>
                  <div style={{ fontSize: 'var(--text-lg)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CloudRain size={18} color="var(--color-info)" />
                    {analysis.currentWeather.temperatureC}°C · {analysis.currentWeather.weatherCondition}
                  </div>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8, fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                    <span>Rain: <strong>{analysis.currentWeather.rainMm} mm</strong></span>
                    <span><Wind size={12} style={{ verticalAlign: 'middle' }} /> <strong>{analysis.currentWeather.windSpeedKmh} km/h</strong> (gust {analysis.currentWeather.windGustsKmh})</span>
                    <span><Eye size={12} style={{ verticalAlign: 'middle' }} /> <strong>{(analysis.currentWeather.visibilityMeters / 1000).toFixed(1)} km</strong></span>
                  </div>
                </>
              ) : (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>Weather observation unavailable.</p>
              )}
            </div>

            <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface-alt)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase' }}>Weather Risk</span>
                <StatusBadge
                  variant={
                    analysis.weatherRisk.riskLevel === 'SEVERE' || analysis.weatherRisk.riskLevel === 'HIGH'
                      ? 'critical'
                      : analysis.weatherRisk.riskLevel === 'MODERATE'
                      ? 'warning'
                      : 'success'
                  }
                  dot={false}
                >
                  {analysis.weatherRisk.riskLevel}
                </StatusBadge>
              </div>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-primary)', marginBottom: 4 }}>
                {analysis.weatherRisk.impactExplanation}
              </p>
              <p style={{ fontSize: '0.68rem', color: 'var(--color-text-secondary)' }}>
                Window: {analysis.weatherRisk.expectedWindow}
              </p>
            </div>
          </div>

          {/* Aviation METAR/TAF (if Airport) */}
          {analysis.selectedLocation.type === 'AIRPORT' && (
            <div style={{ padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>Aviation Weather (METAR / TAF)</span>
                <DataSourceTag label={analysis.aviationWeather.dataStatus === 'LIVE' ? 'LIVE DATA' : analysis.aviationWeather.dataStatus === 'CACHED' ? 'CACHED DATA' : 'UNAVAILABLE'} />
              </div>
              {analysis.aviationWeather.metarRaw ? (
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--color-text-primary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div><strong>METAR ({analysis.aviationWeather.flightCategory ?? 'N/A'}):</strong> {analysis.aviationWeather.metarRaw}</div>
                  {analysis.aviationWeather.tafRaw && <div><strong>TAF:</strong> {analysis.aviationWeather.tafRaw}</div>}
                </div>
              ) : (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                  {analysis.aviationWeather.errorMessage ?? 'METAR/TAF unavailable.'}
                </p>
              )}
            </div>
          )}

          {/* 4. Transport Status & 5. Confirmed vs Potential Disruptions */}
          <div className="grid-2">
            <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700 }}>Live Transport Status ({analysis.transportStatus.liveProvider.providerName})</span>
                <DataSourceTag label={analysis.transportStatus.liveProvider.providerStatus} />
              </div>
              {analysis.transportStatus.liveProvider.requiredConfig ? (
                <div style={{ padding: '8px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface-alt)', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 10 }}>
                  {analysis.transportStatus.liveProvider.requiredConfig}
                </div>
              ) : null}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Internal RESQ AI Hub Services</span>
                <DataSourceTag label="SIMULATED RESULT" />
              </div>
              {analysis.impactSummary.internalServicesCount === 0 ? (
                <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  No internal operator services seeded for {analysis.selectedLocation.code}.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--text-xs)' }}>
                  {analysis.transportStatus.internalSimulatedServices.flights.slice(0, 4).map((f) => (
                    <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span><strong>{f.flightNumber}</strong> ({f.origin}→{f.destination})</span>
                      <span>{f.status} {f.delayMinutes > 0 ? `+${f.delayMinutes}m` : ''}</span>
                    </div>
                  ))}
                  {analysis.transportStatus.internalSimulatedServices.trains.slice(0, 4).map((t) => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span><strong>{t.trainNumber}</strong> ({t.origin}→{t.destination})</span>
                      <span>{t.status} {t.delayMinutes > 0 ? `+${t.delayMinutes}m` : ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
              <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, marginBottom: 8 }}>
                Confirmed vs Potential Disruptions
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-critical-text)', marginBottom: 4 }}>
                    CONFIRMED DISRUPTIONS ({analysis.confirmedDisruptions.length})
                  </div>
                  {analysis.confirmedDisruptions.length === 0 ? (
                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>None reported from operational records.</p>
                  ) : (
                    analysis.confirmedDisruptions.map((d) => (
                      <div key={d.id} style={{ fontSize: 'var(--text-xs)', marginBottom: 2 }}>
                        <AlertTriangle size={12} style={{ verticalAlign: 'middle', color: 'var(--color-critical)' }} /> <strong>{d.code}</strong>: {d.title} ({d.severity})
                      </div>
                    ))
                  )}
                </div>

                <div>
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--color-warning-text)', marginBottom: 4 }}>
                    POTENTIAL DISRUPTIONS &amp; PREDICTED RISKS ({analysis.potentialDisruptions.length})
                  </div>
                  {analysis.potentialDisruptions.length === 0 ? (
                    <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>No weather-driven disruption risks detected.</p>
                  ) : (
                    analysis.potentialDisruptions.map((p, idx) => (
                      <div key={idx} style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: 4 }}>
                        <ShieldAlert size={12} style={{ verticalAlign: 'middle', color: 'var(--color-warning)' }} /> <strong>{p.title}</strong> ({p.riskLevel}) — {p.evidence} <em>({p.note})</em>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 6. Recommended Actions & 7. Data Sources + Primary CTA */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--color-text-secondary)' }}>Sources:</span>
              {analysis.dataSources.map((s) => (
                <span key={s.name} style={{ fontSize: '0.7rem', color: 'var(--color-text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {s.name} <DataSourceTag label={s.status} />
                </span>
              ))}
            </div>

            {onAnalyzeWithResq && (
              <Button
                variant="primary"
                size="sm"
                icon={<Sparkles size={14} />}
                onClick={() =>
                  onAnalyzeWithResq({
                    locationCode: analysis.selectedLocation.code,
                    description:
                      analysis.weatherRisk.riskLevel !== 'LOW'
                        ? `${analysis.weatherRisk.riskLevel} weather risk (${analysis.currentWeather?.weatherCondition ?? 'adverse weather'}) at ${analysis.selectedLocation.name} (${analysis.selectedLocation.code}): ${analysis.weatherRisk.impactExplanation}`
                        : `Operational disruption evaluation at ${analysis.selectedLocation.name} (${analysis.selectedLocation.code})`,
                  })
                }
              >
                Analyze Disruption with RESQ AI
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
