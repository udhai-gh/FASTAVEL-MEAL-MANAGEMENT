import React from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  tone?: 'forest' | 'terracotta' | 'neutral';
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtext,
  icon,
  tone = 'forest',
}) => {
  const iconBox =
    tone === 'terracotta'
      ? 'bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A]'
      : tone === 'neutral'
        ? 'bg-[#FAF9F5] text-[#5F6E68] border border-[#E5E7E4]'
        : 'bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3]';

  return (
    <div className="fv-card p-5 flex items-start justify-between gap-3 hover:border-[#C5DFD3] hover:shadow-[0_6px_20px_rgba(23,43,37,0.06)]">
      <div className="min-w-0">
        <p className="text-xs font-medium text-[#5F6E68] truncate">{label}</p>
        <p className="text-2xl font-bold text-[#172B25] mt-1.5 tabular-nums tracking-tight font-display">
          {value}
        </p>
        {subtext && <p className="text-xs text-[#64746E] mt-1 truncate">{subtext}</p>}
      </div>
      {icon && (
        <div className={`w-10 h-10 rounded-[10px] flex items-center justify-center shrink-0 ${iconBox}`}>
          {icon}
        </div>
      )}
    </div>
  );
};
