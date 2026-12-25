import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Line } from 'react-chartjs-2';
import { RefreshCw, Upload } from 'lucide-react';
import api from '../services/api';
import { trendChartOptions } from '../utils/chartSetup';
import { formatNumber } from '../utils/format';

export default function DashboardPage() {
  const [summary, setSummary] = useState({ total_events: 0, anomalies: 0, open_alerts: 0 });
  const [trend, setTrend] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, chartRes] = await Promise.all([
        api.get('/dashboard/summary'),
        api.get('/dashboard/charts'),
      ]);
      setSummary(sumRes.data);
      setTrend(chartRes.data.trend || []);
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const chartData = {
    labels: trend.map((t) => t.label),
    datasets: [
      {
        label: 'Total Events',
        data: trend.map((t) => t.total),
        borderColor: '#f4f4f5',
        backgroundColor: '#f4f4f5',
        tension: 0.25,
        pointRadius: 3,
      },
      {
        label: 'Anomalies',
        data: trend.map((t) => t.anomalies),
        borderColor: '#ef4444',
        backgroundColor: '#ef4444',
        tension: 0.25,
        pointRadius: 3,
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-300">Overview of uploaded network log events and detected anomalies.</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={loadData} disabled={loading} className="btn-secondary text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link to="/upload" className="btn-primary text-xs">
            <Upload className="h-3.5 w-3.5" />
            Upload Logs
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
          {error}
        </div>
      )}

      {/* 3 Core KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="panel p-5">
          <p className="text-xs font-medium text-zinc-400">Total Events</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {loading ? '—' : formatNumber(summary.total_events)}
          </p>
        </div>
        <div className="panel p-5">
          <p className="text-xs font-medium text-zinc-400">Anomalies</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {loading ? '—' : formatNumber(summary.anomalies)}
          </p>
        </div>
        <div className="panel p-5">
          <p className="text-xs font-medium text-zinc-400">Open Alerts</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {loading ? '—' : formatNumber(summary.open_alerts)}
          </p>
        </div>
      </div>

      {/* Single Trend Chart or Empty State */}
      <div className="panel p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-white">Events &amp; Anomalies Trend</h2>
          <p className="text-xs text-zinc-400">Grouped across timestamps from your uploaded logs</p>
        </div>

        {loading ? (
          <div className="flex h-64 items-center justify-center text-sm text-zinc-400">
            Loading trend data...
          </div>
        ) : trend.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.16] bg-black/30 px-4 text-center">
            <p className="text-sm font-medium text-zinc-100">No log data uploaded yet</p>
            <p className="mt-1 text-xs text-zinc-400">
              Upload a CSV or JSON file (or download the sample file on Upload &amp; Detect) to run anomaly detection.
            </p>
            <Link to="/upload" className="btn-primary mt-4 text-xs">
              Go to Upload &amp; Detect
            </Link>
          </div>
        ) : (
          <div className="h-72">
            <Line data={chartData} options={trendChartOptions} />
          </div>
        )}
      </div>
    </div>
  );
}
