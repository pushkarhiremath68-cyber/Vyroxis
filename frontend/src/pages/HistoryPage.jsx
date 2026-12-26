import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import api from '../services/api';
import { formatDateTime, shortId } from '../utils/format';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import Pagination from '../components/Pagination';

export default function HistoryPage() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, per_page: 20, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [actionFilter, setActionFilter] = useState('All');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const loadHistory = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/history', {
        params: {
          page,
          per_page: 20,
          action: actionFilter !== 'All' ? actionFilter : undefined,
          search: search || undefined,
        },
      });
      setItems(data.items || []);
      setPagination(data.pagination);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not load action history.');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, search]);

  useEffect(() => {
    loadHistory(1);
  }, [loadHistory]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const hasFilters = actionFilter !== 'All' || search !== '';

  return (
    <div className="space-y-5">
      <div className="panel p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search IP, alert ID, or note..."
            className="input pl-9"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="select"
          aria-label="Filter by action"
        >
          <option value="All">All Actions</option>
          <option value="auto_block_ip_simulated">Auto-Blocked (Simulated)</option>
          <option value="auto_resolve">Auto-Resolved</option>
          <option value="block_ip_simulated">Blocked (Simulated)</option>
          <option value="resolve">Resolved</option>
          <option value="false_positive">False Positive</option>
          <option value="reopen">Reopened</option>
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setActionFilter('All');
              setSearch('');
              setSearchInput('');
            }}
            className="btn-secondary text-xs"
          >
            Clear
          </button>
        )}
        <button type="button" onClick={() => loadHistory(pagination.page)} disabled={loading} className="btn-secondary text-xs">
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => loadHistory(pagination.page)} className="btn-secondary min-h-[32px] px-3 py-1 text-xs">
            Retry
          </button>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-white/[0.08] bg-black/40">
                <tr>
                  <th className="table-th">Time</th>
                  <th className="table-th">Alert</th>
                  <th className="table-th">Source IP</th>
                  <th className="table-th">Severity</th>
                  <th className="table-th">Action Taken</th>
                  <th className="table-th">Note</th>
                  <th className="table-th">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-sm text-zinc-400">
                      Loading history...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-sm text-zinc-400">
                      {hasFilters
                        ? 'No history entries match your filters.'
                        : 'No actions taken yet. Run a file with Auto-Triage ON or review an alert manually.'}
                    </td>
                  </tr>
                ) : (
                  items.map((h) => (
                    <tr key={h.id} className="hover:bg-white/[0.04]">
                      <td className="table-td font-mono text-xs text-zinc-300">{formatDateTime(h.created_at)}</td>
                      <td className="table-td font-mono text-xs text-zinc-400">{shortId(h.alert_id)}</td>
                      <td className="table-td font-mono text-white">{h.source_ip || '—'}</td>
                      <td className="table-td"><SeverityBadge level={h.severity} /></td>
                      <td className="table-td"><StatusBadge status={h.new_status} /></td>
                      <td className="table-td whitespace-normal max-w-sm break-words text-xs text-zinc-300">{h.note}</td>
                      <td className="table-td text-xs text-zinc-300">
                        <span className="inline-flex items-center gap-1.5">
                          <span>{h.actor_name || h.actor_email || '—'}</span>
                          {h.is_auto && (
                            <span className="rounded border border-white/25 bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white">
                              Auto
                            </span>
                          )}
                        </span>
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
            onPageChange={(p) => loadHistory(p)}
          />
        </div>
      )}
    </div>
  );
}
