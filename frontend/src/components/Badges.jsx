import React from 'react';
import { severityBadgeClass, statusBadgeClass } from '../utils/format';

export function SeverityBadge({ level }) {
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${severityBadgeClass(level)}`}>
      {level || 'Low'}
    </span>
  );
}

export function StatusBadge({ status }) {
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${statusBadgeClass(status)}`}>
      {status || 'Open'}
    </span>
  );
}
