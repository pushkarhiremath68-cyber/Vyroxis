import React from 'react';

export default function FeatureContributions({ items = [] }) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-slate-400">No feature comparison available for this alert.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-md border border-slate-800">
      <table className="w-full text-left">
        <thead className="border-b border-slate-800 bg-canvas">
          <tr>
            <th className="table-th py-2">Feature</th>
            <th className="table-th py-2">Observed</th>
            <th className="table-th py-2">Normal Avg</th>
            <th className="table-th py-2">Normal Median</th>
            <th className="table-th py-2">Deviation (z)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {items.map((item) => {
            const z = Number(item.z_score || 0);
            const unusual = Math.abs(z) >= 1.5;
            return (
              <tr key={item.feature} className={unusual ? 'bg-sky-500/5' : ''}>
                <td className="table-td py-2 font-medium text-slate-100">{item.label}</td>
                <td className={`table-td py-2 font-mono ${unusual ? 'text-sky-300 font-semibold' : 'text-slate-200'}`}>
                  {item.observed}
                </td>
                <td className="table-td py-2 font-mono text-slate-400">{item.normal_mean}</td>
                <td className="table-td py-2 font-mono text-slate-400">{item.normal_median}</td>
                <td className="table-td py-2 font-mono text-slate-300">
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
