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
          ? 'bg-[#A9BDAA]/25 text-[#142D25] border-[#A9BDAA]'
          : 'bg-[#D18B58]/15 text-[#9B5929] border-[#D18B58]/45'
      }`}
    >
      <span
        className={`w-3 h-3 rounded-[2px] border flex items-center justify-center ${
          isVeg ? 'border-[#142D25]' : 'border-[#9B5929]'
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${isVeg ? 'bg-[#142D25]' : 'bg-[#9B5929]'}`}
        />
      </span>
      {isVeg ? 'Veg' : 'Non-Veg'}
    </span>
  );
};
