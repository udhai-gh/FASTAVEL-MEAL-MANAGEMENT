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
    gradient: 'from-amber-500 to-orange-500',
    softBg: 'bg-amber-500/15',
    iconColor: 'text-amber-400',
    border: 'border-emerald-500/50',
    accentRing: 'ring-emerald-500/15',
  },
  LUNCH: {
    gradient: 'from-[#10B981] to-teal-500',
    softBg: 'bg-emerald-500/15',
    iconColor: 'text-[#34D399]',
    border: 'border-emerald-500/50',
    accentRing: 'ring-emerald-500/15',
  },
  SNACKS: {
    gradient: 'from-violet-500 to-purple-500',
    softBg: 'bg-violet-500/15',
    iconColor: 'text-violet-400',
    border: 'border-emerald-500/50',
    accentRing: 'ring-emerald-500/15',
  },
  DINNER: {
    gradient: 'from-indigo-500 to-cyan-500',
    softBg: 'bg-indigo-500/15',
    iconColor: 'text-indigo-400',
    border: 'border-emerald-500/50',
    accentRing: 'ring-emerald-500/15',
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
