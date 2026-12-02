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
    softBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    border: 'border-amber-200',
    accentRing: 'ring-amber-500/20',
  },
  LUNCH: {
    gradient: 'from-emerald-500 to-teal-600',
    softBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    border: 'border-emerald-200',
    accentRing: 'ring-emerald-500/20',
  },
  SNACKS: {
    gradient: 'from-violet-500 to-purple-600',
    softBg: 'bg-violet-50',
    iconColor: 'text-violet-600',
    border: 'border-violet-200',
    accentRing: 'ring-violet-500/20',
  },
  DINNER: {
    gradient: 'from-indigo-600 to-slate-800',
    softBg: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
    border: 'border-indigo-200',
    accentRing: 'ring-indigo-500/20',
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
