import React from 'react';
import type { FoodCategory } from '../types';

export const FoodCategoryBadge: React.FC<{
  category: FoodCategory | string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ category, size = 'md' }) => {
  const isVeg = category === 'VEG';
  const sizeClasses = {
    sm: 'text-[11px] px-2.5 py-0.5 gap-1.5',
    md: 'text-xs px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3.5 py-1.5 gap-2 font-bold',
  }[size];

  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold border ${sizeClasses} ${
        isVeg
          ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/35'
          : 'bg-rose-500/15 text-rose-400 border-rose-500/35'
      }`}
    >
      {/* Standard Veg/Non-Veg indicator symbol */}
      <span
        className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center ${
          isVeg ? 'border-[#34D399]' : 'border-rose-400'
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${isVeg ? 'bg-[#34D399]' : 'bg-rose-400'}`}
        />
      </span>
      {isVeg ? 'VEG' : 'NON-VEG'}
    </span>
  );
};
