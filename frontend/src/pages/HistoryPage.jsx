import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import api from '../services/api';
import { formatDateTime, shortId } from '../utils/format';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import Pagination from '../components/Pagination';

export default function HistoryPage() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, per_page: 20, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/history', { params: { page, per_page: 20 } });
      setItems(data.items || []);
      setPagination(data.pagination);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not load action history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory(1);
  }, [loadHistory]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-400">Chronological log of actions taken on flagged alerts.</p>
        <button type="button" onClick={() => loadHistory(pagination.page)} disabled={loading} className="btn-secondary text-xs">
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
          {error}
        </div>
      )}

      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-slate-800 bg-canvas">
              <tr>
                <th className="table-th">Time</th>
                <th className="table-th">Alert</th>
                <th className="table-th">Source IP</th>
                <th className="table-th">Severity</th>
                <th className="table-th">Action</th>
                <th className="table-th">Note</th>
                <th className="table-th">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-400">
                    Loading history...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-400">
                    No actions taken yet. Open an alert and choose Block IP (Simulated), Resolve, or False positive.
                  </td>
                </tr>
              ) : (
                items.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-800/40">
                    <td className="table-td font-mono text-xs text-slate-300">{formatDateTime(h.created_at)}</td>
                    <td className="table-td font-mono text-xs text-slate-400">{shortId(h.alert_id)}</td>
                    <td className="table-td font-mono text-slate-100">{h.source_ip || '—'}</td>
                    <td className="table-td"><SeverityBadge level={h.severity} /></td>
                    <td className="table-td"><StatusBadge status={h.new_status} /></td>
                    <td className="table-td max-w-xs truncate text-xs text-slate-300">{h.note}</td>
                    <td className="table-td text-xs text-slate-300">{h.actor_name || h.actor_email || '—'}</td>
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
    </div>
  );
}
