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
      ? 'bg-[#D18B58]/15 text-[#9B5929]'
      : tone === 'neutral'
        ? 'bg-[#F7F5EF] text-[#5C6461]'
        : 'bg-[#A9BDAA]/30 text-[#142D25]';

  return (
    <div className="fv-card p-5 flex items-start justify-between gap-3 hover:border-[#D4CFC3]">
      <div className="min-w-0">
        <p className="text-xs font-medium text-[#5C6461] truncate">{label}</p>
        <p className="text-2xl font-semibold text-[#252B29] mt-1.5 tabular-nums tracking-tight">
          {value}
        </p>
        {subtext && <p className="text-xs text-[#828A86] mt-1 truncate">{subtext}</p>}
      </div>
      {icon && (
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconBox}`}>
          {icon}
        </div>
      )}
    </div>
  );
};
