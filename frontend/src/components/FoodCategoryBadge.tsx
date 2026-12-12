import React from 'react';
import type { FoodCategory } from '../types';

export const FoodCategoryBadge: React.FC<{
  category: FoodCategory | string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ category, size = 'md' }) => {
  const isVeg = category === 'VEG';
  const sizeClasses = {
    sm: 'text-[11px] px-2 py-0.5 gap-1.5',
    md: 'text-xs px-2.5 py-0.5 gap-1.5',
    lg: 'text-xs px-3 py-1 gap-2 font-semibold',
  }[size];

  return (
    <span
      className={`inline-flex items-center rounded-md font-medium border ${sizeClasses} ${
        isVeg
          ? 'bg-[#DCE8DF] text-[#172B25] border-[#C1D5C6]'
          : 'bg-[#F7EAE3] text-[#9A5533] border-[#E7C8B7]'
      }`}
    >
      <span
        className={`w-3 h-3 rounded-[2px] border flex items-center justify-center ${
          isVeg ? 'border-[#172B25]' : 'border-[#9A5533]'
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${isVeg ? 'bg-[#172B25]' : 'bg-[#9A5533]'}`}
        />
      </span>
      {isVeg ? 'Veg' : 'Non-Veg'}
    </span>
  );
};
