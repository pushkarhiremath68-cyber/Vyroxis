import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  BrainCircuit,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  Radio,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMonitor } from '../context/MonitorContext';
import { DemoBadge } from './Badges';

const NAV_ITEMS = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Live Monitoring', to: '/monitoring', icon: Activity },
  { label: 'Threat Detection', to: '/threat-detection', icon: BrainCircuit },
  { label: 'Alerts', to: '/alerts', icon: Bell },
  { label: 'Incident Management', to: '/incidents', icon: ShieldAlert },
  { label: 'Reports', to: '/reports', icon: FileText },
  { label: 'Settings', to: '/settings', icon: Settings },
];

const PAGE_TITLES = {
  '/dashboard': { title: 'Security Operations Dashboard', subtitle: 'Autonomous telemetry overview & real-time threat posture' },
  '/monitoring': { title: 'Live Network Monitoring', subtitle: 'Real-time packet metadata inspection & anomaly filtering' },
  '/threat-detection': { title: 'AI Threat Detection Engine', subtitle: 'Isolation Forest inference, explainability & live analyzer' },
  '/alerts': { title: 'Threat Alert Console', subtitle: 'Prioritized critical notifications & triage queue' },
  '/incidents': { title: 'Incident Management & Response', subtitle: 'Investigate incidents & approve safe simulated defensive actions' },
  '/reports': { title: 'Executive Security Reports', subtitle: 'Severity analytics, recommendations & PDF / CSV exports' },
  '/settings': { title: 'Platform Settings', subtitle: 'ML sensitivity tuning, simulator controls & safe Scapy diagnostics' },
};

export default function Layout() {
  const { user, logout } = useAuth();
  const { monitorStatus, toggling, startDemo, stopDemo } = useMonitor();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pageMeta = PAGE_TITLES[location.pathname] || PAGE_TITLES['/dashboard'];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-navy-950/95 border-r border-slate-800/80">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyber-green/20 to-cyber-blue/20 border border-cyber-green/35 shadow-glowGreen">
            <ShieldCheck className="h-5 w-5 text-cyber-green" />
          </div>
          <div>
            <p className="font-display text-base font-bold tracking-tight text-white leading-none">
              Vyro<span className="text-cyber-blue">xis</span>
            </p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.2em] text-slate-400">
              SOC Platform v1.0
            </p>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 hover:text-white"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Mode Indicator */}
      <div className="px-4 pt-4">
        <div className="rounded-xl border border-slate-800 bg-navy-900/90 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <Radio
                className={`h-3.5 w-3.5 ${
                  monitorStatus.running ? 'text-cyber-green animate-pulse-subtle' : 'text-slate-500'
                }`}
              />
              {monitorStatus.running ? 'Stream Active' : 'Stream Standby'}
            </span>
            <DemoBadge compact />
          </div>
          {monitorStatus.running && (
            <p className="mt-1 font-mono text-[10px] text-cyber-green">
              +{monitorStatus.events_generated_session} events this session
            </p>
          )}
        </div>
      </div>

      {/* Navigation (8 items including Logout) */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'bg-gradient-to-r from-cyber-blue/15 to-transparent text-white border-l-2 border-cyber-blue'
                  : 'text-slate-400 border-l-2 border-transparent hover:bg-navy-900 hover:text-slate-100'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive ? 'text-cyber-blue' : 'text-slate-500 group-hover:text-slate-300'
                  }`}
                />
                <span className="truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}

        <div className="pt-3 mt-3 border-t border-slate-800/80">
          <button
            type="button"
            onClick={handleLogout}
            id="sidebar-logout-btn"
            className="flex w-full items-center gap-3 rounded-lg border-l-2 border-transparent px-3.5 py-2.5 text-sm font-medium text-slate-400 transition-all hover:bg-red-500/10 hover:text-red-300"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </nav>

      {/* Signed-in user card */}
      <div className="border-t border-slate-800/80 p-4">
        <div className="flex items-center gap-3 rounded-lg bg-navy-900/70 px-3 py-2.5 border border-slate-800">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cyber-blue/20 text-xs font-bold text-cyber-blue uppercase">
            {(user?.full_name || user?.username || 'A').slice(0, 2)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-100">{user?.full_name || user?.username}</p>
            <p className="truncate font-mono text-[10px] uppercase tracking-wider text-cyber-green">
              {user?.role || 'analyst'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-obsidian text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[82vw] h-full">{renderSidebarContent()}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-obsidian/85 px-4 py-3 backdrop-blur-lg sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-700/60 p-2 text-slate-300 hover:bg-navy-800 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="truncate font-display text-lg font-semibold text-white sm:text-xl">
                  {pageMeta.title}
                </h1>
                <DemoBadge compact />
              </div>
              <p className="hidden truncate text-xs text-slate-400 sm:block">{pageMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {monitorStatus.running ? (
              <button
                type="button"
                id="stop-demo-monitoring-btn"
                onClick={stopDemo}
                disabled={toggling}
                className="soc-btn-danger py-2 text-xs"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop Demo Monitoring
              </button>
            ) : (
              <button
                type="button"
                id="start-demo-monitoring-btn"
                onClick={startDemo}
                disabled={toggling}
                className="soc-btn-green py-2 text-xs shadow-glowGreen"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Start Demo Monitoring
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 animate-fade-in">
          <Outlet />
        </main>

        <footer className="border-t border-slate-800/60 px-6 py-3 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>Vyroxis Autonomous Cyber Threat Detection &amp; Response — Educational SOC Prototype</span>
          <span className="font-mono text-slate-400">
            Simulated events labeled <strong className="text-sky-300">DEMO DATA</strong> · No destructive network actions executed
          </span>
        </footer>
      </div>
    </div>
  );
}
