import React from 'react';

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({ rows = 5, cols = 5 }) => (
  <div className="fv-card overflow-hidden">
    <div className="px-5 py-3.5 border-b border-[#2B3B32] bg-[#1D2D25]/60 flex items-center gap-4">
      {Array.from({ length: cols }).map((_, idx) => (
        <div key={idx} className="fv-skeleton h-3 flex-1" />
      ))}
    </div>
    <div className="divide-y divide-[#2B3B32]">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="px-5 py-4 flex items-center gap-4">
          {Array.from({ length: cols }).map((_, cIdx) => (
            <div key={cIdx} className="fv-skeleton h-3.5 flex-1" />
          ))}
        </div>
      ))}
    </div>
  </div>
);

export const CardGridSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="fv-card p-5 space-y-3">
        <div className="fv-skeleton h-3 w-24" />
        <div className="fv-skeleton h-7 w-16" />
        <div className="fv-skeleton h-3 w-32" />
      </div>
    ))}
  </div>
);
