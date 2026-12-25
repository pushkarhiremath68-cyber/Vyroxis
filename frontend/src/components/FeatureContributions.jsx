import React from 'react';

export default function FeatureContributions({ items = [] }) {
  if (!items || items.length === 0) {
    return <p className="text-xs text-zinc-500">No feature deviation breakdown recorded for this event.</p>;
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
            ? 'bg-gradient-to-r from-zinc-200 to-amber-300'
            : 'bg-gradient-to-r from-zinc-400 to-white';

        return (
          <div key={item.feature} className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-zinc-200">{item.label || item.feature}</span>
              <span className="font-mono text-[11px] text-zinc-400">
                obs <strong className="text-white">{item.value}</strong> vs avg{' '}
                {item.baseline_mean} · <span className="text-white">{pct.toFixed(1)}%</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06] border border-white/[0.08]">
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
