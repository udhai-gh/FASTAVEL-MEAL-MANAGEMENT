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
    gradient: 'from-[#E6AD62] to-[#C88D42]',
    softBg: 'bg-[#E6AD62]/15',
    iconColor: 'text-[#E6AD62]',
    border: 'border-[#2B3B32]',
    accentRing: 'ring-[#75E0B0]/15',
  },
  LUNCH: {
    gradient: 'from-[#173D30] to-[#75E0B0]',
    softBg: 'bg-[#173D30]',
    iconColor: 'text-[#75E0B0]',
    border: 'border-[#2B3B32]',
    accentRing: 'ring-[#75E0B0]/15',
  },
  SNACKS: {
    gradient: 'from-[#2B3B32] to-[#A9C7B8]',
    softBg: 'bg-[#1D2D25]',
    iconColor: 'text-[#A9C7B8]',
    border: 'border-[#2B3B32]',
    accentRing: 'ring-[#75E0B0]/15',
  },
  DINNER: {
    gradient: 'from-[#173D30] to-[#A9C7B8]',
    softBg: 'bg-[#173D30]',
    iconColor: 'text-[#75E0B0]',
    border: 'border-[#2B3B32]',
    accentRing: 'ring-[#75E0B0]/15',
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
