import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, History, LayoutDashboard, LogOut, Menu, Shield, Upload, X } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Upload & Detect', to: '/upload', icon: Upload },
  { label: 'Alerts', to: '/alerts', icon: Bell },
  { label: 'History', to: '/history', icon: History },
];

const TITLES = {
  '/dashboard': 'Dashboard',
  '/upload': 'Upload & Detect',
  '/alerts': 'Alerts',
  '/history': 'Action History',
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openAlerts, setOpenAlerts] = useState(0);

  useEffect(() => {
    const uid = user?.uid || auth.currentUser?.uid;
    if (!uid) {
      setOpenAlerts(0);
      return undefined;
    }
    const q = query(collection(db, 'alerts'), where('ownerId', '==', uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setOpenAlerts(snap.docs.filter((d) => d.data()?.status === 'Open').length);
      },
      (err) => {
        if (err?.message?.includes('Missing or insufficient permissions')) {
          handleFirestoreError(err, OperationType.LIST, 'alerts');
        }
      }
    );
    return () => unsub();
  }, [user?.uid]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderSidebar = () => (
    <div className="flex h-full flex-col border-r border-white/[0.10] bg-black/65 backdrop-blur-xl">
      <div className="flex h-14 items-center justify-between border-b border-white/[0.08] px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 bg-white/[0.07]">
            <Shield className="h-4 w-4 text-white" />
          </div>
          <span className="text-base font-semibold tracking-tight text-white">Vyroxis</span>
        </div>
        <button
          type="button"
          className="rounded-md p-1 text-zinc-400 hover:text-white lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Main navigation">
        {NAV_ITEMS.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-lg border-l-2 px-3 py-2 text-sm font-medium transition-all duration-150 ${
                isActive
                  ? 'border-white bg-white/[0.11] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                  : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-white'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="flex-1 truncate">{label}</span>
            {to === '/alerts' && openAlerts > 0 && (
              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-950">
                {openAlerts}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-white/[0.08] p-3 space-y-2">
        <div className="rounded-lg border border-white/[0.10] bg-white/[0.04] px-3 py-2">
          <p className="truncate text-xs font-medium text-white">{user?.full_name || 'Operator'}</p>
          <p className="truncate text-[11px] text-zinc-400">{user?.email || ''}</p>
        </div>
        <button
          type="button"
          id="sidebar-logout-btn"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-zinc-300 transition-all duration-150 hover:bg-white/[0.07] hover:text-white active:scale-[0.98]"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  const pageTitle = TITLES[location.pathname] || 'Dashboard';

  return (
    <div className="flex min-h-[100dvh] bg-transparent text-zinc-100">
      <aside className="hidden w-60 shrink-0 lg:block sticky top-0 h-[100dvh]">
        {renderSidebar()}
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-50 w-60 max-w-[82vw] h-[100dvh]">{renderSidebar()}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-white/[0.08] bg-black/55 px-4 backdrop-blur-md sm:px-6">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.16] text-zinc-200 hover:border-white/40 hover:text-white lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>
          <h1 className="text-base font-semibold text-white">{pageTitle}</h1>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
