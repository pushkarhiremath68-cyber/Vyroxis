import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, Eye, Search, ShieldPlus } from 'lucide-react';
import api from '../services/api';
import { useMonitor } from '../context/MonitorContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/format';
import { DemoBadge, SeverityBadge, StatusBadge } from '../components/Badges';
import Pagination from '../components/Pagination';
import Modal from '../components/Modal';
import FeatureContributions from '../components/FeatureContributions';

export default function AlertsPage() {
  const { dataVersion, bumpVersion } = useMonitor();
  const { addToast } = useToast();

  const [alerts, setAlerts] = useState([]);
  const [counts, setCounts] = useState({ open: 0, acknowledged: 0, resolved: 0, critical_open: 0 });
  const [pagination, setPagination] = useState({ page: 1, per_page: 12, total: 0, pages: 1 });
  const [severity, setSeverity] = useState('All');
  const [status, setStatus] = useState('All');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedAlert, setSelectedAlert] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadAlerts = useCallback(async (page = 1, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get('/alerts', {
        params: {
          page,
          per_page: 12,
          severity: severity !== 'All' ? severity : undefined,
          status: status !== 'All' ? status : undefined,
          search: search || undefined,
        },
      });
      setAlerts(data.items);
      setCounts(data.counts);
      setPagination(data.pagination);
    } finally {
      setLoading(false);
    }
  }, [severity, status, search]);

  useEffect(() => {
    loadAlerts(1);
  }, [loadAlerts]);

  useEffect(() => {
    if (dataVersion > 0) loadAlerts(pagination.page, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion]);

  const updateAlertStatus = async (alertId, newStatus) => {
    setBusyId(alertId);
    try {
      await api.patch(`/alerts/${alertId}`, { status: newStatus });
      addToast(`Alert #${alertId} marked as ${newStatus}`, 'success');
      bumpVersion();
      loadAlerts(pagination.page, true);
      if (selectedAlert?.id === alertId) {
        setSelectedAlert((prev) => ({ ...prev, status: newStatus }));
      }
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to update alert', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const resolveAllFiltered = async () => {
    try {
      const { data } = await api.post('/alerts/resolve-all', { severity });
      addToast(data.message, 'success');
      bumpVersion();
      loadAlerts(1);
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to resolve alerts', 'error');
    }
  };

  const escalateAlert = async (alert) => {
    try {
      await api.post('/incidents', {
        alert_id: alert.id,
        threat_id: alert.threat_id,
        title: alert.title,
        description: alert.message,
        severity: alert.severity,
        source_ip: alert.source_ip || null,
        dest_ip: alert.dest_ip || null,
      });
      addToast(`Escalated Alert #${alert.id} into Incident Management.`, 'success');
      bumpVersion();
    } catch (err) {
      addToast(err?.response?.data?.error || 'Escalation failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Status Summary Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ['Critical Unresolved', counts.critical_open, 'text-red-400'],
          ['Open Alerts', counts.open, 'text-orange-400'],
          ['Investigated', counts.investigated || 0, 'text-sky-300'],
          ['Resolved', counts.resolved, 'text-emerald-300'],
        ].map(([lbl, val, cls]) => (
          <div key={lbl} className="soc-panel p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-400">{lbl}</p>
            <p className={`mt-1.5 font-display text-2xl font-bold ${cls}`}>{val}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="soc-panel p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {['All', 'Critical', 'High', 'Medium', 'Low'].map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setSeverity(lvl)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition ${
                severity === lvl
                  ? 'border-white bg-white text-zinc-950 font-semibold'
                  : 'border-white/[0.14] bg-black/55 text-zinc-400 hover:text-white'
              }`}
            >
              {lvl}
            </button>
          ))}
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="soc-select text-xs ml-1">
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Investigated">Investigated</option>
            <option value="Acknowledged">Acknowledged</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(searchInput.trim());
            }}
            className="relative"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search alert or IP..."
              className="soc-input pl-8 py-1.5 text-xs w-full sm:w-52"
            />
          </form>
          <button
            type="button"
            onClick={resolveAllFiltered}
            disabled={counts.open + (counts.investigated || 0) + counts.acknowledged === 0}
            className="soc-btn-ghost py-1.5 text-xs"
          >
            <CheckCheck className="h-3.5 w-3.5 text-white" />
            Resolve {severity !== 'All' ? severity : 'All Open'}
          </button>
        </div>
      </div>

      {/* Alerts List */}
      <div className="soc-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.09] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-sky-300" />
            <h2 className="font-display text-sm font-semibold text-white">Threat Alert Notifications</h2>
            <DemoBadge compact />
          </div>
          <span className="font-mono text-xs text-zinc-400">{pagination.total} alert(s)</span>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {loading ? (
            <p className="py-12 text-center text-xs text-zinc-400">Loading alerts...</p>
          ) : alerts.length === 0 ? (
            <p className="py-12 text-center text-xs text-zinc-500">No alerts match the current filters.</p>
          ) : (
            alerts.map((al) => {
              const isCriticalOpen = al.severity === 'Critical' && al.status !== 'Resolved';
              return (
              <div
                key={al.id}
                className={`flex flex-col gap-3 px-5 py-4 transition hover:bg-white/[0.04] md:flex-row md:items-center md:justify-between ${
                  isCriticalOpen ? 'border-l-4 border-l-red-500 bg-red-500/[0.05]' : ''
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge level={al.severity} />
                    <StatusBadge status={al.status} />
                    <span className="font-mono text-[11px] text-zinc-500">ALT-{al.id}</span>
                    {al.category && (
                      <span className="rounded border border-sky-400/25 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                        {al.category}
                      </span>
                    )}
                    {al.source_ip && <span className="font-mono text-[11px] text-zinc-200">{al.source_ip}</span>}
                    <span className="font-mono text-[11px] text-zinc-500">{formatDateTime(al.created_at)}</span>
                  </div>
                  <p className="text-sm font-semibold text-white">{al.title}</p>
                  <p className="text-xs text-zinc-400 line-clamp-2">{al.message}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedAlert(al)}
                    className="soc-btn-ghost py-1.5 px-2.5 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" /> Details
                  </button>
                  {(al.status === 'Open' || al.status === 'Acknowledged') && (
                    <button
                      type="button"
                      disabled={busyId === al.id}
                      onClick={() => updateAlertStatus(al.id, 'Investigated')}
                      className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25 transition"
                    >
                      Mark Investigated
                    </button>
                  )}
                  {al.status !== 'Resolved' && (
                    <button
                      type="button"
                      disabled={busyId === al.id}
                      onClick={() => updateAlertStatus(al.id, 'Resolved')}
                      className="soc-btn-green py-1.5 px-2.5 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                    </button>
                  )}
                </div>
              </div>
              );
            })
          )}
        </div>

        <Pagination
          page={pagination.page}
          pages={pagination.pages}
          total={pagination.total}
          perPage={pagination.per_page}
          onPageChange={(p) => loadAlerts(p)}
        />
      </div>

      {/* Alert Detail Modal */}
      <Modal
        open={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        title={selectedAlert ? `Alert #${selectedAlert.id} — ${selectedAlert.title}` : ''}
        subtitle={selectedAlert ? `Triggered ${formatDateTime(selectedAlert.created_at)}` : ''}
      >
        {selectedAlert && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge level={selectedAlert.severity} />
              <StatusBadge status={selectedAlert.status} />
              <DemoBadge />
              {selectedAlert.confidence != null && (
                <span className="ml-auto font-mono text-xs text-white">
                  ML Confidence: {selectedAlert.confidence}%
                </span>
              )}
            </div>

            <div className="rounded-xl border border-white/[0.14] bg-black/55 p-4 text-xs leading-relaxed text-zinc-100">
              {selectedAlert.message}
            </div>

            {selectedAlert.recommended_action && (
              <div className="rounded-xl border border-white/[0.14] bg-white/[0.04] p-3.5 text-xs text-zinc-200">
                <strong className="uppercase tracking-wider text-[10px] block mb-1 text-white">
                  Recommended Defensive Action
                </strong>
                {selectedAlert.recommended_action}
              </div>
            )}

            {selectedAlert.feature_contributions?.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  Feature Attribution
                </p>
                <FeatureContributions items={selectedAlert.feature_contributions} />
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 border-t border-white/[0.09] pt-4">
              <button
                type="button"
                onClick={() => escalateAlert(selectedAlert)}
                className="soc-btn-ghost text-xs"
              >
                <ShieldPlus className="h-3.5 w-3.5 text-amber-400" /> Escalate to Incident
              </button>
              {(selectedAlert.status === 'Open' || selectedAlert.status === 'Acknowledged') && (
                <button
                  type="button"
                  onClick={() => updateAlertStatus(selectedAlert.id, 'Investigated')}
                  className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25 transition"
                >
                  Mark Investigated
                </button>
              )}
              {selectedAlert.status !== 'Resolved' && (
                <button
                  type="button"
                  onClick={() => updateAlertStatus(selectedAlert.id, 'Resolved')}
                  className="soc-btn-green text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark Resolved
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
