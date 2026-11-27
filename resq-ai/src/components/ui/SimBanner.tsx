import { FlaskConical, ShieldCheck } from 'lucide-react';
import '../../styles/components.css';

/** Displayed on pages to clearly distinguish Normal Mode (user data) vs Demo Mode (simulated). */
export default function SimBanner({ message }: { message?: string }) {
  const isDemo = typeof window !== 'undefined' && localStorage.getItem('resq_demo_mode') === 'true';
  if (!isDemo) {
    return (
      <div className="sim-banner" style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#1e3a8a' }}>
        <ShieldCheck size={14} />
        <strong>NORMAL MODE</strong>
        &nbsp;—&nbsp;
        Operating on user-uploaded schedules, live weather, and user-defined disruptions. No demo records are mixed here.
      </div>
    );
  }
  return (
    <div className="sim-banner">
      <FlaskConical size={14} />
      <strong>DEMO MODE · SIMULATED DATA</strong>
      &nbsp;—&nbsp;
      {message ?? 'This page contains isolated demonstration data. All records are clearly marked as simulated.'}
    </div>
  );
}
