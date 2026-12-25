import React from 'react';

export default function FeatureContributions({ items = [] }) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-slate-400">No feature comparison available for this alert.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-white/[0.10]">
      <table className="w-full text-left">
        <thead className="border-b border-white/[0.08] bg-black/50">
          <tr>
            <th className="table-th py-2">Feature</th>
            <th className="table-th py-2">Observed</th>
            <th className="table-th py-2">Normal Avg</th>
            <th className="table-th py-2">Normal Median</th>
            <th className="table-th py-2">Deviation (z)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.07]">
          {items.map((item) => {
            const z = Number(item.z_score || 0);
            const unusual = Math.abs(z) >= 1.5;
            return (
              <tr key={item.feature} className={unusual ? 'bg-white/[0.05]' : ''}>
                <td className="table-td py-2 font-medium text-white">{item.label}</td>
                <td className={`table-td py-2 font-mono ${unusual ? 'text-white font-semibold' : 'text-zinc-200'}`}>
                  {item.observed}
                </td>
                <td className="table-td py-2 font-mono text-zinc-400">{item.normal_mean}</td>
                <td className="table-td py-2 font-mono text-zinc-400">{item.normal_median}</td>
                <td className="table-td py-2 font-mono text-zinc-300">
                  {z > 0 ? `+${z}` : z}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
