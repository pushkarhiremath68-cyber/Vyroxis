export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function shortId(id) {
  return String(id || '').slice(0, 6).toUpperCase();
}

// Red, amber, and grey reserved strictly for alert severity
export function severityBadgeClass(level) {
  switch (level) {
    case 'Critical':
    case 'High':
      return 'bg-red-500/15 text-red-300 border-red-500/40';
    case 'Medium':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'Low':
    default:
      return 'bg-slate-500/15 text-slate-300 border-slate-500/40';
  }
}

// Status uses crisp neutral white/zinc matching the white-button obsidian UI
export function statusBadgeClass(status) {
  switch (status) {
    case 'Open':
    case 'Blocked (Simulated)':
    case 'Auto-Blocked (Simulated)':
      return 'bg-white/10 text-white border-white/30';
    case 'Resolved':
    case 'Auto-Resolved':
    case 'False Positive':
    default:
      return 'bg-zinc-500/15 text-zinc-300 border-zinc-600/60';
  }
}
