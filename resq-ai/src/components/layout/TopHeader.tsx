import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bell, HelpCircle, Presentation, RefreshCw } from 'lucide-react';
import VoiceAssistantButton from '../intelligence/VoiceAssistantButton';
import { NAV_ITEMS } from '../../constants/navigation';
import '../../styles/components.css';

function useCurrentModule() {
  const location = useLocation();
  return NAV_ITEMS.find(
    (item) => location.pathname === item.path || location.pathname.startsWith(item.path + '/')
  );
}

function useLiveTime() {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return time;
}

interface TopHeaderProps {
  demoMode?: boolean;
  onToggleDemoMode?: () => void;
}

export default function TopHeader({ demoMode = false, onToggleDemoMode }: TopHeaderProps) {
  const module = useCurrentModule();
  const time   = useLiveTime();

  const timeStr = time.toLocaleTimeString('en-GB', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  const dateStr = time.toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  return (
    <header className="top-header">
      {/* Breadcrumb */}
      <div className="header-breadcrumb">
        <span>RESQ AI</span>
        <span style={{ color: 'var(--color-text-muted)' }}>/</span>
        <span className="header-breadcrumb-current">
          {module?.label ?? 'Dashboard'}
        </span>
      </div>

      {/* Right cluster */}
      <div className="header-right">
        {onToggleDemoMode && (
          <button
            type="button"
            onClick={onToggleDemoMode}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 'var(--radius-full)',
              border: `1px solid ${demoMode ? 'var(--color-primary)' : 'var(--color-border-strong)'}`,
              background: demoMode ? 'var(--color-primary)' : 'var(--color-surface-alt)',
              color: demoMode ? '#ffffff' : 'var(--color-text-primary)',
              fontSize: 'var(--text-xs)',
              fontWeight: 600,
              cursor: 'pointer',
            }}
            title="Toggle Hackathon Demo Mode"
          >
            <Presentation size={13} />
            {demoMode ? 'Demo Mode: ON' : 'Demo Mode'}
          </button>
        )}

        {/* Live time */}
        <span className="header-time">
          {dateStr}&nbsp;&nbsp;{timeStr} IST
        </span>

        {/* System status pill */}
        <div className="header-status-pill">
          <span style={{
            width: 7, height: 7, borderRadius: '50%',
            background: 'var(--color-success)', display: 'inline-block',
            animation: 'pulse-dot 2s infinite',
          }} />
          Live
        </div>

        {/* Voice Controller Assistant */}
        <VoiceAssistantButton />

        {/* Notifications */}
        <button className="header-icon-btn" aria-label="Notifications" title="Notifications (3 unread)">
          <Bell size={16} />
          <span className="header-alert-dot" aria-hidden="true" />
        </button>

        {/* Help */}
        <button className="header-icon-btn" aria-label="Help" title="Help">
          <HelpCircle size={16} />
        </button>

        {/* Refresh */}
        <button className="header-icon-btn" aria-label="Refresh data" title="Refresh data">
          <RefreshCw size={16} />
        </button>
      </div>
    </header>
  );
}
