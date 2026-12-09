import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { CalendarDays, CheckCircle2, Clock, Sparkles, UtensilsCrossed } from 'lucide-react';
import type { MealType, StudentWeeklyMenuData } from '../../types';

const MEAL_COLUMNS: Array<{ key: MealType; label: string }> = [
  { key: 'BREAKFAST', label: 'Breakfast' },
  { key: 'LUNCH', label: 'Lunch' },
  { key: 'SNACKS', label: 'Snacks' },
  { key: 'DINNER', label: 'Dinner' },
];

function splitDishes(raw: string): string[] {
  return raw
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const StudentWeeklyMenuPage: React.FC = () => {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['student-weekly-menu', user?.user_id],
    queryFn: () => studentService.getWeeklyMenu().then((r) => r.data.data as StudentWeeklyMenuData),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const activeCategory = data?.food_category ?? user?.food_category ?? 'VEG';
  const isNonVeg = activeCategory === 'NON_VEG';

  return (
    <div className="space-y-6 animate-fade-slide-up">
      {/* Header */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center flex-shrink-0">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#F9FAFB]">Weekly Mess Menu</h1>
              <FoodCategoryBadge category={activeCategory} size="md" />
            </div>
            <p className="text-xs text-[#9CA3AF] mt-1">
              Read-only weekly timetable (Monday – Sunday) • Regular dishes for all students &amp; {isNonVeg ? 'Non-Veg' : 'Veg'} Special Dishes
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {data?.is_published ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/35 text-[#22C55E] font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Published Timetable
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[#F59E0B] font-bold">
              <Clock className="w-3.5 h-3.5" />
              Awaiting Publication
            </span>
          )}
        </div>
      </div>

      {/* Timetable Table */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        {isLoading || !data ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">Loading your weekly meal timetable...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-[#111820] border-b border-[#263442]">
                  <th className="text-left px-5 py-4 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-40">
                    Days
                  </th>
                  {MEAL_COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      className="text-left px-5 py-4 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider min-w-[200px]"
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263442]">
                {data.days.map((day) => (
                  <tr
                    key={day.day_of_week}
                    className={`transition-colors ${
                      day.is_today ? 'bg-emerald-500/10' : 'hover:bg-[#1B2633]/50'
                    }`}
                  >
                    <td className="px-5 py-4 align-top">
                      <div className="flex items-center gap-2">
                        <span className={`font-bold ${day.is_today ? 'text-[#34D399]' : 'text-[#F9FAFB]'}`}>
                          {day.day_name}
                        </span>
                        {day.is_today && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[#34D399] text-[10px] font-extrabold uppercase">
                            Today
                          </span>
                        )}
                      </div>
                    </td>
                    {MEAL_COLUMNS.map((col) => {
                      const cell = day.meals[col.key];
                      const scheduled = cell?.is_scheduled;
                      const dishes = scheduled ? splitDishes(cell.dish) : [];
                      const specialDish = cell?.special_dish?.trim() || '';
                      const specialAvail = Boolean(cell?.special_dish_available && specialDish);
                      return (
                        <td key={col.key} className="px-5 py-4 align-top">
                          {scheduled && dishes.length > 0 ? (
                            <ul className="space-y-1">
                              {dishes.map((d, dIdx) => (
                                <li
                                  key={dIdx}
                                  className="flex items-start gap-2 text-xs sm:text-sm font-medium text-[#F9FAFB] leading-relaxed"
                                >
                                  <UtensilsCrossed className="w-3.5 h-3.5 text-[#10B981] flex-shrink-0 mt-0.5" />
                                  <span>{d}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-xs italic text-[#9CA3AF]/60">Not scheduled</span>
                          )}

                          {col.key !== 'SNACKS' && specialDish && (
                            <div className="mt-2.5 pt-2 border-t border-[#263442]/70">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold uppercase text-amber-400 flex items-center gap-1">
                                  <Sparkles className="w-3 h-3" />
                                  Special Dish
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    specialAvail
                                      ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/35'
                                      : 'bg-[#1B2633] text-[#9CA3AF] border-[#263442]'
                                  }`}
                                >
                                  {specialAvail ? 'Available' : 'Not Available'}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-[#F9FAFB] mt-1">{specialDish}</p>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default StudentWeeklyMenuPage;
