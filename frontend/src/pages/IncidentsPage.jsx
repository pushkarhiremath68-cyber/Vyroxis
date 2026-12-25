import React, { useCallback, useEffect, useState } from 'react';
import { History, ShieldAlert, ShieldBan, ShieldCheck, Unlock } from 'lucide-react';
import api from '../services/api';
import { useMonitor } from '../context/MonitorContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/format';
import { DemoBadge, SeverityBadge, StatusBadge } from '../components/Badges';
import Pagination from '../components/Pagination';
import Modal from '../components/Modal';

const ACTION_OPTIONS = [
  'Simulate IP Block',
  'Rate Limit Source',
  'Isolate Host (Simulated)',
  'Flag for Deep Packet Review',
  'Increase Logging Verbosity',
];

export default function IncidentsPage() {
  const { dataVersion, bumpVersion } = useMonitor();
  const { addToast } = useToast();

  const [tab, setTab] = useState('incidents');
  const [incidents, setIncidents] = useState([]);
  const [counts, setCounts] = useState({ open: 0, investigating: 0, contained: 0, resolved: 0 });
  const [pagination, setPagination] = useState({ page: 1, per_page: 10, total: 0, pages: 1 });
  const [statusFilter, setStatusFilter] = useState('All');

  const [responses, setResponses] = useState([]);
  const [blockedIps, setBlockedIps] = useState([]);

  const [selected, setSelected] = useState(null);
  const [editStatus, setEditStatus] = useState('Investigating');
  const [editNotes, setEditNotes] = useState('');
  const [actionType, setActionType] = useState('Simulate IP Block');
  const [actionTargetIp, setActionTargetIp] = useState('');
  const [actionNotes, setActionNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadIncidents = useCallback(async (page = 1) => {
    const { data } = await api.get('/incidents', {
      params: { page, per_page: 10, status: statusFilter !== 'All' ? statusFilter : undefined },
    });
    setIncidents(data.items);
    setCounts(data.counts);
    setPagination(data.pagination);
  }, [statusFilter]);

  const loadResponses = useCallback(async () => {
    const { data } = await api.get('/responses');
    setResponses(data.items);
    setBlockedIps(data.blocked_ips);
  }, []);

  useEffect(() => {
    loadIncidents(1);
    loadResponses();
  }, [loadIncidents, loadResponses, dataVersion]);

  const openIncident = async (id) => {
    try {
      const { data } = await api.get(`/incidents/${id}`);
      setSelected(data);
      setEditStatus(data.status);
      setEditNotes(data.investigation_notes || '');
      setActionTargetIp(data.source_ip || '');
      setActionNotes('');
    } catch {
      addToast('Could not load incident details', 'error');
    }
  };

  const handleUpdateIncident = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await api.patch(`/incidents/${selected.id}`, {
        status: editStatus,
        investigation_notes: editNotes,
      });
      addToast(`Incident INC-${selected.id} marked as ${editStatus}.`, 'success');
      bumpVersion();
      await openIncident(selected.id);
    } catch (err) {
      addToast(err?.response?.data?.error || 'Update failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveAction = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const { data } = await api.post(`/incidents/${selected.id}/actions`, {
        action_type: actionType,
        target_ip: actionTargetIp.trim() || undefined,
        notes: actionNotes.trim(),
      });
      addToast(data.message, 'success');
      bumpVersion();
      await openIncident(selected.id);
      loadResponses();
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to record defensive action', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUnblockIp = async (ip) => {
    try {
      await api.post('/responses/simulate-block', {
        target_ip: ip,
        unblock: true,
        notes: 'Simulated block removed by administrator.',
      });
      addToast(`Removed simulated block for ${ip}.`, 'info');
      bumpVersion();
      loadResponses();
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to unblock IP', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Safety Disclaimer Banner */}
      <div className="rounded-xl border border-white/[0.14] bg-white/[0.04] px-4 py-3 text-xs text-zinc-200 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-white">Safe Simulation Mode:</strong> Defensive actions and IP blocks are simulated strictly inside the Vyroxis database. No live firewall rules or network interfaces are modified.
        </span>
        <DemoBadge compact />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ['Open Incidents', counts.open, 'text-red-400'],
          ['Investigating', counts.investigating, 'text-amber-300'],
          ['Contained', counts.contained, 'text-zinc-200'],
          ['Blocked IPs (Sim)', blockedIps.length, 'text-white'],
        ].map(([label, val, cls]) => (
          <div key={label} className="soc-panel p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-400">{label}</p>
            <p className={`mt-1.5 font-display text-2xl font-bold ${cls}`}>{val}</p>
          </div>
        ))}
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-white/[0.14] bg-black/55 p-1">
          <button
            type="button"
            onClick={() => setTab('incidents')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'incidents' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" /> Incidents Queue
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === 'history' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" /> Response History &amp; Blocked IPs
          </button>
        </div>

        {tab === 'incidents' && (
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="soc-select text-xs">
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Investigating">Investigating</option>
            <option value="Contained">Contained</option>
            <option value="Resolved">Resolved</option>
          </select>
        )}
      </div>

      {tab === 'incidents' ? (
        <div className="soc-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-white/[0.09] bg-white/[0.03]">
                <tr>
                  <th className="soc-table-th">ID</th>
                  <th className="soc-table-th">Title</th>
                  <th className="soc-table-th">Source IP</th>
                  <th className="soc-table-th">Severity</th>
                  <th className="soc-table-th">Status</th>
                  <th className="soc-table-th">Actions</th>
                  <th className="soc-table-th">Updated</th>
                  <th className="soc-table-th text-right">Respond</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {incidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-white/[0.045] transition-colors">
                    <td className="soc-table-td font-mono text-xs text-zinc-400">INC-{inc.id}</td>
                    <td className="soc-table-td text-xs font-medium text-white max-w-[230px] truncate">{inc.title}</td>
                    <td className="soc-table-td font-mono text-xs">
                      <span className="text-zinc-200">{inc.source_ip || '—'}</span>
                      {inc.source_ip_blocked && (
                        <span className="ml-2 rounded bg-red-500/15 border border-red-500/35 px-1.5 py-0.5 text-[9px] text-red-300">
                          BLOCKED
                        </span>
                      )}
                    </td>
                    <td className="soc-table-td"><SeverityBadge level={inc.severity} /></td>
                    <td className="soc-table-td"><StatusBadge status={inc.status} /></td>
                    <td className="soc-table-td font-mono text-xs text-zinc-300">{inc.actions_count || 0}</td>
                    <td className="soc-table-td font-mono text-xs text-zinc-400">{formatDateTime(inc.updated_at)}</td>
                    <td className="soc-table-td text-right">
                      <button
                        type="button"
                        onClick={() => openIncident(inc.id)}
                        className="soc-btn-primary py-1.5 px-3 text-xs"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
                {incidents.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-xs text-zinc-500">
                      No incidents found for the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination
            page={pagination.page}
            pages={pagination.pages}
            total={pagination.total}
            perPage={pagination.per_page}
            onPageChange={(p) => loadIncidents(p)}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Active Simulated Blocked IPs */}
          <div className="soc-panel p-5 xl:col-span-4">
            <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white mb-3">
              <ShieldBan className="h-4 w-4 text-red-400" />
              Simulated Blocked IPs
            </h3>
            {blockedIps.length === 0 ? (
              <p className="text-xs text-zinc-500 py-4">No IPs are currently blocked in demo mode.</p>
            ) : (
              <div className="space-y-2">
                {blockedIps.map((ip) => (
                  <div
                    key={ip}
                    className="flex items-center justify-between rounded-lg border border-red-500/25 bg-red-500/5 px-3 py-2.5"
                  >
                    <span className="font-mono text-xs text-red-200">{ip}</span>
                    <button
                      type="button"
                      onClick={() => handleUnblockIp(ip)}
                      className="inline-flex items-center gap-1 rounded border border-white/[0.18] bg-black/55 px-2 py-1 text-[10px] font-medium text-zinc-200 hover:border-white hover:bg-white hover:text-zinc-950 transition"
                    >
                      <Unlock className="h-3 w-3" /> Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit Log */}
          <div className="soc-panel overflow-hidden xl:col-span-8">
            <div className="border-b border-white/[0.09] px-5 py-3.5">
              <h3 className="font-display text-sm font-semibold text-white">Incident Response Action History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-white/[0.09] bg-white/[0.03]">
                  <tr>
                    <th className="soc-table-th">Action</th>
                    <th className="soc-table-th">Target IP</th>
                    <th className="soc-table-th">Status</th>
                    <th className="soc-table-th">Approved By</th>
                    <th className="soc-table-th">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {responses.map((ra) => (
                    <tr key={ra.id} className="hover:bg-white/[0.04]">
                      <td className="soc-table-td">
                        <p className="text-xs font-medium text-white">{ra.action_type}</p>
                        <p className="text-[10px] text-zinc-400 truncate max-w-[175px]">{ra.notes || ra.description}</p>
                      </td>
                      <td className="soc-table-td font-mono text-xs text-zinc-200">{ra.target_ip || '—'}</td>
                      <td className="soc-table-td"><StatusBadge status={ra.status} /></td>
                      <td className="soc-table-td text-xs text-zinc-300">{ra.approved_by_name || 'System'}</td>
                      <td className="soc-table-td font-mono text-xs text-zinc-400">{formatDateTime(ra.created_at)}</td>
                    </tr>
                  ))}
                  {responses.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-zinc-500">
                        No defensive actions recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Incident Investigation & Response Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        maxWidth="max-w-3xl"
        title={selected ? `INC-${selected.id} — ${selected.title}` : ''}
        subtitle={selected ? `Source: ${selected.source_ip || 'N/A'} · Created ${formatDateTime(selected.created_at)}` : ''}
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge level={selected.severity} />
              <StatusBadge status={selected.status} />
              <DemoBadge />
              {selected.source_ip_blocked && (
                <span className="rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-300">
                  Source IP Blocked (Simulated)
                </span>
              )}
            </div>

            <div className="rounded-xl border border-white/[0.14] bg-black/55 p-4 text-xs leading-relaxed text-zinc-100">
              {selected.description}
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* Update investigation state */}
              <form onSubmit={handleUpdateIncident} className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                  Investigation Status
                </h4>
                <div>
                  <label className="soc-label">Status</label>
                  <select className="soc-select w-full text-xs" value={editStatus} onChange={(e) => setEditStatus(e.target.value)}>
                    <option value="Open">Open</option>
                    <option value="Investigating">Investigating</option>
                    <option value="Contained">Contained</option>
                    <option value="Resolved">Resolved</option>
                  </select>
                </div>
                <div>
                  <label className="soc-label">Analyst Notes</label>
                  <textarea
                    rows={3}
                    className="soc-input text-xs resize-none"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Document investigation findings..."
                  />
                </div>
                <button type="submit" disabled={saving} className="soc-btn-primary w-full py-2 text-xs">
                  <ShieldCheck className="h-3.5 w-3.5" /> Save Investigation Update
                </button>
              </form>

              {/* Approve simulated defensive action */}
              <form onSubmit={handleApproveAction} className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                  Approve Defensive Action (Simulated)
                </h4>
                <div>
                  <label className="soc-label">Action Type</label>
                  <select className="soc-select w-full text-xs" value={actionType} onChange={(e) => setActionType(e.target.value)}>
                    {ACTION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="soc-label">Target IP</label>
                  <input
                    className="soc-input font-mono text-xs"
                    value={actionTargetIp}
                    onChange={(e) => setActionTargetIp(e.target.value)}
                    placeholder="185.220.101.34"
                  />
                </div>
                <div>
                  <label className="soc-label">Approval Notes</label>
                  <input
                    className="soc-input text-xs"
                    value={actionNotes}
                    onChange={(e) => setActionNotes(e.target.value)}
                    placeholder="Reason for simulated containment..."
                  />
                </div>
                <button type="submit" disabled={saving} className="soc-btn-green w-full py-2 text-xs">
                  <ShieldBan className="h-3.5 w-3.5" /> Execute Simulated Action
                </button>
              </form>
            </div>

            {selected.response_actions?.length > 0 && (
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  Incident Action Timeline
                </h4>
                <div className="space-y-2">
                  {selected.response_actions.map((a) => (
                    <div key={a.id} className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-white">{a.action_type}</span>
                        {a.target_ip && <span className="ml-2 font-mono text-zinc-200">{a.target_ip}</span>}
                        <p className="text-[11px] text-zinc-400 mt-0.5">{a.notes || a.description}</p>
                      </div>
                      <span className="font-mono text-[10px] text-zinc-500 shrink-0">{formatDateTime(a.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
