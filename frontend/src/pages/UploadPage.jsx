import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, RefreshCw, Upload } from 'lucide-react';
import api, { downloadSampleFile } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatNumber } from '../utils/format';

export default function UploadPage() {
  const { addToast } = useToast();
  const [file, setFile] = useState(null);
  const [contamination, setContamination] = useState('0.10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState([]);
  const [result, setResult] = useState(null);

  const [uploads, setUploads] = useState([]);
  const [loadingUploads, setLoadingUploads] = useState(true);
  const [listError, setListError] = useState('');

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setValidationErrors([]);
    setResult(null);

    if (!file) {
      setError('Please choose a .csv or .json log file first.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('contamination', contamination);

    setSubmitting(true);
    try {
      const { data } = await api.post('/uploads', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(data.upload);
      setValidationErrors(data.validation_errors || []);
      setFile(null);
      addToast(data.message);
      loadUploads();
    } catch (err) {
      setError(err?.response?.data?.error || 'Upload or detection failed.');
      setValidationErrors(err?.response?.data?.validation_errors || []);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="text-base font-semibold text-white">Upload Network Logs</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Accepted formats: <span className="font-mono text-zinc-200">.csv</span> or{' '}
              <span className="font-mono text-zinc-200">.json</span> (max 5 MB, 10–5,000 rows).
              Required columns: <span className="font-mono text-zinc-200">timestamp</span>,{' '}
              <span className="font-mono text-zinc-200">source_ip</span>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="log-file-input" className="field-label">Log File (.csv or .json)</label>
              <input
                id="log-file-input"
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setError('');
                }}
                className="input file:mr-3 file:rounded file:border file:border-white/20 file:bg-white/10 file:px-3 file:py-1 file:text-xs file:font-medium file:text-white hover:file:bg-white/20"
              />
            </div>

            <div>
              <label htmlFor="contamination-input" className="field-label">
                Anomaly Sensitivity ({Math.round(Number(contamination) * 100)}%)
              </label>
              <input
                id="contamination-input"
                type="number"
                min="0.01"
                max="0.40"
                step="0.01"
                value={contamination}
                onChange={(e) => setContamination(e.target.value)}
                className="input font-mono"
              />
            </div>
          </div>

          <p className="text-xs text-zinc-400">
            Optional numeric columns:{' '}
            <span className="font-mono text-zinc-200">
              dest_ip, protocol, dest_port, packet_count, bytes_transferred, duration_ms, failed_attempts
            </span>
            . Isolation Forest is fitted directly on your uploaded rows.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" id="run-detection-btn" disabled={submitting} className="btn-primary">
              <Upload className="h-4 w-4" />
              {submitting ? 'Validating & Running Detection...' : 'Upload & Run Detection'}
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
            <p className="font-semibold mb-1.5">Row validation warnings ({validationErrors.length}):</p>
            <ul className="list-disc pl-5 space-y-1">
              {validationErrors.map((msg, i) => (
                <li key={i} className="font-mono">{msg}</li>
              ))}
            </ul>
          </div>
        )}

        {result && (
          <div className="mt-5 rounded-lg border border-white/25 bg-white/[0.06] p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-white">Detection Complete — {result.filename}</p>
                <p className="mt-1 text-xs text-zinc-300">
                  Processed <strong className="text-white">{formatNumber(result.valid_rows)}</strong> valid row(s),
                  skipped <strong className="text-white">{formatNumber(result.skipped_rows)}</strong>,
                  flagged <strong className="text-white">{formatNumber(result.anomalies_found)}</strong> anomaly alert(s).
                </p>
              </div>
              <Link to="/alerts" className="btn-primary text-xs">
                View Alerts
              </Link>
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

        {listError && (
          <div className="px-5 py-4 text-sm text-red-300" role="alert">{listError}</div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b border-white/[0.08] bg-black/40">
              <tr>
                <th className="table-th">File</th>
                <th className="table-th">Format</th>
                <th className="table-th">Valid Rows</th>
                <th className="table-th">Skipped</th>
                <th className="table-th">Anomalies</th>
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
                    No files uploaded yet.
                  </td>
                </tr>
              ) : (
                uploads.map((u) => (
                  <tr key={u.id} className="hover:bg-white/[0.04]">
                    <td className="table-td font-medium text-white">{u.filename}</td>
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
      </div>
    </div>
  );
}
