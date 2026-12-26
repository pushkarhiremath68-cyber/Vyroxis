import React from 'react';
import { formatNumber } from '../utils/format';

function formatValue(feature, value) {
  if (feature === 'is_unusual_port') {
    return Number(value) >= 0.5 ? 'Uncommon' : 'Standard';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (Math.abs(num) >= 100) return formatNumber(Math.round(num));
  if (Number.isInteger(num)) return String(num);
  return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function getImpact(item) {
  if (item.impact) return item.impact;
  const z = item.z_score;
  if (item.feature === 'is_unusual_port') {
    return Number(item.observed) >= 0.5 && Number(item.normal_mean) < 0.5 ? 'Unusual port' : 'Normal';
  }
  if (z == null) return item.is_unusual ? 'Different' : 'Normal';
  if (z >= 3) return 'Much higher';
  if (z >= 1.5) return 'Higher';
  if (z <= -3) return 'Much lower';
  if (z <= -1.5) return 'Lower';
  return 'Normal';
}

export default function FeatureContributions({ items = [] }) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-zinc-400">No comparison details available for this alert.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-white/[0.10]">
      <table className="w-full text-left">
        <thead className="border-b border-white/[0.08] bg-black/50">
          <tr>
            <th className="table-th py-2">What was checked</th>
            <th className="table-th py-2">This Event</th>
            <th className="table-th py-2">Normal Avg</th>
            <th className="table-th py-2">Comparison</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.07]">
          {items.map((item) => {
            const impact = getImpact(item);
            const unusual = Boolean(item.is_unusual) || (item.z_score != null && Math.abs(Number(item.z_score)) >= 1.5);
            const ratioText =
              item.feature !== 'is_unusual_port' && item.ratio != null && item.ratio >= 1.5
                ? ` (${item.ratio}×)`
                : '';
            return (
              <tr key={item.feature} className={unusual ? 'bg-white/[0.05]' : ''}>
                <td className="table-td py-2 font-medium text-white">{item.label}</td>
                <td className={`table-td py-2 font-mono ${unusual ? 'text-white font-semibold' : 'text-zinc-200'}`}>
                  {formatValue(item.feature, item.observed)}
                </td>
                <td className="table-td py-2 font-mono text-zinc-400">
                  {formatValue(item.feature, item.normal_mean)}
                </td>
                <td className="table-td py-2">
                  <span
                    className={`inline-flex items-center rounded border px-2 py-0.5 text-xs ${
                      unusual
                        ? 'border-white/30 bg-white/10 font-medium text-white'
                        : 'border-white/[0.08] bg-transparent text-zinc-400'
                    }`}
                  >
                    {impact}{ratioText}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
