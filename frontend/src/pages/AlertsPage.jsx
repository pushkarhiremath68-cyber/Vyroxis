import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Search } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDateTime, shortId } from '../utils/format';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import Pagination from '../components/Pagination';
import Modal from '../components/Modal';
import FeatureContributions from '../components/FeatureContributions';

export default function AlertsPage() {
  const { addToast } = useToast();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, per_page: 15, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [severity, setSeverity] = useState('All');
  const [status, setStatus] = useState('All');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionNote, setActionNote] = useState('');
  const [actionBusy, setActionBusy] = useState('');
  const [actionError, setActionError] = useState('');

  const loadAlerts = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/alerts', {
        params: {
          page,
          per_page: 15,
          severity: severity !== 'All' ? severity : undefined,
          status: status !== 'All' ? status : undefined,
          search: search || undefined,
        },
      });
      setItems(data.items || []);
      setPagination(data.pagination);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not load alerts.');
    } finally {
      setLoading(false);
    }
  }, [severity, status, search]);

  useEffect(() => {
    loadAlerts(1);
  }, [loadAlerts]);

  // Smooth debounced search so users don't have to remember to click Apply
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const openDetails = async (id) => {
    setDetailLoading(true);
    setActionError('');
    setActionNote('');
    try {
      const { data } = await api.get(`/alerts/${id}`);
      setSelected(data);
    } catch (err) {
      addToast(err?.response?.data?.error || 'Could not load alert details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const runAction = async (actionKey) => {
    if (!selected) return;
    setActionBusy(actionKey);
    setActionError('');
    try {
      const { data } = await api.post(`/alerts/${selected.id}/actions`, {
        action: actionKey,
        note: actionNote.trim(),
      });
      setSelected(data.alert);
      setActionNote('');
      addToast(`${data.message} View it anytime in History.`);
      loadAlerts(pagination.page);
    } catch (err) {
      setActionError(err?.response?.data?.error || 'Action failed.');
    } finally {
      setActionBusy('');
    }
  };

  const hasFilters = severity !== 'All' || status !== 'All' || search !== '';

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="panel p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchInput.trim());
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search IP, protocol, or reason..."
              className="input pl-9"
            />
          </div>
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="select"
            aria-label="Filter by severity"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="select"
            aria-label="Filter by status"
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Auto-Blocked (Simulated)">Auto-Blocked (Simulated)</option>
            <option value="Auto-Resolved">Auto-Resolved</option>
            <option value="Blocked (Simulated)">Blocked (Simulated)</option>
            <option value="Resolved">Resolved</option>
            <option value="False Positive">False Positive</option>
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSeverity('All');
                setStatus('All');
                setSearch('');
                setSearchInput('');
              }}
              className="btn-secondary text-xs"
            >
              Clear
            </button>
          )}
          <button type="button" onClick={() => loadAlerts(pagination.page)} disabled={loading} className="btn-secondary text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </form>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => loadAlerts(pagination.page)} className="btn-secondary min-h-[32px] px-3 py-1 text-xs">
            Retry
          </button>
        </div>
      ) : (
        /* Alerts Table */
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-white/[0.08] bg-black/40">
                <tr>
                  <th className="table-th">Time</th>
                  <th className="table-th">Source IP &amp; Type</th>
                  <th className="table-th">Severity</th>
                  <th className="table-th">Score</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-zinc-400">
                      Loading alerts...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center">
                      <p className="text-sm font-medium text-zinc-100">
                        {hasFilters ? 'No alerts match your filters.' : 'No alerts yet.'}
                      </p>
                      <p className="mt-1 text-xs text-zinc-400">
                        {hasFilters
                          ? 'Try clearing filters or searching a different IP address.'
                          : 'Upload a log file or try the sample file to detect unusual activity.'}
                      </p>
                      {!hasFilters && (
                        <Link to="/upload" className="btn-primary mt-4 text-xs">
                          Go to Upload &amp; Detect
                        </Link>
                      )}
                    </td>
                  </tr>
                ) : (
                  items.map((al) => (
                    <tr key={al.id} className="hover:bg-white/[0.04]">
                      <td className="table-td font-mono text-xs text-zinc-300">{formatDateTime(al.timestamp)}</td>
                      <td className="table-td">
                        <div className="font-mono text-white">{al.source_ip}</div>
                        {al.category && (
                          <div className="mt-0.5 text-[11px] text-zinc-400">{al.category}</div>
                        )}
                      </td>
                      <td className="table-td"><SeverityBadge level={al.severity} /></td>
                      <td className="table-td font-mono text-zinc-200">{al.anomaly_score}</td>
                      <td className="table-td"><StatusBadge status={al.status} /></td>
                      <td className="table-td text-right">
                        <button
                          type="button"
                          onClick={() => openDetails(al.id)}
                          disabled={detailLoading}
                          className="btn-secondary min-h-[32px] px-3 py-1 text-xs"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            pages={pagination.pages}
            total={pagination.total}
            perPage={pagination.per_page}
            onPageChange={(p) => loadAlerts(p)}
          />
        </div>
      )}

      {/* Alert Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => {
          if (!actionBusy) setSelected(null);
        }}
        title={selected ? `Alert ${shortId(selected.id)} — ${selected.source_ip}` : ''}
        subtitle={
          selected
            ? `${formatDateTime(selected.timestamp)} · ${selected.protocol || 'TCP'} port ${selected.dest_port ?? '—'}`
            : ''
        }
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge level={selected.severity} />
              <StatusBadge status={selected.status} />
              {selected.category && (
                <span className="inline-flex items-center rounded border border-white/20 bg-white/[0.06] px-2 py-0.5 text-xs font-medium text-zinc-200">
                  {selected.category}
                </span>
              )}
              {selected.triage_confidence && (
                <span className="inline-flex items-center rounded border border-white/[0.12] bg-black/40 px-2 py-0.5 text-[11px] text-zinc-300">
                  Confidence: {selected.triage_confidence}
                </span>
              )}
              {selected.detection_source && (
                <span className="inline-flex items-center rounded border border-white/[0.12] bg-black/40 px-2 py-0.5 text-[11px] text-zinc-300">
                  Detected by: {selected.detection_source}
                </span>
              )}
            </div>

            {selected.triage_reason && (
              <div className="rounded-lg border border-white/[0.16] bg-white/[0.04] p-4">
                <p className="text-xs font-medium text-white mb-1">
                  {selected.is_auto_triaged ? 'Smart Auto-Triage Decision' : 'Smart Triage Recommendation'}
                  {selected.recommended_label ? ` — ${selected.recommended_label}` : ''}
                </p>
                <p className="text-sm leading-relaxed text-zinc-200">{selected.triage_reason}</p>
              </div>
            )}

            <div className="rounded-lg border border-white/[0.10] bg-black/50 p-4">
              <p className="text-xs font-medium text-white mb-1">Why it was flagged</p>
              <p className="text-sm leading-relaxed text-zinc-200">{selected.explanation}</p>
            </div>

            <div>
              <h3 className="text-xs font-medium text-zinc-400 mb-2">
                How this event compares with normal traffic from the same file
              </h3>
              <FeatureContributions items={selected.feature_comparisons} />
            </div>

            <div className="border-t border-white/[0.08] pt-4 space-y-3">
              <div>
                <label htmlFor="action-note" className="field-label">Optional Note (saved in History)</label>
                <input
                  id="action-note"
                  type="text"
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="Example: Verified backup server — mark false positive"
                  className="input text-xs"
                />
              </div>

              {actionError && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert">
                  {actionError}
                </div>
              )}

              <p className="text-xs text-zinc-400">
                {selected.is_auto_triaged
                  ? 'You can override the automatic decision anytime below. '
                  : 'Choose what to do with this alert. '}
                <strong className="text-white">Block IP (Simulated)</strong> only records a demo block — it never modifies real firewall rules.
              </p>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => runAction('block_ip_simulated')}
                  className="btn-danger text-xs"
                >
                  {actionBusy === 'block_ip_simulated' ? 'Saving...' : 'Block IP (Simulated)'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => runAction('resolve')}
                  className="btn-primary text-xs"
                >
                  {actionBusy === 'resolve' ? 'Saving...' : 'Resolve'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => runAction('false_positive')}
                  className="btn-secondary text-xs"
                >
                  {actionBusy === 'false_positive' ? 'Saving...' : 'False positive'}
                </button>
                {selected.status !== 'Open' && (
                  <button
                    type="button"
                    disabled={Boolean(actionBusy)}
                    onClick={() => runAction('reopen')}
                    className="btn-secondary text-xs"
                  >
                    {actionBusy === 'reopen' ? 'Saving...' : 'Reopen'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
