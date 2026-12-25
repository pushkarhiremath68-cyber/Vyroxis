import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ page, pages, total, perPage, onPageChange }) {
  if (!total || total === 0) return null;
  const start = (page - 1) * perPage + 1;
  const end = Math.min(page * perPage, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-3 text-xs text-zinc-400">
      <span>
        Showing <strong className="text-white font-medium">{start}</strong>–
        <strong className="text-white font-medium">{end}</strong> of{' '}
        <strong className="text-white font-medium">{total}</strong> records
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-white/[0.18] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-zinc-200 transition-all duration-150 hover:border-white/45 hover:bg-white/[0.14] hover:text-white active:scale-[0.96] disabled:opacity-35 disabled:pointer-events-none"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        <span className="px-2.5 py-1 font-mono text-xs text-zinc-200">
          {page} / {pages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= pages}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-white/[0.18] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-zinc-200 transition-all duration-150 hover:border-white/45 hover:bg-white/[0.14] hover:text-white active:scale-[0.96] disabled:opacity-35 disabled:pointer-events-none"
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
