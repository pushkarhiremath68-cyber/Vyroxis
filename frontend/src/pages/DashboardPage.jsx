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
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
      </div>
    );
  }

  const kpis = summary?.kpis || {};
  const secStatus = summary?.security_status || { level: 'SECURE', label: 'Protected', score: 95, description: '' };

  const statusTone =
    secStatus.level === 'CRITICAL'
      ? { ring: 'border-red-400/35 bg-black/60', text: 'text-red-300' }
      : secStatus.level === 'ELEVATED'
      ? { ring: 'border-orange-400/35 bg-black/60', text: 'text-orange-300' }
      : secStatus.level === 'GUARDED'
      ? { ring: 'border-amber-400/35 bg-black/60', text: 'text-amber-300' }
      : { ring: 'border-emerald-400/35 bg-black/60', text: 'text-emerald-300' };

  const timelineData = {
    labels: (charts?.timeline || []).map((t) => t.label),
    datasets: [
      {
        label: 'Safe Events',
        data: (charts?.timeline || []).map((t) => t.safe),
        borderColor: 'rgba(255, 255, 255, 0.92)',
        backgroundColor: 'rgba(255, 255, 255, 0.10)',
        fill: true,
        tension: 0.35,
        pointRadius: 2.5,
        pointHoverRadius: 5,
        pointBackgroundColor: '#ffffff',
      },
      {
        label: 'Detected Threats',
        data: (charts?.timeline || []).map((t) => t.threats),
        borderColor: '#ef4444',
        backgroundColor: 'rgba(239, 68, 68, 0.14)',
        fill: true,
        tension: 0.35,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: '#ef4444',
      },
    ],
  };

  const sevCounts = charts?.severity_distribution || { Critical: 0, High: 0, Medium: 0, Low: 0 };
  const doughnutData = {
    labels: ['Critical', 'High', 'Medium', 'Low'],
    datasets: [
      {
        data: [sevCounts.Critical, sevCounts.High, sevCounts.Medium, sevCounts.Low],
        backgroundColor: ['#ef4444', '#fb923c', '#f59e0b', '#e4e4e7'],
        borderColor: '#0c0c0f',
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
        backgroundColor: 'rgba(244, 244, 245, 0.85)',
        hoverBackgroundColor: '#ffffff',
        borderRadius: 6,
      },
    ],
  };

  const kpiCards = [
    {
      label: 'Total Events',
      fullLabel: 'Total Network Events',
      value: formatNumber(kpis.total_events),
      sub: `${formatNumber(kpis.threats_last_hour)} threats in last 1h`,
      icon: Activity,
      tone: 'text-white',
    },
    {
      label: 'Threats',
      fullLabel: 'Threats Detected',
      value: formatNumber(kpis.threats_detected),
      sub: `${formatNumber(kpis.open_incidents)} active incident(s)`,
      icon: ShieldAlert,
      tone: 'text-orange-300',
    },
    {
      label: 'Critical Alerts',
      fullLabel: 'Critical Alerts',
      value: formatNumber(kpis.critical_alerts),
      sub: `${formatNumber(kpis.open_alerts)} total open alert(s)`,
      icon: AlertOctagon,
      tone: 'text-red-300',
    },
    {
      label: 'Safe Events',
      fullLabel: 'Safe Network Events',
      value: formatNumber(kpis.safe_events),
      sub: `${formatNumber(kpis.blocked_ips_count)} simulated block(s)`,
      icon: ShieldCheck,
      tone: 'text-emerald-300',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Security Posture Banner */}
      <div className={`soc-panel flex flex-col justify-between gap-4 border p-4 sm:p-5 md:flex-row md:items-center ${statusTone.ring}`}>
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`font-mono text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] ${statusTone.text}`}>
              Status: {secStatus.level}
            </span>
            <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 font-mono text-[11px] text-zinc-200 border border-white/[0.14]">
              Score {secStatus.score}/100
            </span>
            <DemoBadge compact />
          </div>
          <p className="text-sm text-white font-medium">{secStatus.label}</p>
          <p className="text-xs text-zinc-400">{secStatus.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            id="dashboard-generate-burst-btn"
            onClick={() => generateBurst(5)}
            disabled={toggling}
            className="soc-btn-primary text-xs py-2 flex-1 sm:flex-none"
          >
            <Zap className="h-3.5 w-3.5" />
            Inject 5 Events
          </button>
          <button
            type="button"
            onClick={() => loadData(false)}
            className="soc-btn-ghost text-xs py-2 flex-1 sm:flex-none"
            title="Refresh metrics"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Grid — 2 columns on mobile so key metrics sit neatly above the fold */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpiCards.map(({ label, fullLabel, value, sub, icon: Icon, tone }) => (
          <div key={fullLabel} className="soc-panel-hover p-3.5 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-medium uppercase tracking-wider text-zinc-400 truncate">
                  <span className="sm:hidden">{label}</span>
                  <span className="hidden sm:inline">{fullLabel}</span>
                </p>
                <p className="mt-1.5 sm:mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {value}
                </p>
              </div>
              <div className="flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.14] bg-white/[0.05]">
                <Icon className={`h-4 w-4 sm:h-5 sm:w-5 ${tone}`} />
              </div>
            </div>
            <p className="mt-2 sm:mt-3 text-[11px] sm:text-xs text-zinc-400 truncate">{sub}</p>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
        <div className="soc-panel p-4 sm:p-5 xl:col-span-8">
          <div className="mb-4 flex items-start sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-white">Network Activity &amp; Threats</h2>
              <p className="text-[11px] sm:text-xs text-zinc-400">Safe baseline traffic vs. flagged anomalies by hour</p>
            </div>
            <DemoBadge compact />
          </div>
          <div className="h-56 sm:h-72">
            <Line data={timelineData} options={baseChartOptions} />
          </div>
        </div>

        <div className="soc-panel p-4 sm:p-5 xl:col-span-4">
          <div className="mb-4">
            <h2 className="font-display text-sm sm:text-base font-semibold text-white">Severity Distribution</h2>
            <p className="text-[11px] sm:text-xs text-zinc-400">Breakdown across active detected threats</p>
          </div>
          <div className="h-48 sm:h-56">
            <Doughnut
              data={doughnutData}
              options={{
                ...baseChartOptions,
                scales: undefined,
                cutout: '66%',
              }}
            />
          </div>
          <div className="mt-4 grid grid-cols-4 gap-1.5 sm:gap-2 text-center">
            {[
              ['Critical', sevCounts.Critical, 'text-red-300'],
              ['High', sevCounts.High, 'text-orange-300'],
              ['Medium', sevCounts.Medium, 'text-amber-300'],
              ['Low', sevCounts.Low, 'text-zinc-100'],
            ].map(([lbl, val, cls]) => (
              <div key={lbl} className="rounded-lg bg-white/[0.04] py-2 border border-white/[0.08]">
                <p className={`font-display text-sm sm:text-base font-bold ${cls}`}>{val}</p>
                <p className="text-[10px] text-zinc-400">{lbl}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Protocol Chart + Recent Security Incidents */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
        <div className="soc-panel p-4 sm:p-5 xl:col-span-4">
          <div className="mb-4">
            <h2 className="font-display text-sm sm:text-base font-semibold text-white">Traffic by Protocol</h2>
            <p className="text-[11px] sm:text-xs text-zinc-400">Volume recorded in SQLite event log</p>
          </div>
          <div className="h-56 sm:h-64">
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
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 sm:px-5 py-3.5 sm:py-4">
            <div>
              <h2 className="font-display text-sm sm:text-base font-semibold text-white">Recent Incidents</h2>
              <p className="text-[11px] sm:text-xs text-zinc-400">Auto-escalated detections awaiting triage</p>
            </div>
            <Link
              to="/incidents"
              className="group inline-flex items-center gap-1 rounded-lg border border-white/[0.16] bg-white/[0.05] px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white hover:text-zinc-950"
            >
              View All
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-white/[0.03] border-b border-white/[0.08]">
                <tr>
                  <th className="soc-table-th">Incident</th>
                  <th className="soc-table-th">Source IP</th>
                  <th className="soc-table-th">Severity</th>
                  <th className="soc-table-th">Status</th>
                  <th className="soc-table-th">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(summary?.recent_incidents || []).map((inc) => (
                  <tr key={inc.id} className="hover:bg-white/[0.04] transition-colors">
                    <td className="soc-table-td max-w-[185px]">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-zinc-500 shrink-0">INC-{inc.id}</span>
                        <span className="truncate text-xs font-medium text-white">{inc.title}</span>
                      </div>
                    </td>
                    <td className="soc-table-td font-mono text-xs text-zinc-200">{inc.source_ip || '—'}</td>
                    <td className="soc-table-td"><SeverityBadge level={inc.severity} /></td>
                    <td className="soc-table-td"><StatusBadge status={inc.status} /></td>
                    <td className="soc-table-td font-mono text-xs text-zinc-400">{formatDateTime(inc.created_at)}</td>
                  </tr>
                ))}
                {(!summary?.recent_incidents || summary.recent_incidents.length === 0) && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-zinc-500">
                      No incidents recorded yet. Start Demo Monitoring to generate events.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-white/[0.02] px-4 sm:px-5 py-3 text-xs text-zinc-400">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-white" />
              Scikit-learn Isolation Forest engine
            </span>
            <Link to="/threat-detection" className="text-white hover:underline font-medium">
              Open Live Analyzer →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
