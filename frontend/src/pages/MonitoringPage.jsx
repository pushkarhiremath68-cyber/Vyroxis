import React, { useCallback, useEffect, useState } from 'react';
import { Eye, RefreshCw, Search, ShieldBan, ShieldPlus, Zap } from 'lucide-react';
import api from '../services/api';
import { useMonitor } from '../context/MonitorContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTime } from '../utils/format';
import { DemoBadge, ProtocolTag, SeverityBadge, StatusBadge } from '../components/Badges';
import Pagination from '../components/Pagination';
import Modal from '../components/Modal';
import FeatureContributions from '../components/FeatureContributions';

export default function MonitoringPage() {
  const { dataVersion, bumpVersion, generateBurst, toggling } = useMonitor();
  const { addToast } = useToast();

  const [events, setEvents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, per_page: 12, total: 0, pages: 1 });
  const [protocols, setProtocols] = useState(['HTTPS', 'HTTP', 'SSH', 'DNS', 'TCP', 'UDP', 'ICMP']);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [riskLevel, setRiskLevel] = useState('All');
  const [protocol, setProtocol] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const fetchEvents = useCallback(async (page = 1, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get('/events', {
        params: {
          page,
          per_page: 12,
          search: search || undefined,
          risk_level: riskLevel !== 'All' ? riskLevel : undefined,
          protocol: protocol !== 'ALL' ? protocol : undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
        },
      });
      setEvents(data.items);
      setPagination(data.pagination);
      if (data.filters?.protocols?.length) {
        setProtocols(data.filters.protocols);
      }
    } finally {
      setLoading(false);
    }
  }, [search, riskLevel, protocol, statusFilter]);

  useEffect(() => {
    fetchEvents(1);
  }, [fetchEvents]);

  useEffect(() => {
    if (dataVersion > 0) {
      fetchEvents(pagination.page, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearch(searchInput.trim());
  };

  const inspectEvent = async (id) => {
    try {
      const { data } = await api.get(`/events/${id}`);
      setSelectedEvent(data);
    } catch {
      addToast('Failed to load event details', 'error');
    }
  };

  const simulateBlock = async (ip, threatId = null) => {
    setActionBusy(true);
    try {
      const { data } = await api.post('/responses/simulate-block', {
        target_ip: ip,
        threat_id: threatId,
        notes: 'Initiated from Live Monitoring inspection modal (DEMO MODE).',
      });
      addToast(data.message, 'success');
      bumpVersion();
      fetchEvents(pagination.page, true);
      if (selectedEvent) {
        setSelectedEvent((prev) => (prev ? { ...prev, detection_status: 'Blocked (Simulated)' } : prev));
      }
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to simulate block', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const escalateToIncident = async (evt) => {
    setActionBusy(true);
    try {
      await api.post('/incidents', {
        threat_id: evt.threat?.id || null,
        title: evt.event_type || `Suspicious ${evt.protocol} Event`,
        description: evt.explanation,
        severity: evt.risk_level,
        source_ip: evt.source_ip,
        dest_ip: evt.dest_ip,
      });
      addToast('Incident created and added to Incident Management queue.', 'success');
      bumpVersion();
    } catch (err) {
      addToast(err?.response?.data?.error || 'Failed to create incident', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="soc-panel p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px] sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search IP, event type, protocol..."
                className="soc-input pl-9 text-xs"
              />
            </div>
            <button type="submit" className="soc-btn-primary py-2 text-xs shrink-0">Search</button>

            <select
              value={riskLevel}
              onChange={(e) => setRiskLevel(e.target.value)}
              className="soc-select text-xs flex-1 sm:flex-none min-w-[120px]"
              aria-label="Filter by risk level"
            >
              <option value="All">All Risk Levels</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            <select
              value={protocol}
              onChange={(e) => setProtocol(e.target.value)}
              className="soc-select text-xs flex-1 sm:flex-none min-w-[110px]"
              aria-label="Filter by protocol"
            >
              <option value="ALL">All Protocols</option>
              {protocols.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="soc-select text-xs flex-1 sm:flex-none min-w-[120px]"
              aria-label="Filter by detection status"
            >
              <option value="All">All Statuses</option>
              <option value="Normal">Normal</option>
              <option value="Suspicious">Suspicious</option>
              <option value="Flagged">Flagged</option>
              <option value="Blocked (Simulated)">Blocked (Simulated)</option>
            </select>
          </form>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => generateBurst(5, 'brute_force')}
              disabled={toggling}
              className="soc-btn-ghost text-xs py-2"
              title="Simulate a brute-force login burst"
            >
              <Zap className="h-3.5 w-3.5 text-orange-400" />
              Simulate Attack
            </button>
            <button
              type="button"
              onClick={() => fetchEvents(pagination.page)}
              className="soc-btn-ghost text-xs py-2"
              aria-label="Refresh events"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Monitoring Table */}
      <div className="soc-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.09] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-sm font-semibold text-white">Network Traffic Telemetry</h2>
            <DemoBadge compact />
          </div>
          <span className="font-mono text-xs text-zinc-400">{pagination.total} matching event(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-white/[0.09] bg-white/[0.03]">
              <tr>
                <th className="soc-table-th">Source IP</th>
                <th className="soc-table-th">Destination IP</th>
                <th className="soc-table-th">Protocol</th>
                <th className="soc-table-th">Event Type</th>
                <th className="soc-table-th">Risk Level</th>
                <th className="soc-table-th">Detection Status</th>
                <th className="soc-table-th">Timestamp</th>
                <th className="soc-table-th text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-xs text-zinc-400">
                    Loading network events...
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-xs text-zinc-500">
                    No events match the selected filters.
                  </td>
                </tr>
              ) : (
                events.map((evt) => (
                  <tr
                    key={evt.id}
                    className={`transition-colors hover:bg-white/[0.045] ${
                      evt.risk_level === 'Critical' ? 'bg-red-500/[0.03]' : ''
                    }`}
                  >
                    <td className="soc-table-td font-mono text-xs text-zinc-200">{evt.source_ip}</td>
                    <td className="soc-table-td font-mono text-xs text-zinc-300">
                      {evt.dest_ip}<span className="text-zinc-500">:{evt.dest_port}</span>
                    </td>
                    <td className="soc-table-td"><ProtocolTag protocol={evt.protocol} /></td>
                    <td className="soc-table-td text-xs font-medium text-white max-w-[155px] truncate">
                      {evt.event_type}
                    </td>
                    <td className="soc-table-td"><SeverityBadge level={evt.risk_level} /></td>
                    <td className="soc-table-td"><StatusBadge status={evt.detection_status} /></td>
                    <td className="soc-table-td font-mono text-xs text-zinc-400">{formatDateTime(evt.timestamp)}</td>
                    <td className="soc-table-td text-right">
                      <button
                        type="button"
                        onClick={() => inspectEvent(evt.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.14] bg-black/55 px-2.5 py-1 text-xs font-medium text-zinc-100 hover:border-white hover:bg-white hover:text-zinc-950 transition"
                      >
                        <Eye className="h-3.5 w-3.5" /> Inspect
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
          onPageChange={(p) => fetchEvents(p)}
        />
      </div>

      {/* Event Detail Modal */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent ? `Event #${selectedEvent.id} — ${selectedEvent.event_type}` : ''}
        subtitle={selectedEvent ? `${selectedEvent.source_ip} → ${selectedEvent.dest_ip}:${selectedEvent.dest_port} (${selectedEvent.protocol}) · ${formatDateTime(selectedEvent.timestamp)}` : ''}
      >
        {selectedEvent && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <SeverityBadge level={selectedEvent.risk_level} />
              <StatusBadge status={selectedEvent.detection_status} />
              <DemoBadge />
              <span className="font-mono text-xs text-zinc-300 ml-auto">
                Confidence: <strong className="text-white">{selectedEvent.confidence}%</strong> · Score: <strong className="text-zinc-200">{selectedEvent.anomaly_score}</strong>
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.14] bg-black/60 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white mb-1">
                AI Detection Explanation
              </p>
              <p className="text-sm leading-relaxed text-zinc-100">{selectedEvent.explanation}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Packets', selectedEvent.packet_count],
                ['Bytes', formatBytes(selectedEvent.bytes_transferred)],
                ['Duration', `${selectedEvent.duration_ms} ms`],
                ['Failed Logins', selectedEvent.failed_attempts],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-white/[0.09] bg-white/[0.03] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">{k}</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-white">{v}</p>
                </div>
              ))}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300 mb-3">
                Feature Deviation Breakdown
              </h4>
              <FeatureContributions items={selectedEvent.feature_contributions} />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/[0.09] pt-4">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => escalateToIncident(selectedEvent)}
                className="soc-btn-ghost text-xs"
              >
                <ShieldPlus className="h-3.5 w-3.5 text-amber-400" />
                Escalate to Incident
              </button>
              <button
                type="button"
                disabled={actionBusy || selectedEvent.detection_status === 'Blocked (Simulated)'}
                onClick={() => simulateBlock(selectedEvent.source_ip, selectedEvent.threat?.id)}
                className="soc-btn-danger text-xs"
              >
                <ShieldBan className="h-3.5 w-3.5" />
                {selectedEvent.detection_status === 'Blocked (Simulated)' ? 'IP Blocked (Simulated)' : 'Simulate Block Source IP'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
