import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Database, KeyRound, Radio, RotateCcw, Save, ShieldCheck, Sliders, UserCog } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMonitor } from '../context/MonitorContext';
import { useToast } from '../context/ToastContext';
import { DemoBadge } from '../components/Badges';

export default function SettingsPage() {
  const { user, updateUser } = useAuth();
  const { bumpVersion, refreshStatus } = useMonitor();
  const { addToast } = useToast();

  const [form, setForm] = useState({
    organization_name: 'Vyroxis SOC Lab',
    detection_sensitivity: '0.0',
    demo_interval_seconds: '2.5',
    auto_incident_high: 'true',
    demo_mode_enabled: 'true',
    monitoring_mode: 'demo',
    alert_min_severity: 'Low',
    critical_alert_banner: 'true',
    scapy_interface: 'auto',
  });
  const [account, setAccount] = useState({
    full_name: user?.full_name || '',
    email: user?.email || '',
  });
  const [passwords, setPasswords] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [scapy, setScapy] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [resetting, setResetting] = useState(false);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    setAccount({ full_name: user?.full_name || '', email: user?.email || '' });
  }, [user?.full_name, user?.email]);

  const loadSettings = useCallback(async () => {
    try {
      const { data } = await api.get('/settings');
      setForm((prev) => ({
        ...prev,
        ...data.settings,
        monitoring_mode: data.settings?.monitoring_mode || (data.settings?.demo_mode_enabled === 'false' ? 'authorized' : 'demo'),
      }));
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
      const payload = {
        ...form,
        demo_mode_enabled: form.monitoring_mode === 'demo' ? 'true' : 'false',
      };
      const { data } = await api.put('/settings', payload);
      setForm((prev) => ({ ...prev, ...data.settings }));
      addToast('Monitoring and alert settings saved to SQLite database.', 'success');
      refreshStatus();
    } catch (err) {
      addToast(err?.response?.data?.error || 'Admin access required to update settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAccountSave = async (e) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const { data } = await api.put('/auth/account', account);
      updateUser(data.user);
      addToast(data.message, 'success');
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to update account info', 'error');
    } finally {
      setSavingAccount(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (passwords.new_password !== passwords.confirm_password) {
      addToast('New password and confirmation do not match.', 'error');
      return;
    }
    setChangingPw(true);
    try {
      const { data } = await api.post('/auth/change-password', passwords);
      setPasswords({ current_password: '', new_password: '', confirm_password: '' });
      addToast(data.message, 'success');
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to change password', 'error');
    } finally {
      setChangingPw(false);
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
      {/* Left Column: Monitoring & Alert Settings + Account */}
      <div className="space-y-6 xl:col-span-7">
        <form onSubmit={handleSave} className="soc-panel p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.09] pb-4">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-sky-300" />
              <h2 className="font-display text-base font-semibold text-white">Monitoring &amp; Alert Preferences</h2>
            </div>
            {!isAdmin && (
              <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                Read-only (Analyst)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="soc-label">Organization / SOC Lab Name</label>
              <input
                className="soc-input text-sm"
                disabled={!isAdmin}
                value={form.organization_name}
                onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
              />
            </div>

            <div>
              <label className="soc-label">Monitoring Mode</label>
              <select
                id="monitoring-mode-select"
                className="soc-select w-full text-sm"
                disabled={!isAdmin}
                value={form.monitoring_mode}
                onChange={(e) => setForm({ ...form, monitoring_mode: e.target.value })}
              >
                <option value="demo">Demo Mode (Simulated DEMO DATA)</option>
                <option value="authorized">Authorized Monitoring Mode (Read-only Scapy)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="soc-label">
                ML Sensitivity ({form.detection_sensitivity})
              </label>
              <input
                type="range"
                min="-0.10"
                max="0.10"
                step="0.01"
                disabled={!isAdmin}
                value={form.detection_sensitivity}
                onChange={(e) => setForm({ ...form, detection_sensitivity: e.target.value })}
                className="w-full accent-sky-400"
              />
              <p className="mt-1 text-[11px] text-zinc-500">
                Negative = stricter · Positive = more sensitive
              </p>
            </div>

            <div>
              <label className="soc-label">Event Interval (Seconds)</label>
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

            <div>
              <label className="soc-label">Min Alert Severity</label>
              <select
                id="alert-min-severity-select"
                className="soc-select w-full text-sm"
                disabled={!isAdmin}
                value={form.alert_min_severity}
                onChange={(e) => setForm({ ...form, alert_min_severity: e.target.value })}
              >
                <option value="Low">Low &amp; above</option>
                <option value="Medium">Medium &amp; above</option>
                <option value="High">High &amp; above</option>
                <option value="Critical">Critical only</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-white/[0.09] bg-white/[0.03] p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
              <Bell className="h-3.5 w-3.5" /> Alert Automation
            </p>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={form.auto_incident_high === 'true'}
                onChange={(e) => setForm({ ...form, auto_incident_high: e.target.checked ? 'true' : 'false' })}
                className="mt-0.5 rounded border-white/25 bg-black/55 accent-sky-400"
              />
              <div>
                <p className="text-xs font-semibold text-white">Auto-escalate High severity threats to Incidents</p>
                <p className="text-[11px] text-zinc-400">Critical threats always auto-create an incident record.</p>
              </div>
            </label>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={form.critical_alert_banner === 'true'}
                onChange={(e) => setForm({ ...form, critical_alert_banner: e.target.checked ? 'true' : 'false' })}
                className="mt-0.5 rounded border-white/25 bg-black/55 accent-sky-400"
              />
              <div>
                <p className="text-xs font-semibold text-white">Highlight unresolved Critical alerts</p>
                <p className="text-[11px] text-zinc-400">Displays red left-border visual callouts in Threat Alerts.</p>
              </div>
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button type="submit" id="save-settings-btn" disabled={!isAdmin || saving} className="soc-btn-primary text-xs">
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>

        {/* Account Information Form */}
        <form onSubmit={handleAccountSave} className="soc-panel p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-white/[0.09] pb-3">
            <UserCog className="h-4 w-4 text-emerald-300" />
            <h2 className="font-display text-base font-semibold text-white">Account Information</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="soc-label">Full Name</label>
              <input
                id="account-fullname-input"
                className="soc-input text-sm"
                required
                minLength={2}
                maxLength={80}
                value={account.full_name}
                onChange={(e) => setAccount({ ...account, full_name: e.target.value })}
              />
            </div>
            <div>
              <label className="soc-label">Email Address</label>
              <input
                id="account-email-input"
                type="email"
                className="soc-input text-sm"
                required
                value={account.email}
                onChange={(e) => setAccount({ ...account, email: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" id="save-account-btn" disabled={savingAccount} className="soc-btn-ghost text-xs">
              <Save className="h-3.5 w-3.5" /> {savingAccount ? 'Updating...' : 'Update Account'}
            </button>
          </div>
        </form>
      </div>

      {/* Right Column: Password, Scapy Diagnostics, Account Card, Reset Demo */}
      <div className="space-y-5 xl:col-span-5">
        <form onSubmit={handlePasswordChange} className="soc-panel p-5 space-y-3.5">
          <div className="flex items-center gap-2 border-b border-white/[0.09] pb-3">
            <KeyRound className="h-4 w-4 text-sky-300" />
            <h3 className="font-display text-sm font-semibold text-white">Change Password</h3>
          </div>
          <div>
            <label className="soc-label">Current Password</label>
            <input
              id="pw-current-input"
              type="password"
              required
              autoComplete="current-password"
              className="soc-input text-sm"
              value={passwords.current_password}
              onChange={(e) => setPasswords({ ...passwords, current_password: e.target.value })}
            />
          </div>
          <div>
            <label className="soc-label">New Password (min 8 chars)</label>
            <input
              id="pw-new-input"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="soc-input text-sm"
              value={passwords.new_password}
              onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })}
            />
          </div>
          <div>
            <label className="soc-label">Confirm New Password</label>
            <input
              id="pw-confirm-input"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="soc-input text-sm"
              value={passwords.confirm_password}
              onChange={(e) => setPasswords({ ...passwords, confirm_password: e.target.value })}
            />
          </div>
          <button type="submit" id="change-password-btn" disabled={changingPw} className="soc-btn-primary text-xs w-full">
            {changingPw ? 'Updating Password...' : 'Change Password'}
          </button>
        </form>

        <div className="soc-panel p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
              <Radio className="h-4 w-4 text-emerald-300" /> Scapy Network Sensor Status
            </h3>
            <DemoBadge compact />
          </div>
          <div className="rounded-lg border border-white/[0.09] bg-white/[0.03] p-3.5 text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-zinc-400">Scapy Installed</span>
              <span className={scapy?.installed ? 'text-emerald-300 font-mono' : 'text-amber-300 font-mono'}>
                {scapy?.installed ? `Yes (${scapy.version})` : 'Not detected'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Capture Mode</span>
              <span className="font-mono text-zinc-200">{scapy?.mode || 'demo_fallback'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Raw Socket Privilege</span>
              <span className="font-mono text-zinc-100">{scapy?.has_capture_privileges ? 'Granted' : 'Unprivileged (Safe)'}</span>
            </div>
            {scapy?.interfaces?.length > 0 && (
              <div>
                <span className="text-zinc-400 block mb-1">Detected Interfaces</span>
                <p className="font-mono text-[11px] text-zinc-300">{scapy.interfaces.join(', ')}</p>
              </div>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-400">{scapy?.message}</p>
        </div>

        <div className="soc-panel p-5 space-y-1.5">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-sky-300" /> Signed-In Operator
          </h3>
          <p className="text-sm font-semibold text-white">{user?.full_name}</p>
          <p className="font-mono text-xs text-zinc-400">{user?.email}</p>
          <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">Role: {user?.role}</p>
        </div>

        <div className="soc-panel border-red-500/25 p-5 space-y-3">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white">
            <Database className="h-4 w-4 text-red-400" /> Demo Database Reset
          </h3>
          <p className="text-xs text-zinc-400">
            Clear current network events, threats, alerts, incidents, and simulated blocks, then re-seed 80 fresh ML-scored <strong className="text-zinc-200">DEMO DATA</strong> records.
          </p>
          <button
            type="button"
            id="reset-demo-btn"
            disabled={!isAdmin || resetting}
            onClick={handleResetDemo}
            className="soc-btn-danger text-xs w-full"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resetting ? 'Resetting Database...' : 'RESET DEMO'}
          </button>
        </div>
      </div>
    </div>
  );
}
