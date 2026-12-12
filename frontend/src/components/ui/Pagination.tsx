import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  pageSize,
  total,
  onPageChange,
}) => {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, total);

  if (total === 0) return null;

  return (
    <div className="px-5 py-3 border-t border-[#2B3B32] bg-[#1D2D25]/45 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#A1B0A7]">
      <span className="tabular-nums">
        Showing <strong className="font-semibold text-[#F2F6F3]">{start}</strong>–
        <strong className="font-semibold text-[#F2F6F3]">{end}</strong> of{' '}
        <strong className="font-semibold text-[#F2F6F3]">{total}</strong>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2B3B32] bg-[#17231E] text-[#F2F6F3] hover:bg-[#1D2D25] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </button>
        <span className="px-2.5 py-1 text-xs font-medium text-[#F2F6F3] tabular-nums">
          Page {safePage} of {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2B3B32] bg-[#17231E] text-[#F2F6F3] hover:bg-[#1D2D25] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
