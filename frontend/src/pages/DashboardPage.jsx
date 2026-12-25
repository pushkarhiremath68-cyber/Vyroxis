import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import {
  Activity,
  AlertOctagon,
  ArrowUpRight,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import api from '../services/api';
import { useMonitor } from '../context/MonitorContext';
import { baseChartOptions } from '../utils/chartSetup';
import { formatDateTime, formatNumber } from '../utils/format';
import { DemoBadge, SeverityBadge, StatusBadge } from '../components/Badges';

export default function DashboardPage() {
  const { dataVersion, generateBurst, toggling } = useMonitor();
  const [summary, setSummary] = useState(null);
  const [charts, setCharts] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sumRes, chRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/dashboard/charts'),
      ]);
      setSummary(sumRes.data);
      setCharts(chRes.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(Boolean(summary));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion]);

  if (loading && !summary) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-cyber-blue" />
      </div>
    );
  }

  const kpis = summary?.kpis || {};
  const secStatus = summary?.security_status || { level: 'SECURE', label: 'Protected', score: 95, description: '' };

  const statusTone =
    secStatus.level === 'CRITICAL'
      ? { ring: 'border-red-500/45 bg-red-500/10', text: 'text-red-300', bar: 'bg-red-500' }
      : secStatus.level === 'ELEVATED'
      ? { ring: 'border-orange-500/40 bg-orange-500/10', text: 'text-orange-300', bar: 'bg-orange-400' }
      : secStatus.level === 'GUARDED'
      ? { ring: 'border-amber-500/40 bg-amber-500/10', text: 'text-amber-300', bar: 'bg-amber-400' }
      : { ring: 'border-emerald-500/40 bg-emerald-500/10', text: 'text-cyber-green', bar: 'bg-cyber-green' };

  const timelineData = {
    labels: (charts?.timeline || []).map((t) => t.label),
    datasets: [
      {
        label: 'Safe Events',
        data: (charts?.timeline || []).map((t) => t.safe),
        borderColor: '#00e5a3',
        backgroundColor: 'rgba(0, 229, 163, 0.12)',
        fill: true,
        tension: 0.35,
        pointRadius: 2.5,
        pointHoverRadius: 5,
      },
      {
        label: 'Detected Threats',
        data: (charts?.timeline || []).map((t) => t.threats),
        borderColor: '#ef4444',
        backgroundColor: 'rgba(239, 68, 68, 0.15)',
        fill: true,
        tension: 0.35,
        pointRadius: 3,
        pointHoverRadius: 5,
      },
    ],
  };

  const sevCounts = charts?.severity_distribution || { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const doughnutData = {
    labels: ['Critical', 'High', 'Medium', 'Low'],
    datasets: [
      {
        data: [sevCounts.Critical, sevCounts.High, sevCounts.Medium, sevCounts.Low],
        backgroundColor: ['#ef4444', '#fb923c', '#f59e0b', '#00e5a3'],
        borderColor: '#0a1222',
        borderWidth: 3,
        hoverOffset: 6,
      },
    ],
  };

  const protoData = {
    labels: (charts?.protocols || []).map((p) => p.protocol),
    datasets: [
      {
        label: 'Events',
        data: (charts?.protocols || []).map((p) => p.count),
        backgroundColor: 'rgba(0, 180, 255, 0.72)',
        borderColor: '#38bdf8',
        borderWidth: 1,
        borderRadius: 6,
      },
    ],
  };

  const kpiCards = [
    {
      label: 'Total Network Events',
      value: formatNumber(kpis.total_events),
      sub: `${formatNumber(kpis.threats_last_hour)} threats in last 1h`,
      icon: Activity,
      tone: 'text-cyber-blue',
      bg: 'bg-sky-500/10 border-sky-500/25',
    },
    {
      label: 'Threats Detected',
      value: formatNumber(kpis.threats_detected),
      sub: `${formatNumber(kpis.open_incidents)} active incident(s)`,
      icon: ShieldAlert,
      tone: 'text-orange-400',
      bg: 'bg-orange-500/10 border-orange-500/25',
    },
    {
      label: 'Critical Alerts',
      value: formatNumber(kpis.critical_alerts),
      sub: `${formatNumber(kpis.open_alerts)} total open alert(s)`,
      icon: AlertOctagon,
      tone: 'text-red-400',
      bg: 'bg-red-500/10 border-red-500/25',
    },
    {
      label: 'Safe Network Events',
      value: formatNumber(kpis.safe_events),
      sub: `${formatNumber(kpis.blocked_ips_count)} simulated IP block(s)`,
      icon: ShieldCheck,
      tone: 'text-cyber-green',
      bg: 'bg-emerald-500/10 border-emerald-500/25',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Security Posture Banner */}
      <div className={`soc-panel flex flex-col justify-between gap-4 border p-5 md:flex-row md:items-center ${statusTone.ring}`}>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className={`font-mono text-xs font-bold uppercase tracking-[0.18em] ${statusTone.text}`}>
              Security Status: {secStatus.level}
            </span>
            <span className="rounded-full bg-navy-950/80 px-2.5 py-0.5 font-mono text-[11px] text-slate-200 border border-slate-700/60">
              Posture Score {secStatus.score}/100
            </span>
            <DemoBadge compact />
          </div>
          <p className="text-sm text-slate-200 font-medium">{secStatus.label}</p>
          <p className="text-xs text-slate-400">{secStatus.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            id="dashboard-generate-burst-btn"
            onClick={() => generateBurst(5)}
            disabled={toggling}
            className="soc-btn-ghost text-xs py-2"
          >
            <Zap className="h-3.5 w-3.5 text-cyber-blue" />
            Inject 5 Demo Events
          </button>
          <button
            type="button"
            onClick={() => loadData(false)}
            className="soc-btn-ghost text-xs py-2"
            title="Refresh metrics"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map(({ label, value, sub, icon: Icon, tone, bg }) => (
          <div key={label} className="soc-panel-hover p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</p>
                <p className="mt-2 font-display text-3xl font-bold tracking-tight text-white">{value}</p>
              </div>
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${bg}`}>
                <Icon className={`h-5 w-5 ${tone}`} />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">{sub}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="soc-panel p-5 xl:col-span-8">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Real-Time Network Activity &amp; Threats</h2>
              <p className="text-xs text-slate-400">Safe baseline traffic vs. Isolation Forest flagged anomalies by hour</p>
            </div>
            <DemoBadge compact />
          </div>
          <div className="h-72">
            <Line data={timelineData} options={baseChartOptions} />
          </div>
        </div>

        <div className="soc-panel p-5 xl:col-span-4">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-white">Threat Severity Distribution</h2>
            <p className="text-xs text-slate-400">Breakdown across active detected threats</p>
          </div>
          <div className="h-56">
            <Doughnut
              data={doughnutData}
              options={{
                ...baseChartOptions,
                scales: undefined,
                cutout: '66%',
              }}
            />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            {[
              ['Critical', sevCounts.Critical, 'text-red-400'],
              ['High', sevCounts.High, 'text-orange-400'],
              ['Medium', sevCounts.Medium, 'text-amber-400'],
              ['Low', sevCounts.Low, 'text-cyber-green'],
            ].map(([lbl, val, cls]) => (
              <div key={lbl} className="rounded-lg bg-navy-950/80 py-2 border border-slate-800/80">
                <p className={`font-display text-base font-bold ${cls}`}>{val}</p>
                <p className="text-[10px] text-slate-400">{lbl}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Protocol Chart + Recent Security Incidents */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="soc-panel p-5 xl:col-span-4">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-white">Traffic by Protocol</h2>
            <p className="text-xs text-slate-400">Volume captured in SQLite event log</p>
          </div>
          <div className="h-64">
            <Bar
              data={protoData}
              options={{
                ...baseChartOptions,
                plugins: { ...baseChartOptions.plugins, legend: { display: false } },
              }}
            />
          </div>
        </div>

        <div className="soc-panel overflow-hidden xl:col-span-8">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Recent Security Incidents</h2>
              <p className="text-xs text-slate-400">Auto-escalated high &amp; critical detections awaiting response</p>
            </div>
            <Link to="/incidents" className="inline-flex items-center gap-1 text-xs font-semibold text-cyber-blue hover:text-sky-300">
              Manage All <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-navy-950/60 border-b border-slate-800/80">
                <tr>
                  <th className="soc-table-th">Incident</th>
                  <th className="soc-table-th">Source IP</th>
                  <th className="soc-table-th">Severity</th>
                  <th className="soc-table-th">Status</th>
                  <th className="soc-table-th">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(summary?.recent_incidents || []).map((inc) => (
                  <tr key={inc.id} className="hover:bg-navy-850/60 transition-colors">
                    <td className="soc-table-td max-w-[185px]">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-500 shrink-0">INC-{inc.id}</span>
                        <span className="truncate text-xs font-medium text-slate-100">{inc.title}</span>
                      </div>
                    </td>
                    <td className="soc-table-td font-mono text-xs text-sky-300">{inc.source_ip || '—'}</td>
                    <td className="soc-table-td"><SeverityBadge level={inc.severity} /></td>
                    <td className="soc-table-td"><StatusBadge status={inc.status} /></td>
                    <td className="soc-table-td font-mono text-xs text-slate-400">{formatDateTime(inc.created_at)}</td>
                  </tr>
                ))}
                {(!summary?.recent_incidents || summary.recent_incidents.length === 0) && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-500">
                      No incidents recorded yet. Start Demo Monitoring to generate events.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-800/70 bg-navy-950/40 px-5 py-3 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-cyber-green" />
              Powered by Scikit-learn Isolation Forest anomaly detection
            </span>
            <Link to="/threat-detection" className="text-cyber-green hover:underline font-medium">
              Open Live ML Analyzer →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
