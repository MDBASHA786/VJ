import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppShell from './components/layout/AppShell';
import CommandCenter from './modules/command-center/CommandCenterPage';
import DisruptionManagement from './modules/disruptions/DisruptionManagementPage';
import NetworkImpact from './modules/network-impact/NetworkImpactPage';
import RecoveryPlanning from './modules/recovery-planning/RecoveryPlanningPage';
import ApprovalWorkspace from './modules/approval-workspace/ApprovalWorkspacePage';
import PassengerManagement from './modules/passengers/PassengerManagementPage';
import AssetIntelligence from './modules/asset-intelligence/AssetIntelligencePage';
import AgentActivityCenter from './modules/agent-activity/AgentActivityCenterPage';
import SystemSettings from './modules/system-settings/SystemSettingsPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<Navigate to="/command-center" replace />} />
          <Route path="command-center" element={<CommandCenter />} />
          <Route path="disruptions" element={<DisruptionManagement />} />
          <Route path="network-impact" element={<NetworkImpact />} />
          <Route path="recovery-planning" element={<RecoveryPlanning />} />
          <Route path="approval-workspace" element={<ApprovalWorkspace />} />
          <Route path="passengers" element={<PassengerManagement />} />
          <Route path="asset-intelligence" element={<AssetIntelligence />} />
          <Route path="agent-activity" element={<AgentActivityCenter />} />
          <Route path="system-settings" element={<SystemSettings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
