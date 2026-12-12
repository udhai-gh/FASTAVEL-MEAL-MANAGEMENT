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
    gradient: 'from-[#142D25] to-[#234B3E]',
    softBg: 'bg-[#D18B58]/15',
    iconColor: 'text-[#9B5929]',
    border: 'border-[#D4CFC3]',
    accentRing: 'ring-[#142D25]/10',
  },
  LUNCH: {
    gradient: 'from-[#142D25] to-[#234B3E]',
    softBg: 'bg-[#A9BDAA]/30',
    iconColor: 'text-[#142D25]',
    border: 'border-[#A9BDAA]',
    accentRing: 'ring-[#142D25]/10',
  },
  SNACKS: {
    gradient: 'from-[#142D25] to-[#234B3E]',
    softBg: 'bg-[#EFECE4]',
    iconColor: 'text-[#5C6461]',
    border: 'border-[#D4CFC3]',
    accentRing: 'ring-[#142D25]/10',
  },
  DINNER: {
    gradient: 'from-[#142D25] to-[#234B3E]',
    softBg: 'bg-[#142D25]/10',
    iconColor: 'text-[#142D25]',
    border: 'border-[#A9BDAA]',
    accentRing: 'ring-[#142D25]/10',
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
