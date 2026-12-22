import React from 'react';
import type { FoodCategory } from '../types';

export const FoodCategoryBadge: React.FC<{
  category: FoodCategory | string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'dark' | 'light';
}> = ({ category, size = 'md', variant = 'light' }) => {
  const isVeg = category === 'VEG';
  const sizeClasses = {
    sm: 'text-[11px] px-2 py-0.5 gap-1.5',
    md: 'text-xs px-2.5 py-0.5 gap-1.5',
    lg: 'text-xs px-3 py-1 gap-2 font-semibold',
  }[size];

  const colorClasses =
    variant === 'light'
      ? isVeg
        ? 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]'
        : 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
      : isVeg
      ? 'bg-[#173D30] text-[#75E0B0] border-[#75E0B0]/35'
      : 'bg-[#E6AD62]/15 text-[#E6AD62] border-[#E6AD62]/40';

  const boxColor =
    variant === 'light'
      ? isVeg
        ? 'border-[#173D30]'
        : 'border-[#B45309]'
      : isVeg
      ? 'border-[#75E0B0]'
      : 'border-[#E6AD62]';

  const dotColor =
    variant === 'light'
      ? isVeg
        ? 'bg-[#173D30]'
        : 'bg-[#B45309]'
      : isVeg
      ? 'bg-[#75E0B0]'
      : 'bg-[#E6AD62]';

  return (
    <span className={`inline-flex items-center rounded-md font-medium border ${sizeClasses} ${colorClasses}`}>
      <span className={`w-3 h-3 rounded-[2px] border flex items-center justify-center ${boxColor}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
      </span>
      {isVeg ? 'Veg' : 'Non-Veg'}
    </span>
  );
};
