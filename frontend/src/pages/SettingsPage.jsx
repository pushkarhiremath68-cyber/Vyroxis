import React, { useCallback, useEffect, useState } from 'react';
import { Database, Radio, RotateCcw, Save, ShieldCheck, Sliders } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMonitor } from '../context/MonitorContext';
import { useToast } from '../context/ToastContext';
import { DemoBadge } from '../components/Badges';

export default function SettingsPage() {
  const { user } = useAuth();
  const { bumpVersion, refreshStatus } = useMonitor();
  const { addToast } = useToast();

  const [form, setForm] = useState({
    organization_name: 'Vyroxis SOC Lab',
    detection_sensitivity: '0.0',
    demo_interval_seconds: '2.5',
    auto_incident_high: 'true',
    demo_mode_enabled: 'true',
    scapy_interface: 'auto',
  });
  const [scapy, setScapy] = useState(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const isAdmin = user?.role === 'admin';

  const loadSettings = useCallback(async () => {
    try {
      const { data } = await api.get('/settings');
      setForm((prev) => ({ ...prev, ...data.settings }));
      setScapy(data.scapy);
    } catch {
      addToast('Failed to load settings', 'error');
    }
  }, [addToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data } = await api.put('/settings', form);
      setForm((prev) => ({ ...prev, ...data.settings }));
      addToast('Platform settings saved to SQLite database.', 'success');
      refreshStatus();
    } catch (err) {
      addToast(err?.response?.data?.error || 'Admin access required to update settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    if (!window.confirm('Reset all events, threats, alerts, incidents, and re-seed 80 fresh DEMO DATA events?')) {
      return;
    }
    setResetting(true);
    try {
      const { data } = await api.post('/settings/reset-demo-data');
      addToast(data.message, 'success');
      bumpVersion();
      refreshStatus();
    } catch (err) {
      addToast(err?.response?.data?.error || 'Reset failed', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Main Settings Form */}
      <form onSubmit={handleSave} className="soc-panel p-6 xl:col-span-7 space-y-5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cyber-blue" />
            <h2 className="font-display text-base font-semibold text-white">Detection &amp; Platform Configuration</h2>
          </div>
          {!isAdmin && (
            <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              Read-only (Analyst)
            </span>
          )}
        </div>

        <div>
          <label className="soc-label">Organization / SOC Lab Name</label>
          <input
            className="soc-input text-sm"
            disabled={!isAdmin}
            value={form.organization_name}
            onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="soc-label">
              ML Detection Sensitivity ({form.detection_sensitivity})
            </label>
            <input
              type="range"
              min="-0.10"
              max="0.10"
              step="0.01"
              disabled={!isAdmin}
              value={form.detection_sensitivity}
              onChange={(e) => setForm({ ...form, detection_sensitivity: e.target.value })}
              className="w-full accent-cyber-blue"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Negative = stricter (fewer alerts) · Positive = more sensitive
            </p>
          </div>

          <div>
            <label className="soc-label">Demo Event Interval (Seconds)</label>
            <input
              type="number"
              min="1"
              max="30"
              step="0.5"
              disabled={!isAdmin}
              className="soc-input font-mono text-sm"
              value={form.demo_interval_seconds}
              onChange={(e) => setForm({ ...form, demo_interval_seconds: e.target.value })}
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-800 bg-navy-950/60 p-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={form.auto_incident_high === 'true'}
              onChange={(e) => setForm({ ...form, auto_incident_high: e.target.checked ? 'true' : 'false' })}
              className="mt-0.5 rounded border-slate-600 bg-navy-950 text-cyber-blue"
            />
            <div>
              <p className="text-xs font-semibold text-white">Auto-escalate High severity threats to Incidents</p>
              <p className="text-[11px] text-slate-400">Critical threats always auto-create an incident record.</p>
            </div>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={form.demo_mode_enabled === 'true'}
              onChange={(e) => setForm({ ...form, demo_mode_enabled: e.target.checked ? 'true' : 'false' })}
              className="mt-0.5 rounded border-slate-600 bg-navy-950 text-cyber-green"
            />
            <div>
              <p className="text-xs font-semibold text-white">Enable safe Demo Mode simulation fallback</p>
              <p className="text-[11px] text-slate-400">Keeps all monitoring workflows operational without privileged raw sockets.</p>
            </div>
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button type="submit" disabled={!isAdmin || saving} className="soc-btn-primary text-xs">
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Configuration'}
          </button>
        </div>
      </form>

      {/* Right Column: Scapy Diagnostics, Account, Reset */}
      <div className="space-y-5 xl:col-span-5">
        <div className="soc-panel p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
              <Radio className="h-4 w-4 text-cyber-green" /> Scapy Network Sensor Status
            </h3>
            <DemoBadge compact />
          </div>
          <div className="rounded-lg border border-slate-800 bg-navy-950/70 p-3.5 text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-400">Scapy Installed</span>
              <span className={scapy?.installed ? 'text-cyber-green font-mono' : 'text-amber-300 font-mono'}>
                {scapy?.installed ? `Yes (${scapy.version})` : 'Not detected'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Capture Mode</span>
              <span className="font-mono text-sky-300">{scapy?.mode || 'demo_fallback'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Raw Socket Privilege</span>
              <span className="font-mono text-slate-200">{scapy?.has_capture_privileges ? 'Granted' : 'Unprivileged (Safe)'}</span>
            </div>
            {scapy?.interfaces?.length > 0 && (
              <div>
                <span className="text-slate-400 block mb-1">Detected Interfaces</span>
                <p className="font-mono text-[11px] text-slate-300">{scapy.interfaces.join(', ')}</p>
              </div>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">{scapy?.message}</p>
        </div>

        <div className="soc-panel p-5 space-y-2">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-cyber-blue" /> Signed-In Operator
          </h3>
          <p className="text-sm font-semibold text-white">{user?.full_name}</p>
          <p className="font-mono text-xs text-slate-400">{user?.email}</p>
          <p className="font-mono text-[10px] uppercase tracking-wider text-cyber-green">Role: {user?.role}</p>
        </div>

        <div className="soc-panel border-red-500/25 p-5 space-y-3">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Database className="h-4 w-4 text-red-400" /> Demo Database Reset
          </h3>
          <p className="text-xs text-slate-400">
            Clear current network events, threats, alerts, incidents, and simulated blocks, then re-seed 80 fresh ML-scored <strong className="text-sky-300">DEMO DATA</strong> records.
          </p>
          <button
            type="button"
            disabled={!isAdmin || resetting}
            onClick={handleResetDemo}
            className="soc-btn-danger text-xs w-full"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? 'Resetting Database...' : 'Reset & Re-Seed Demo Data'}
          </button>
        </div>
      </div>
    </div>
  );
}
