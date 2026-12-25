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
  { label: 'AI Threat Detection', to: '/threat-detection', icon: BrainCircuit },
  { label: 'Threat Alerts', to: '/alerts', icon: Bell },
  { label: 'Incident Management', to: '/incidents', icon: ShieldAlert },
  { label: 'Security Reports', to: '/reports', icon: FileText },
  { label: 'Settings', to: '/settings', icon: Settings },
];

const PAGE_TITLES = {
  '/dashboard': { title: 'Dashboard', fullTitle: 'VYROXIS Security Operations Dashboard', subtitle: 'See the Threat. Predict the Attack. Defend the Future.' },
  '/monitoring': { title: 'Live Monitoring', fullTitle: 'Live Network Monitoring', subtitle: 'Real-time packet metadata inspection & anomaly filtering' },
  '/threat-detection': { title: 'AI Threat Detection', fullTitle: 'AI Threat Detection Engine', subtitle: 'Isolation Forest inference, explainability & live analyzer' },
  '/alerts': { title: 'Threat Alerts', fullTitle: 'Threat Alerts Console', subtitle: 'Prioritized critical notifications & triage queue' },
  '/incidents': { title: 'Incidents', fullTitle: 'Incident Management & Response', subtitle: 'Investigate incidents & approve safe simulated defensive actions' },
  '/reports': { title: 'Security Reports', fullTitle: 'Security Reports & Exports', subtitle: 'Severity analytics, recommendations & PDF / CSV downloads' },
  '/settings': { title: 'Settings', fullTitle: 'Account & Platform Settings', subtitle: 'Account info, password, monitoring modes & alert preferences' },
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
    <div className="flex h-full flex-col bg-black/68 backdrop-blur-xl border-r border-white/[0.09]">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 border border-sky-400/35 transition hover:border-sky-300/60">
            <ShieldCheck className="h-5 w-5 text-sky-300" />
          </div>
          <div>
            <p className="font-display text-base font-bold tracking-tight text-white leading-none">
              VYROXIS
            </p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.22em] text-emerald-300">
              Autonomous SOC
            </p>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden rounded-lg border border-white/15 p-1.5 text-zinc-300 transition hover:bg-white hover:text-zinc-950"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode Indicator */}
      <div className="px-4 pt-4">
        <div className="rounded-xl border border-white/[0.11] bg-white/[0.03] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-200">
              <Radio
                className={`h-3.5 w-3.5 ${
                  monitorStatus.running ? 'text-emerald-400 animate-pulse-subtle' : 'text-zinc-500'
                }`}
              />
              {monitorStatus.running ? 'Monitoring Active' : 'Standby'}
            </span>
            <DemoBadge compact />
          </div>
          {monitorStatus.running && (
            <p className="mt-1 font-mono text-[10px] text-emerald-300">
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
              `group flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-all duration-150 active:scale-[0.98] ${
                isActive
                  ? 'bg-sky-500/15 text-white border-l-2 border-sky-400 shadow-[inset_0_1px_0_rgba(56,189,248,0.18)]'
                  : 'text-zinc-400 border-l-2 border-transparent hover:bg-white/[0.06] hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 ${
                    isActive ? 'text-sky-300' : 'text-zinc-500 group-hover:text-zinc-200'
                  }`}
                />
                <span className="truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}

        <div className="pt-3 mt-3 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={handleLogout}
            id="sidebar-logout-btn"
            className="group flex w-full items-center gap-3 rounded-lg border-l-2 border-transparent px-3.5 py-2.5 text-sm font-medium text-zinc-400 transition-all duration-150 hover:bg-white/[0.07] hover:text-white active:scale-[0.98]"
          >
            <LogOut className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
            <span>Logout</span>
          </button>
        </div>
      </nav>

      {/* Signed-in user card */}
      <div className="border-t border-white/[0.08] p-4">
        <div className="flex items-center gap-3 rounded-lg bg-white/[0.04] px-3 py-2.5 border border-white/[0.10]">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-zinc-950 uppercase">
            {(user?.full_name || user?.username || 'A').slice(0, 2)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{user?.full_name || user?.username}</p>
            <p className="truncate font-mono text-[10px] uppercase tracking-wider text-sky-300">
              {user?.role || 'analyst'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] bg-transparent text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 xl:w-64 shrink-0 lg:block sticky top-0 h-[100dvh]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[82vw] h-[100dvh] animate-slide-in">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Header — stays single-row on both mobile and laptop */}
        <header className="sticky top-0 z-30 flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-4 border-b border-white/[0.09] bg-[#060b16]/70 px-3 sm:px-6 backdrop-blur-xl">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.18] bg-white/[0.05] text-white transition hover:bg-white hover:text-zinc-950 active:scale-95 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-display text-base sm:text-lg font-semibold text-white">
                  <span className="sm:hidden">{pageMeta.title}</span>
                  <span className="hidden sm:inline">{pageMeta.fullTitle}</span>
                </h1>
                <span className="hidden md:inline-flex">
                  <DemoBadge compact />
                </span>
              </div>
              <p className="hidden truncate text-xs text-zinc-400 md:block">{pageMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {monitorStatus.running ? (
              <button
                type="button"
                id="stop-demo-monitoring-btn"
                onClick={stopDemo}
                disabled={toggling}
                className="soc-btn-danger min-h-[36px] px-3 sm:px-4 py-1.5 text-xs"
              >
                <Square className="h-3 w-3 fill-current shrink-0" />
                <span className="sm:hidden">Stop</span>
                <span className="hidden sm:inline">STOP MONITORING</span>
              </button>
            ) : (
              <button
                type="button"
                id="start-demo-monitoring-btn"
                onClick={startDemo}
                disabled={toggling}
                className="group soc-btn-primary min-h-[36px] px-3 sm:px-4 py-1.5 text-xs"
              >
                <Play className="h-3 w-3 fill-current shrink-0 transition-transform duration-150 group-hover:scale-110" />
                <span className="sm:hidden">Start</span>
                <span className="hidden sm:inline">START MONITORING</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 animate-fade-in max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>

        <footer className="border-t border-white/[0.08] bg-[#060b16]/55 px-4 sm:px-6 py-3 text-[11px] text-zinc-400 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 backdrop-blur-sm">
          <span>VYROXIS — See the Threat. Predict the Attack. Defend the Future.</span>
          <span className="font-mono text-[10px] sm:text-[11px] text-zinc-400">
            Simulated events labeled <strong className="text-emerald-300">DEMO DATA</strong> · Safe demo mode
          </span>
        </footer>
      </div>
    </div>
  );
}
