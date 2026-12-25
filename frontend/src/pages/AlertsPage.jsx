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
      addToast(data.message);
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
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter by source IP..."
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
            <option value="Blocked (Simulated)">Blocked (Simulated)</option>
            <option value="Resolved">Resolved</option>
            <option value="False Positive">False Positive</option>
          </select>
          <button type="submit" className="btn-primary text-xs">Apply</button>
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

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
          {error}
        </div>
      )}

      {/* Alerts Table */}
      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-slate-800 bg-canvas">
              <tr>
                <th className="table-th">Time</th>
                <th className="table-th">Source IP</th>
                <th className="table-th">Severity</th>
                <th className="table-th">Score</th>
                <th className="table-th">Status</th>
                <th className="table-th text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">
                    Loading alerts...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-slate-200">
                      {hasFilters ? 'No alerts match the current filters.' : 'No alerts yet.'}
                    </p>
                    {!hasFilters && (
                      <Link to="/upload" className="btn-primary mt-4 text-xs">
                        Upload Logs to Detect Anomalies
                      </Link>
                    )}
                  </td>
                </tr>
              ) : (
                items.map((al) => (
                  <tr key={al.id} className="hover:bg-slate-800/40">
                    <td className="table-td font-mono text-xs text-slate-300">{formatDateTime(al.timestamp)}</td>
                    <td className="table-td font-mono text-slate-100">{al.source_ip}</td>
                    <td className="table-td"><SeverityBadge level={al.severity} /></td>
                    <td className="table-td font-mono text-slate-200">{al.anomaly_score}</td>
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

      {/* Alert Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Alert ${shortId(selected.id)} — ${selected.source_ip}` : ''}
        subtitle={selected ? `${formatDateTime(selected.timestamp)} · Score ${selected.anomaly_score}` : ''}
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge level={selected.severity} />
              <StatusBadge status={selected.status} />
            </div>

            <div className="rounded-md border border-slate-800 bg-canvas p-4">
              <p className="text-xs font-medium text-sky-400 mb-1">Why it was flagged</p>
              <p className="text-sm leading-relaxed text-slate-200">{selected.explanation}</p>
            </div>

            <div>
              <h3 className="text-xs font-medium text-slate-400 mb-2">
                Observed Values vs. Normal Baseline (from this upload)
              </h3>
              <FeatureContributions items={selected.feature_comparisons} />
            </div>

            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div>
                <label htmlFor="action-note" className="field-label">Optional Note (recorded in History)</label>
                <input
                  id="action-note"
                  type="text"
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder="Add context for this action..."
                  className="input text-xs"
                />
              </div>

              {actionError && (
                <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200" role="alert">
                  {actionError}
                </div>
              )}

              <p className="text-xs text-slate-400">
                Block IP is <strong className="text-slate-200">simulated only</strong> — no real firewall or network rules are modified.
              </p>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={Boolean(actionBusy)}
                  onClick={() => runAction('block_ip_simulated')}
                  className="btn-danger text-xs"
                >
                  {actionBusy === 'block_ip_simulated' ? 'Blocking...' : 'Block IP (Simulated)'}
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
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
