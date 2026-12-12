import React from 'react';
import { Coffee, Cookie, MoonStar, Sun } from 'lucide-react';
import type { MealType } from '../types';

export const mealThemes: Record<
  MealType,
  {
    gradient: string;
    softBg: string;
    iconColor: string;
    border: string;
    accentRing: string;
  }
> = {
  BREAKFAST: {
    gradient: 'from-[#172B25] to-[#26463C]',
    softBg: 'bg-[#F7EAE3]',
    iconColor: 'text-[#9A5533]',
    border: 'border-[#D2CFC7]',
    accentRing: 'ring-[#172B25]/10',
  },
  LUNCH: {
    gradient: 'from-[#172B25] to-[#26463C]',
    softBg: 'bg-[#DCE8DF]',
    iconColor: 'text-[#172B25]',
    border: 'border-[#C1D5C6]',
    accentRing: 'ring-[#172B25]/10',
  },
  SNACKS: {
    gradient: 'from-[#172B25] to-[#26463C]',
    softBg: 'bg-[#F3EFE6]',
    iconColor: 'text-[#5A625D]',
    border: 'border-[#D2CFC7]',
    accentRing: 'ring-[#172B25]/10',
  },
  DINNER: {
    gradient: 'from-[#172B25] to-[#26463C]',
    softBg: 'bg-[#E6ECE8]',
    iconColor: 'text-[#172B25]',
    border: 'border-[#C1D5C6]',
    accentRing: 'ring-[#172B25]/10',
  },
};

export const MealIcon: React.FC<{ mealType: MealType; className?: string }> = ({
  mealType,
  className = 'w-5 h-5',
}) => {
  switch (mealType) {
    case 'BREAKFAST':
      return <Coffee className={className} />;
    case 'LUNCH':
      return <Sun className={className} />;
    case 'SNACKS':
      return <Cookie className={className} />;
    case 'DINNER':
      return <MoonStar className={className} />;
  }
};
