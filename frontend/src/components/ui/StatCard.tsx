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
      ? 'bg-[#F7EAE3] text-[#9A5533]'
      : tone === 'neutral'
        ? 'bg-[#F6F5F0] text-[#5A625D]'
        : 'bg-[#DCE8DF] text-[#172B25]';

  return (
    <div className="fv-card p-4 sm:p-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-[#5A625D] truncate">{label}</p>
        <p className="text-2xl font-semibold text-[#1A1D1B] mt-1 tabular-nums tracking-tight">
          {value}
        </p>
        {subtext && <p className="text-xs text-[#7B837E] mt-1 truncate">{subtext}</p>}
      </div>
      {icon && (
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconBox}`}>
          {icon}
        </div>
      )}
    </div>
  );
};
