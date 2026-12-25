export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatTimeShort(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function severityBadgeClass(level) {
  switch (level) {
    case 'Critical':
      return 'bg-red-500/15 text-red-300 border-red-500/35';
    case 'High':
      return 'bg-orange-500/15 text-orange-300 border-orange-500/35';
    case 'Medium':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    case 'Low':
    default:
      return 'bg-emerald-500/12 text-emerald-300 border-emerald-400/30';
  }
}

export function statusBadgeClass(status) {
  switch (status) {
    case 'Resolved':
    case 'Mitigated':
    case 'Normal':
      return 'bg-emerald-500/12 text-emerald-300 border-emerald-400/30';
    case 'Contained':
    case 'Blocked (Simulated)':
    case 'Simulated':
      return 'bg-white/[0.08] text-white border-white/25';
    case 'Investigated':
      return 'bg-sky-500/15 text-sky-300 border-sky-400/35';
    case 'Investigating':
    case 'Acknowledged':
    case 'Approved':
      return 'bg-amber-500/12 text-amber-300 border-amber-400/30';
    case 'Flagged':
    case 'Open':
      return 'bg-red-500/12 text-red-300 border-red-400/30';
    case 'Suspicious':
      return 'bg-orange-500/12 text-orange-300 border-orange-400/30';
    case 'Reverted':
      return 'bg-white/[0.04] text-zinc-400 border-white/15';
    default:
      return 'bg-white/[0.06] text-zinc-300 border-white/15';
  }
}
