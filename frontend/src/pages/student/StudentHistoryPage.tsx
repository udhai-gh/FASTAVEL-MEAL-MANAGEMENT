import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { CheckCircle2, History } from 'lucide-react';
import type { StudentMealHistoryItem } from '../../types';

const StudentHistoryPage: React.FC = () => {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['student-meal-history', user?.user_id],
    queryFn: () => studentService.getHistory().then((r) => r.data.data as StudentMealHistoryItem[]),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  return (
    <div className="space-y-6 ">
      <div>
        <h1 className="text-2xl font-extrabold text-[#172B25]">Meal Collection History</h1>
        <p className="text-sm text-[#5F6E68] mt-1">Verified record of every meal collected with Fastavel</p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-lg bg-white border border-[#E5E7E4] animate-pulse" />
          ))}
        </div>
      ) : !data || data.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#E5E7E4] p-12 text-center">
          <History className="w-10 h-10 text-[#5F6E68]/40 mx-auto mb-3" />
          <p className="font-bold text-[#172B25]">No meals collected yet</p>
          <p className="text-sm text-[#5F6E68] mt-1">
            Your Breakfast, Lunch, Snacks, and Dinner history will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.map((item) => {
            const theme = mealThemes[item.meal_type];
            return (
              <div
                key={item.collection_id}
                className="bg-white hover:bg-[#FAF9F5] rounded-lg border border-[#E5E7E4] p-4 sm:p-5 flex items-center justify-between gap-4 shadow-md transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className={`w-11 h-11 rounded-xl ${theme.softBg} ${theme.iconColor} flex items-center justify-center flex-shrink-0`}>
                    <MealIcon mealType={item.meal_type} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-[#172B25] text-sm sm:text-base">{item.meal_label}</p>
                      <FoodCategoryBadge category={item.food_category} size="sm" />
                    </div>
                    <p className="text-xs text-[#5F6E68] mt-0.5">
                      {item.session_date} •{' '}
                      {new Date(item.collected_at).toLocaleTimeString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      • Served by {item.server_name}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E8F3EE]/15 text-[#173D30] border border-[#22C55E]/35 text-xs font-bold flex-shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Received
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentHistoryPage;
