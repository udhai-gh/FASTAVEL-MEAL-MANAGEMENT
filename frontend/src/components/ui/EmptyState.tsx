import React from 'react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <div className="py-12 px-6 text-center flex flex-col items-center justify-center">
    {icon && (
      <div className="w-11 h-11 rounded-xl bg-[#E8F3EE] border border-[#C5DFD3] text-[#173D30] flex items-center justify-center mb-3">
        {icon}
      </div>
    )}
    <p className="text-sm font-semibold text-[#172B25]">{title}</p>
    {description && <p className="text-xs text-[#5F6E68] mt-1 max-w-sm">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
