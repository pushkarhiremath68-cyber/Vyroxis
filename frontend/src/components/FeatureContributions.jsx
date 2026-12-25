import React from 'react';

export default function FeatureContributions({ items = [] }) {
  if (!items || items.length === 0) {
    return <p className="text-xs text-slate-500">No feature deviation breakdown recorded for this event.</p>;
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = Math.max(0, Math.min(100, Number(item.contribution_pct || 0)));
        const z = Number(item.z_score || 0);
        const barColor =
          z >= 2.5
            ? 'bg-gradient-to-r from-red-500 to-orange-400'
            : z >= 1.2
            ? 'bg-gradient-to-r from-amber-500 to-sky-400'
            : 'bg-gradient-to-r from-cyber-blue to-cyber-green';

        return (
          <div key={item.feature} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-200">{item.label || item.feature}</span>
              <span className="font-mono text-[11px] text-slate-400">
                obs <strong className="text-slate-200">{item.value}</strong> vs avg{' '}
                {item.baseline_mean} · <span className="text-sky-300">{pct.toFixed(1)}%</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-navy-950 border border-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                style={{ width: `${Math.max(pct, 3)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
