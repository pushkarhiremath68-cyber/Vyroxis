import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Line } from 'react-chartjs-2';
import { RefreshCw, Sparkles, Upload } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { trendChartOptions } from '../utils/chartSetup';
import { formatNumber } from '../utils/format';

export default function DashboardPage() {
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [summary, setSummary] = useState({ total_events: 0, anomalies: 0, open_alerts: 0 });
  const [trend, setTrend] = useState([]);
  const [loading, setLoading] = useState(true);
  const [runningSample, setRunningSample] = useState(false);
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
      setError(err?.response?.data?.error || 'Could not load dashboard metrics. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTrySample = async () => {
    setRunningSample(true);
    setError('');
    try {
      const { data } = await api.post('/uploads/sample', { contamination: 0.16, auto_triage: true });
      addToast(data.message);
      await loadData();
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not analyze sample logs. Please try again.');
    } finally {
      setRunningSample(false);
    }
  };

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

  const hasData = !loading && !error && summary.total_events > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-300">
          Simple overview of your uploaded network logs and flagged alerts.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={loadData} disabled={loading || runningSample} className="btn-secondary text-xs">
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
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
          <span>{error}</span>
          <button type="button" onClick={loadData} className="btn-secondary min-h-[32px] px-3 py-1 text-xs">
            Retry
          </button>
        </div>
      )}

      {/* 3 Core KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="panel p-5">
          <p className="text-xs font-medium text-zinc-400">Total Events</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {loading ? '—' : formatNumber(summary.total_events)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Rows checked from your files</p>
        </div>
        <div className="panel p-5">
          <p className="text-xs font-medium text-zinc-400">Anomalies</p>
          <p className="mt-2 text-3xl font-semibold text-white">
            {loading ? '—' : formatNumber(summary.anomalies)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Unusual events found</p>
        </div>
        <div className="panel p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-zinc-400">Open Alerts</p>
            {hasData && summary.open_alerts > 0 && (
              <button
                type="button"
                onClick={() => navigate('/alerts')}
                className="text-xs font-medium text-white underline underline-offset-4 hover:text-zinc-300"
              >
                Review
              </button>
            )}
          </div>
          <p className="mt-2 text-3xl font-semibold text-white">
            {loading ? '—' : formatNumber(summary.open_alerts)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Waiting for your decision</p>
        </div>
      </div>

      {/* Single Trend Chart or Guided 3-Step Empty State */}
      <div className="panel p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-white">Activity Trend</h2>
          <p className="text-xs text-zinc-400">Total events compared with flagged anomalies over time</p>
        </div>

        {loading ? (
          <div className="flex h-64 items-center justify-center text-sm text-zinc-400">
            Loading your data...
          </div>
        ) : error ? (
          <div className="flex h-48 items-center justify-center text-sm text-zinc-400">
            Fix the connection error above and click Retry to load your chart.
          </div>
        ) : trend.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.16] bg-black/30 px-5 py-8 text-center">
            <p className="text-base font-semibold text-white">Get started in 3 quick steps</p>
            <div className="mx-auto mt-4 grid max-w-2xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
              <div className="rounded-lg border border-white/[0.08] bg-black/40 p-3.5">
                <p className="font-mono text-[11px] text-zinc-400">STEP 1</p>
                <p className="mt-1 text-xs font-medium text-white">Upload or try sample logs</p>
                <p className="mt-1 text-[11px] text-zinc-400">Use your CSV/JSON file or click the sample button below.</p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-black/40 p-3.5">
                <p className="font-mono text-[11px] text-zinc-400">STEP 2</p>
                <p className="mt-1 text-xs font-medium text-white">Auto-Triage sorts threats</p>
                <p className="mt-1 text-[11px] text-zinc-400">Clear attacks are auto-blocked (simulated); low-risk spikes are auto-resolved.</p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-black/40 p-3.5">
                <p className="font-mono text-[11px] text-zinc-400">STEP 3</p>
                <p className="mt-1 text-xs font-medium text-white">Review doubtful alerts</p>
                <p className="mt-1 text-[11px] text-zinc-400">Check only uncertain cases and undo any auto-decision in 1 click.</p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                id="try-sample-dashboard-btn"
                onClick={handleTrySample}
                disabled={runningSample}
                className="btn-primary text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {runningSample ? 'Analyzing Sample Logs...' : 'Try Sample Logs (25 Rows)'}
              </button>
              <Link to="/upload" className="btn-secondary text-xs">
                Upload My Own File
              </Link>
            </div>
            <p className="mt-3 text-[11px] text-zinc-500">
              No fake data is added automatically — sample logs run only when you click the button.
            </p>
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
