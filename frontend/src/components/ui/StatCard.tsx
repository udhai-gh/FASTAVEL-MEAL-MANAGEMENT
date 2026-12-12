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
      ? 'bg-[#E6AD62]/15 text-[#E6AD62] border border-[#E6AD62]/30'
      : tone === 'neutral'
        ? 'bg-[#1D2D25] text-[#A9C7B8] border border-[#2B3B32]'
        : 'bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/25';

  return (
    <div className="fv-card p-5 flex items-start justify-between gap-3 hover:border-[#75E0B0]/35">
      <div className="min-w-0">
        <p className="text-xs font-medium text-[#A1B0A7] truncate">{label}</p>
        <p className="text-2xl font-semibold text-[#F2F6F3] mt-1.5 tabular-nums tracking-tight">
          {value}
        </p>
        {subtext && <p className="text-xs text-[#A1B0A7]/80 mt-1 truncate">{subtext}</p>}
      </div>
      {icon && (
        <div className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${iconBox}`}>
          {icon}
        </div>
      )}
    </div>
  );
};
