import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import TopHeader from './TopHeader';
import DemoModeBar from '../demo/DemoModeBar';
import '../../styles/components.css';

export default function AppShell() {
  const [demoMode, setDemoMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const fromQuery = new URLSearchParams(window.location.search).get('demo') === 'true';
    if (fromQuery) return true;
    return localStorage.getItem('resq_demo_mode') === 'true';
  });

  useEffect(() => {
    localStorage.setItem('resq_demo_mode', demoMode ? 'true' : 'false');
  }, [demoMode]);

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main-area">
        <TopHeader demoMode={demoMode} onToggleDemoMode={() => setDemoMode((v) => !v)} />
        <DemoModeBar active={demoMode} onExit={() => setDemoMode(false)} />
        <main className="page-content">
          <Outlet key={demoMode ? 'demo' : 'normal'} />
        </main>
      </div>
    </div>
  );
}
