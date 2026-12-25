import React, { useCallback, useEffect, useState } from 'react';
import { BrainCircuit, Cpu, Play, RefreshCw, Sparkles } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMonitor } from '../context/MonitorContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../utils/format';
import { DemoBadge, ProtocolTag, SeverityBadge } from '../components/Badges';
import FeatureContributions from '../components/FeatureContributions';
import Pagination from '../components/Pagination';

const PRESETS = {
  normal: {
    label: 'Normal HTTPS',
    source_ip: '10.0.1.24', dest_ip: '142.250.190.78', source_port: 51420, dest_port: 443,
    protocol: 'HTTPS', event_type: 'Normal Web Request', packet_count: 22,
    bytes_transferred: 12400, duration_ms: 340, failed_attempts: 0,
  },
  brute_force: {
    label: 'SSH Brute Force',
    source_ip: '185.220.101.34', dest_ip: '10.0.1.14', source_port: 44910, dest_port: 22,
    protocol: 'SSH', event_type: 'SSH Brute Force Probe', packet_count: 340,
    bytes_transferred: 62000, duration_ms: 920, failed_attempts: 34,
  },
  exfiltration: {
    label: 'Data Exfiltration',
    source_ip: '10.0.2.27', dest_ip: '194.26.135.88', source_port: 55110, dest_port: 4444,
    protocol: 'TCP', event_type: 'Suspicious Outbound Transfer', packet_count: 2450,
    bytes_transferred: 4200000, duration_ms: 5400, failed_attempts: 1,
  },
  ddos: {
    label: 'Traffic Spike / Flood',
    source_ip: '45.155.205.233', dest_ip: '10.0.1.10', source_port: 28100, dest_port: 80,
    protocol: 'UDP', event_type: 'Volumetric Flood Spike', packet_count: 6800,
    bytes_transferred: 2900000, duration_ms: 310, failed_attempts: 2,
  },
};

export default function ThreatDetectionPage() {
  const { user } = useAuth();
  const { dataVersion, bumpVersion } = useMonitor();
  const { addToast } = useToast();

  const [modelInfo, setModelInfo] = useState(null);
  const [threats, setThreats] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, per_page: 8, total: 0, pages: 1 });
  const [severityFilter, setSeverityFilter] = useState('All');

  const [form, setForm] = useState({ ...PRESETS.brute_force, save_to_db: true });
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [retraining, setRetraining] = useState(false);

  const loadModel = useCallback(async () => {
    try {
      const { data } = await api.get('/ml/info');
      setModelInfo(data);
    } catch {
      // ignore
    }
  }, []);

  const loadThreats = useCallback(async (page = 1) => {
    const { data } = await api.get('/threats', {
      params: { page, per_page: 8, severity: severityFilter !== 'All' ? severityFilter : undefined },
    });
    setThreats(data.items);
    setPagination(data.pagination);
  }, [severityFilter]);

  useEffect(() => {
    loadModel();
  }, [loadModel]);

  useEffect(() => {
    loadThreats(1);
  }, [loadThreats, dataVersion]);

  const handleAnalyze = async (e) => {
    e.preventDefault();
    setAnalyzing(true);
    try {
      const payload = {
        source_ip: form.source_ip,
        dest_ip: form.dest_ip,
        source_port: Number(form.source_port),
        dest_port: Number(form.dest_port),
        protocol: form.protocol,
        event_type: form.event_type,
        packet_count: Number(form.packet_count),
        bytes_transferred: Number(form.bytes_transferred),
        duration_ms: Number(form.duration_ms),
        failed_attempts: Number(form.failed_attempts),
        save_to_db: Boolean(form.save_to_db),
      };
      const { data } = await api.post('/ml/predict', payload);
      setResult(data.prediction);
      if (data.saved) {
        addToast(`Analyzed & saved event #${data.saved.event_id} (${data.prediction.risk_level})`, 'success');
        bumpVersion();
        loadThreats(1);
      } else {
        addToast(`Analysis complete: ${data.prediction.risk_level} risk`, 'info');
      }
    } catch (err) {
      addToast(err?.response?.data?.error || 'ML analysis failed', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      const { data } = await api.post('/ml/retrain', { contamination: 0.14 });
      setModelInfo(data.metadata);
      addToast('Isolation Forest retrained on sample dataset.', 'success');
    } catch (err) {
      addToast(err?.response?.data?.error || 'Retraining requires admin role', 'error');
    } finally {
      setRetraining(false);
    }
  };

  const metrics = modelInfo?.metrics || {};

  return (
    <div className="space-y-6">
      {/* Model Telemetry Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        <div className="soc-panel p-4 xl:col-span-2 flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white">
              <BrainCircuit className="h-3.5 w-3.5" /> Active ML Engine
            </p>
            <p className="mt-1 font-display text-base font-semibold text-white">
              {modelInfo?.model_name || 'Isolation Forest'}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">
              {modelInfo?.total_dataset_rows || 2500} synthetic samples · {modelInfo?.hyperparameters?.n_estimators || 200} trees
            </p>
          </div>
          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={handleRetrain}
              disabled={retraining}
              className="soc-btn-ghost py-1.5 px-2.5 text-xs shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retraining ? 'animate-spin' : ''}`} />
              Retrain
            </button>
          )}
        </div>

        {[
          ['Precision*', metrics.precision != null ? `${(metrics.precision * 100).toFixed(1)}%` : '—', 'text-white'],
          ['Recall*', metrics.recall != null ? `${(metrics.recall * 100).toFixed(1)}%` : '—', 'text-white'],
          ['F1 / ROC-AUC*', metrics.f1_score != null ? `${metrics.f1_score.toFixed(3)} / ${metrics.roc_auc.toFixed(3)}` : '—', 'text-white'],
        ].map(([label, val, cls]) => (
          <div key={label} className="soc-panel p-4">
            <p className="text-[11px] uppercase tracking-wider text-zinc-400">{label}</p>
            <p className={`mt-1.5 font-display text-2xl font-bold ${cls}`}>{val}</p>
            <p className="mt-0.5 text-[10px] text-zinc-500">*Synthetic holdout evaluation</p>
          </div>
        ))}
      </div>

      {/* Honest Model Limitations Banner */}
      <div className="rounded-xl border border-sky-400/25 bg-[#061020]/70 px-4 py-3 text-xs leading-relaxed text-zinc-300">
        <strong className="font-semibold text-sky-300">Model Limitations:</strong>{' '}
        Isolation Forest performs unsupervised anomaly detection on packet metadata only (counts, bytes, duration, ports, failed logins) trained on synthetic baseline data. It cannot inspect encrypted payloads, may flag legitimate high-volume backups as suspicious, and confidence scores are heuristic distance scalings rather than calibrated attack probabilities.
      </div>

      {/* Interactive Live Analyzer + Output */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="soc-panel p-5 xl:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Interactive Traffic Analyzer</h2>
              <p className="text-xs text-zinc-400">Send network metadata directly to Flask + Scikit-learn</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setForm({ ...preset, save_to_db: form.save_to_db })}
                  className="rounded-md border border-white/[0.14] bg-black/55 px-2 py-1 text-[10px] font-medium text-zinc-300 hover:border-white/60 hover:bg-white/[0.10] hover:text-white transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleAnalyze} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="soc-label">Source IP</label>
                <input className="soc-input font-mono text-xs" value={form.source_ip} onChange={(e) => setForm({ ...form, source_ip: e.target.value })} required />
              </div>
              <div>
                <label className="soc-label">Destination IP</label>
                <input className="soc-input font-mono text-xs" value={form.dest_ip} onChange={(e) => setForm({ ...form, dest_ip: e.target.value })} required />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="soc-label">Protocol</label>
                <select className="soc-select w-full text-xs" value={form.protocol} onChange={(e) => setForm({ ...form, protocol: e.target.value })}>
                  {['HTTPS', 'HTTP', 'SSH', 'TCP', 'UDP', 'DNS', 'ICMP'].map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="soc-label">Dest Port</label>
                <input type="number" min="0" max="65535" className="soc-input font-mono text-xs" value={form.dest_port} onChange={(e) => setForm({ ...form, dest_port: e.target.value })} required />
              </div>
              <div>
                <label className="soc-label">Failed Logins</label>
                <input type="number" min="0" max="10000" className="soc-input font-mono text-xs" value={form.failed_attempts} onChange={(e) => setForm({ ...form, failed_attempts: e.target.value })} required />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="soc-label">Packets</label>
                <input type="number" min="1" className="soc-input font-mono text-xs" value={form.packet_count} onChange={(e) => setForm({ ...form, packet_count: e.target.value })} required />
              </div>
              <div>
                <label className="soc-label">Bytes</label>
                <input type="number" min="0" className="soc-input font-mono text-xs" value={form.bytes_transferred} onChange={(e) => setForm({ ...form, bytes_transferred: e.target.value })} required />
              </div>
              <div>
                <label className="soc-label">Duration (ms)</label>
                <input type="number" min="1" className="soc-input font-mono text-xs" value={form.duration_ms} onChange={(e) => setForm({ ...form, duration_ms: e.target.value })} required />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.save_to_db}
                  onChange={(e) => setForm({ ...form, save_to_db: e.target.checked })}
                  className="rounded border-white/25 bg-black/55 text-white focus:ring-white/40 accent-white"
                />
                Persist event &amp; trigger alerts in database
              </label>
              <button
                type="submit"
                id="run-ml-analysis-btn"
                disabled={analyzing}
                className="soc-btn-primary text-xs"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {analyzing ? 'Scoring...' : 'Run ML Detection'}
              </button>
            </div>
          </form>
        </div>

        {/* Live ML Verdict Panel */}
        <div className="soc-panel p-5 xl:col-span-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-white">Inference Verdict &amp; Explainability</h2>
            <span className="flex items-center gap-1 font-mono text-[10px] text-white">
              <Cpu className="h-3.5 w-3.5" /> Real-time
            </span>
          </div>

          {!result ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.14] bg-white/[0.025] p-8 text-center">
              <Sparkles className="h-8 w-8 text-zinc-600 mb-3" />
              <p className="text-sm font-medium text-zinc-300">Ready to Analyze Traffic</p>
              <p className="mt-1 max-w-xs text-xs text-zinc-500">
                Choose a preset or enter custom traffic metadata, then click <strong className="text-zinc-300">Run ML Detection</strong> to inspect anomaly scores and feature attribution.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.14] bg-black/60 p-4">
                <div>
                  <p className="text-xs font-medium text-zinc-400">{result.category}</p>
                  <p className="mt-0.5 font-display text-lg font-semibold text-white">{result.title}</p>
                </div>
                <SeverityBadge level={result.risk_level} />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
                <div className="rounded-lg border border-white/[0.09] bg-white/[0.03] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Confidence</p>
                  <p className="mt-1 font-mono text-lg font-bold text-white">{result.confidence}%</p>
                </div>
                <div className="rounded-lg border border-white/[0.09] bg-white/[0.03] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Anomaly Score</p>
                  <p className="mt-1 font-mono text-lg font-bold text-zinc-200">{result.anomaly_score}</p>
                </div>
                <div className="rounded-lg border border-white/[0.09] bg-white/[0.03] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Status</p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">{result.detection_status}</p>
                </div>
              </div>

              <div className="rounded-lg border border-white/[0.14] bg-white/[0.04] p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-200 mb-1">Why it was flagged / classified</p>
                <p className="text-xs leading-relaxed text-zinc-100">{result.explanation}</p>
                <p className="mt-2 text-[11px] text-white">
                  <strong>Recommended:</strong> {result.recommended_action}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  Top Contributing Features
                </p>
                <FeatureContributions items={result.feature_contributions} />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Flagged Threats Log */}
      <div className="soc-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.09] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-sm font-semibold text-white">AI-Detected Threats Archive</h2>
            <DemoBadge compact />
          </div>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="soc-select text-xs"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-white/[0.09] bg-white/[0.03]">
              <tr>
                <th className="soc-table-th">Threat</th>
                <th className="soc-table-th">Category</th>
                <th className="soc-table-th">Source → Dest</th>
                <th className="soc-table-th">Proto</th>
                <th className="soc-table-th">Severity</th>
                <th className="soc-table-th">Confidence</th>
                <th className="soc-table-th">Detected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {threats.map((t) => (
                <tr key={t.id} className="hover:bg-white/[0.045] transition-colors">
                  <td className="soc-table-td max-w-[230px]">
                    <p className="truncate text-xs font-medium text-white">{t.title}</p>
                    <p className="truncate text-[11px] text-zinc-500">{t.explanation}</p>
                  </td>
                  <td className="soc-table-td text-xs text-zinc-300">{t.category}</td>
                  <td className="soc-table-td font-mono text-xs text-zinc-200">
                    {t.source_ip} → {t.dest_ip}:{t.dest_port}
                  </td>
                  <td className="soc-table-td"><ProtocolTag protocol={t.protocol} /></td>
                  <td className="soc-table-td"><SeverityBadge level={t.severity} /></td>
                  <td className="soc-table-td font-mono text-xs text-white">{t.confidence}%</td>
                  <td className="soc-table-td font-mono text-xs text-zinc-400">{formatDateTime(t.detected_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          page={pagination.page}
          pages={pagination.pages}
          total={pagination.total}
          perPage={pagination.per_page}
          onPageChange={(p) => loadThreats(p)}
        />
      </div>
    </div>
  );
}
