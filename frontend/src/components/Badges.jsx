import React from 'react';
import { severityBadgeClass, statusBadgeClass } from '../utils/format';

export function SeverityBadge({ level }) {
  const dot =
    level === 'Critical'
      ? 'bg-red-400'
      : level === 'High'
      ? 'bg-orange-400'
      : level === 'Medium'
      ? 'bg-amber-400'
      : 'bg-emerald-400';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${severityBadgeClass(level)}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {level || 'Low'}
    </span>
  );
}

export function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${statusBadgeClass(status)}`}
    >
      {status || 'Unknown'}
    </span>
  );
}

export function DemoBadge({ compact = false }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border border-white/25 bg-white/[0.07] font-mono font-semibold uppercase tracking-wider text-zinc-200 ${
        compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
      }`}
      title="Synthetic simulated telemetry generated for demonstration"
    >
      DEMO DATA
    </span>
  );
}

export function ProtocolTag({ protocol }) {
  return (
    <span className="inline-flex items-center rounded bg-white/[0.06] border border-white/[0.14] px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-100">
      {protocol || 'TCP'}
    </span>
  );
}
