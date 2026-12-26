import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, RefreshCw, Sparkles, Upload, X } from 'lucide-react';
import api, { downloadSampleFile } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatNumber } from '../utils/format';

const PRESETS = [
  { label: 'Strict (5%)', value: '0.05' },
  { label: 'Balanced (10%)', value: '0.10' },
  { label: 'Sensitive (20%)', value: '0.20' },
];

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadPage() {
  const { addToast } = useToast();
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [contamination, setContamination] = useState('0.10');
  const [autoTriage, setAutoTriage] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [runningSample, setRunningSample] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState([]);
  const [validationWarnings, setValidationWarnings] = useState([]);
  const [result, setResult] = useState(null);

  const [uploads, setUploads] = useState([]);
  const [loadingUploads, setLoadingUploads] = useState(true);
  const [listError, setListError] = useState('');

  const clearSelectedFile = () => {
    setFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const loadUploads = useCallback(async () => {
    setLoadingUploads(true);
    setListError('');
    try {
      const { data } = await api.get('/uploads');
      setUploads(data.items || []);
    } catch (err) {
      setListError(err?.response?.data?.error || 'Could not load upload history.');
    } finally {
      setLoadingUploads(false);
    }
  }, []);

  useEffect(() => {
    loadUploads();
  }, [loadUploads]);

  const parsedNum = Number(contamination);
  const sensitivityPct = Number.isFinite(parsedNum) ? Math.round(parsedNum * 100) : 10;

  const handleFilePick = (picked) => {
    if (!picked) return;
    setFile(picked);
    setError('');
    setValidationErrors([]);
    setValidationWarnings([]);
    setResult(null);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) {
      handleFilePick(dropped);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setValidationErrors([]);
    setValidationWarnings([]);
    setResult(null);

    if (!file) {
      setError('Please choose a .csv or .json file first — or click "Try Sample Logs".');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('contamination', String(Number.isFinite(parsedNum) ? parsedNum : 0.10));
    formData.append('auto_triage', String(autoTriage));

    setSubmitting(true);
    try {
      const { data } = await api.post('/uploads', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(data.upload);
      setValidationWarnings(data.validation_warnings || []);
      const nonWarn = (data.validation_errors || []).filter((m) => !(m.includes('ignored ') && m.includes('extra column')));
      setValidationErrors(nonWarn);
      clearSelectedFile();
      addToast(data.message);
      loadUploads();
    } catch (err) {
      setError(err?.response?.data?.error || 'Upload or detection failed.');
      setValidationErrors(err?.response?.data?.validation_errors || []);
      setValidationWarnings(err?.response?.data?.validation_warnings || []);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunSample = async () => {
    setError('');
    setValidationErrors([]);
    setValidationWarnings([]);
    setResult(null);
    setRunningSample(true);
    try {
      const safeSens = Number.isFinite(parsedNum) ? Math.min(0.4, Math.max(0.01, parsedNum)) : 0.16;
      const { data } = await api.post('/uploads/sample', {
        contamination: safeSens,
        auto_triage: autoTriage,
      });
      setResult(data.upload);
      addToast(data.message);
      loadUploads();
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not analyze sample logs.');
    } finally {
      setRunningSample(false);
    }
  };

  const busy = submitting || runningSample;

  return (
    <div className="space-y-6">
      <div className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="text-base font-semibold text-white">Upload &amp; Analyze Logs</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Drop a <span className="font-mono text-zinc-200">.csv</span> or <span className="font-mono text-zinc-200">.json</span> file (10–5,000 rows, max 5 MB), or test instantly with sample data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="try-sample-btn"
              onClick={handleRunSample}
              disabled={busy}
              className="btn-primary text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {runningSample ? 'Running...' : 'Try Sample Logs'}
            </button>
            <button type="button" onClick={() => downloadSampleFile('csv')} className="btn-secondary text-xs">
              <Download className="h-3.5 w-3.5" />
              Sample CSV
            </button>
            <button type="button" onClick={() => downloadSampleFile('json')} className="btn-secondary text-xs">
              <Download className="h-3.5 w-3.5" />
              Sample JSON
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* Drag-and-drop / File Picker */}
          <div>
            <label htmlFor="log-file-input" className="field-label">1. Choose your log file</label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`rounded-lg border border-dashed p-5 text-center transition-colors ${
                dragging
                  ? 'border-white/60 bg-white/[0.08]'
                  : 'border-white/[0.16] bg-black/35 hover:border-white/30'
              }`}
            >
              <input
                ref={fileInputRef}
                id="log-file-input"
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                className="sr-only"
              />
              {file ? (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <span className="font-mono text-xs text-white">{file.name}</span>
                  <span className="text-xs text-zinc-400">({formatFileSize(file.size)})</span>
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    className="inline-flex items-center gap-1 rounded border border-white/20 px-2 py-1 text-[11px] text-zinc-300 hover:border-white/45 hover:text-white"
                  >
                    <X className="h-3 w-3" /> Remove
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-zinc-300">
                    Drag &amp; drop a CSV or JSON file here, or click below to browse.
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-secondary min-h-[34px] px-3.5 py-1.5 text-xs"
                  >
                    Choose File
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Friendly Sensitivity Slider + Presets */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="contamination-input" className="field-label mb-0">
                2. Detection Sensitivity — <span className="text-white">{sensitivityPct}%</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => {
                  const active = Math.abs(parsedNum - Number(p.value)) < 0.005;
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setContamination(p.value)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] transition-colors ${
                        active
                          ? 'border-white bg-white font-semibold text-zinc-950'
                          : 'border-white/[0.16] bg-black/40 text-zinc-300 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              id="contamination-input"
              type="range"
              min="0.01"
              max="0.40"
              step="0.01"
              value={Number.isFinite(parsedNum) ? parsedNum : 0.10}
              onChange={(e) => setContamination(e.target.value)}
              className="w-full accent-white"
            />
            <p className="text-xs text-zinc-400">
              Controls roughly how many unusual rows get flagged (lower = fewer, stricter alerts; higher = catches more subtle anomalies).
            </p>
          </div>

          {/* Smart Auto-Triage ON/OFF Toggle */}
          <div className="rounded-lg border border-white/[0.12] bg-black/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-white">3. Smart Auto-Triage</p>
                <p className="mt-1 text-xs text-zinc-400">
                  {autoTriage
                    ? 'ON — Clear attacks are auto-blocked (simulated), minor spikes are auto-resolved, and doubtful events stay Open for review.'
                    : 'OFF — All flagged alerts stay Open so you can review and decide every alert manually.'}
                </p>
              </div>
              <div className="inline-flex rounded-md border border-white/[0.16] bg-black/50 p-0.5" role="group" aria-label="Smart Auto-Triage toggle">
                <button
                  type="button"
                  id="auto-triage-on-btn"
                  onClick={() => setAutoTriage(true)}
                  disabled={busy}
                  className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                    autoTriage ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  ON
                </button>
                <button
                  type="button"
                  id="auto-triage-off-btn"
                  onClick={() => setAutoTriage(false)}
                  disabled={busy}
                  className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                    !autoTriage ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  OFF
                </button>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              No AI can guarantee 100% accuracy — ambiguous cases stay Open, blocks are simulated only, and any auto-decision can be undone in 1 click.
            </p>
          </div>

          <details className="rounded-lg border border-white/[0.08] bg-black/30 px-4 py-2.5 text-xs text-zinc-400">
            <summary className="cursor-pointer font-medium text-zinc-200 hover:text-white">
              Which columns should my file have?
            </summary>
            <div className="mt-2.5 space-y-1.5 leading-relaxed">
              <p><strong className="text-white">Required:</strong> <span className="font-mono text-zinc-200">timestamp</span> (e.g. <span className="font-mono">2026-12-25T10:15:00Z</span>) and <span className="font-mono text-zinc-200">source_ip</span> (e.g. <span className="font-mono">198.51.100.47</span>).</p>
              <p><strong className="text-white">Optional (improves accuracy):</strong> <span className="font-mono text-zinc-300">dest_ip, protocol, dest_port, packet_count, bytes_transferred, duration_ms, failed_attempts</span>.</p>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" id="run-detection-btn" disabled={busy || !file} className="btn-primary">
              <Upload className="h-4 w-4" />
              {submitting ? 'Checking & Analyzing...' : 'Upload & Run Detection'}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">
            {error}
          </div>
        )}

        {validationErrors.length > 0 && (
          <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            <p className="font-semibold mb-1.5">Skipped invalid rows ({validationErrors.length}):</p>
            <ul className="list-disc pl-5 space-y-1">
              {validationErrors.map((msg, i) => (
                <li key={i} className="font-mono">{msg}</li>
              ))}
            </ul>
          </div>
        )}

        {validationWarnings.length > 0 && (
          <div className="mt-4 rounded-lg border border-white/20 bg-white/[0.05] px-4 py-3 text-xs text-zinc-300">
            <p className="font-semibold mb-1.5 text-white">Notes ({validationWarnings.length}):</p>
            <ul className="list-disc pl-5 space-y-1">
              {validationWarnings.map((msg, i) => (
                <li key={i} className="font-mono">{msg}</li>
              ))}
            </ul>
          </div>
        )}

        {result && (
          <div className="mt-5 rounded-lg border border-white/25 bg-white/[0.06] p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-white">
                  Done — {result.filename} {result.is_sample ? '(Sample)' : ''}
                </p>
                <p className="mt-1 text-xs text-zinc-300">
                  Checked <strong className="text-white">{formatNumber(result.valid_rows)}</strong> valid row(s)
                  {result.skipped_rows > 0 ? (
                    <>, skipped <strong className="text-white">{formatNumber(result.skipped_rows)}</strong> invalid</>
                  ) : null}
                  , and flagged <strong className="text-white">{formatNumber(result.anomalies_found)}</strong> alert(s).
                </p>
                {result.auto_triage && (
                  <p className="mt-1 text-xs text-zinc-300">
                    Auto-Triage: <strong className="text-white">{formatNumber(result.auto_blocked || 0)}</strong> auto-blocked (simulated),{' '}
                    <strong className="text-white">{formatNumber(result.auto_resolved || 0)}</strong> auto-resolved,{' '}
                    <strong className="text-white">{formatNumber(result.needs_review ?? result.anomalies_found)}</strong> need review.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to="/alerts" className="btn-primary text-xs">
                  Review Alerts
                </Link>
                <Link to="/history" className="btn-secondary text-xs">
                  View History
                </Link>
                <Link to="/dashboard" className="btn-secondary text-xs">
                  View Dashboard
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Upload History */}
      <div className="panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-white">Uploaded Files</h2>
          <button type="button" onClick={loadUploads} disabled={loadingUploads} className="btn-secondary min-h-[32px] px-2.5 py-1 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {listError ? (
          <div className="px-5 py-6 text-center text-sm text-red-300" role="alert">
            {listError}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-white/[0.08] bg-black/40">
                <tr>
                  <th className="table-th">File</th>
                  <th className="table-th">Format</th>
                  <th className="table-th">Valid Rows</th>
                  <th className="table-th">Skipped</th>
                  <th className="table-th">Alerts Found</th>
                  <th className="table-th">Uploaded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {loadingUploads ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-zinc-400">
                      Loading uploads...
                    </td>
                  </tr>
                ) : uploads.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-zinc-400">
                      No files analyzed yet. Upload a file or click <strong className="text-white">Try Sample Logs</strong> above.
                    </td>
                  </tr>
                ) : (
                  uploads.map((u) => (
                    <tr key={u.id} className="hover:bg-white/[0.04]">
                      <td className="table-td font-medium text-white">
                        {u.filename}
                        {u.is_sample && (
                          <span className="ml-2 rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-zinc-200">
                            Sample
                          </span>
                        )}
                      </td>
                      <td className="table-td font-mono uppercase text-xs text-zinc-300">{u.format}</td>
                      <td className="table-td font-mono">{formatNumber(u.valid_rows)}</td>
                      <td className="table-td font-mono">{formatNumber(u.skipped_rows)}</td>
                      <td className="table-td font-mono text-white">{formatNumber(u.anomalies_found)}</td>
                      <td className="table-td font-mono text-xs text-zinc-400">{formatDateTime(u.created_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
