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
    gradient: 'from-[#D97706] to-[#F59E0B]',
    softBg: 'bg-[#FEF3C7]',
    iconColor: 'text-[#B45309]',
    border: 'border-[#FDE68A]',
    accentRing: 'ring-[#1F6E50]/15',
  },
  LUNCH: {
    gradient: 'from-[#173D30] to-[#1F6E50]',
    softBg: 'bg-[#E8F3EE]',
    iconColor: 'text-[#173D30]',
    border: 'border-[#C5DFD3]',
    accentRing: 'ring-[#1F6E50]/15',
  },
  SNACKS: {
    gradient: 'from-[#7C3AED] to-[#A78BFA]',
    softBg: 'bg-[#F3E8FF]',
    iconColor: 'text-[#6B21A8]',
    border: 'border-[#E9D5FF]',
    accentRing: 'ring-[#1F6E50]/15',
  },
  DINNER: {
    gradient: 'from-[#0369A1] to-[#38BDF8]',
    softBg: 'bg-[#E0F2FE]',
    iconColor: 'text-[#0369A1]',
    border: 'border-[#BAE6FD]',
    accentRing: 'ring-[#1F6E50]/15',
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
