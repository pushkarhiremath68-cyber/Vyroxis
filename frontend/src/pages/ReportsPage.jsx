import React, { useCallback, useEffect, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import { CheckCircle2, Download, FileSpreadsheet, FileText, RefreshCw, Shield } from 'lucide-react';
import api, { downloadReport } from '../services/api';
import { useToast } from '../context/ToastContext';
import { baseChartOptions } from '../utils/chartSetup';
import { formatBytes, formatDateTime, formatNumber } from '../utils/format';
import { DemoBadge, SeverityBadge, StatusBadge } from '../components/Badges';

export default function ReportsPage() {
  const { addToast } = useToast();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/reports/summary');
      setReport(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = async (type) => {
    setDownloading(type);
    try {
      const filename = await downloadReport(type);
      addToast(`Downloaded ${filename}`, 'success');
    } catch {
      addToast(`Failed to export ${type.toUpperCase()} report`, 'error');
    } finally {
      setDownloading('');
    }
  };

  if (loading && !report) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
      </div>
    );
  }

  const ov = report?.overview || {};
  const sev = report?.severity_distribution || { Critical: 0, High: 0, Medium: 0, Low: 0 };

  const sevChart = {
    labels: ['Critical', 'High', 'Medium', 'Low'],
    datasets: [
      {
        data: [sev.Critical, sev.High, sev.Medium, sev.Low],
        backgroundColor: ['#ef4444', '#fb923c', '#f59e0b', '#38bdf8'],
        borderColor: '#070d1a',
        borderWidth: 3,
      },
    ],
  };

  const catChart = {
    labels: (report?.category_breakdown || []).map((c) => c.category),
    datasets: [
      {
        label: 'Detected Threats',
        data: (report?.category_breakdown || []).map((c) => c.count),
        backgroundColor: 'rgba(56, 189, 248, 0.80)',
        hoverBackgroundColor: '#38bdf8',
        borderRadius: 6,
      },
    ],
  };

  return (
    <div className="space-y-6">
      {/* Export Header */}
      <div className="soc-panel flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display text-lg font-semibold text-white">Executive Security Summary</h2>
            <DemoBadge compact />
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Generated {formatDateTime(report?.generated_at)} · Live SQLite snapshot ready for PDF &amp; CSV download
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={loadReport} className="soc-btn-ghost text-xs py-2">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button
            type="button"
            id="export-csv-btn"
            disabled={downloading === 'csv'}
            onClick={() => handleExport('csv')}
            className="soc-btn-ghost text-xs py-2 border-white/25 text-white hover:bg-white/12"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {downloading === 'csv' ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            id="export-pdf-btn"
            disabled={downloading === 'pdf'}
            onClick={() => handleExport('pdf')}
            className="soc-btn-primary text-xs py-2"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading === 'pdf' ? 'Building PDF...' : 'Export PDF Report'}
          </button>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {[
          ['Devices Monitored', formatNumber(ov.devices_monitored), 'text-sky-300'],
          ['Monitored Events', formatNumber(ov.total_events), 'text-white'],
          ['Safe Events', formatNumber(ov.safe_events), 'text-emerald-300'],
          ['Suspicious Events', formatNumber(ov.suspicious_events), 'text-amber-300'],
          ['Detected Threats', formatNumber(ov.total_threats), 'text-orange-400'],
          ['Alerts Open / Resolved', `${ov.alerts_open || 0} / ${ov.alerts_resolved || 0}`, 'text-white'],
        ].map(([k, v, cls]) => (
          <div key={k} className="soc-panel p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-400">{k}</p>
            <p className={`mt-1.5 font-display text-2xl font-bold ${cls}`}>{v}</p>
          </div>
        ))}
      </div>

      {/* Distribution Charts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="soc-panel p-5 xl:col-span-5">
          <h3 className="font-display text-sm font-semibold text-white mb-4">Severity Distribution</h3>
          <div className="h-60">
            <Doughnut data={sevChart} options={{ ...baseChartOptions, scales: undefined, cutout: '64%' }} />
          </div>
        </div>
        <div className="soc-panel p-5 xl:col-span-7">
          <h3 className="font-display text-sm font-semibold text-white mb-4">Threat Vectors by Category</h3>
          <div className="h-60">
            <Bar
              data={catChart}
              options={{
                ...baseChartOptions,
                plugins: { ...baseChartOptions.plugins, legend: { display: false } },
              }}
            />
          </div>
        </div>
      </div>

      {/* Top Sources + Recommendations */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="soc-panel p-5 xl:col-span-5">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white mb-4">
            <Shield className="h-4 w-4 text-white" /> Top Flagged Source IPs
          </h3>
          <div className="space-y-2.5">
            {(report?.top_threat_sources || []).map((s) => (
              <div key={s.source_ip} className="flex items-center justify-between rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5">
                <span className="font-mono text-xs text-zinc-200">{s.source_ip}</span>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-300 font-semibold">{s.threat_count} threats</span>
                  {s.critical_count > 0 && (
                    <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] text-red-300 font-mono">
                      {s.critical_count} crit
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="soc-panel p-5 xl:col-span-7">
          <h3 className="flex items-center gap-2 font-display text-sm font-semibold text-white mb-4">
            <CheckCircle2 className="h-4 w-4 text-white" /> Recommended Security Improvements
          </h3>
          <div className="space-y-3">
            {(report?.recommendations || []).map((rec) => (
              <div key={rec.title} className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs font-semibold text-white">{rec.title}</p>
                  <SeverityBadge level={rec.priority} />
                </div>
                <p className="text-xs leading-relaxed text-zinc-400">{rec.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Incident History Preview */}
      <div className="soc-panel overflow-hidden">
        <div className="flex items-center gap-2 border-b border-white/[0.09] px-5 py-3.5">
          <FileText className="h-4 w-4 text-white" />
          <h3 className="font-display text-sm font-semibold text-white">Incident History Included in Report</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-white/[0.09] bg-white/[0.03]">
              <tr>
                <th className="soc-table-th">ID</th>
                <th className="soc-table-th">Incident Title</th>
                <th className="soc-table-th">Source IP</th>
                <th className="soc-table-th">Severity</th>
                <th className="soc-table-th">Status</th>
                <th className="soc-table-th">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {(report?.incident_history || []).map((inc) => (
                <tr key={inc.id} className="hover:bg-white/[0.04]">
                  <td className="soc-table-td font-mono text-xs text-zinc-400">INC-{inc.id}</td>
                  <td className="soc-table-td text-xs font-medium text-white">{inc.title}</td>
                  <td className="soc-table-td font-mono text-xs text-zinc-200">{inc.source_ip || '—'}</td>
                  <td className="soc-table-td"><SeverityBadge level={inc.severity} /></td>
                  <td className="soc-table-td"><StatusBadge status={inc.status} /></td>
                  <td className="soc-table-td font-mono text-xs text-zinc-400">{formatDateTime(inc.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
