import React, { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon } from '../../components/MealIcon';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import type { MealType, StudentWeeklyMenuData, StudentWeeklyMenuDay } from '../../types';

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

function getIstTodayParts(): { year: number; month: number; day: number } {
  const istStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [y, m, d] = istStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

function formatOffsetDate(
  base: { year: number; month: number; day: number },
  offsetDays: number
): { shortDate: string; dayNum: string; monthShort: string } {
  const dt = new Date(Date.UTC(base.year, base.month - 1, base.day + offsetDays));
  const dayNum = String(dt.getUTCDate()).padStart(2, '0');
  const monthShort = dt.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return { shortDate: `${dayNum} ${monthShort}`, dayNum, monthShort };
}

interface DailyMenuCardProps {
  day: StudentWeeklyMenuDay;
  dateLabel: string;
  isSelected: boolean;
  onSelect: () => void;
  cardRef?: (el: HTMLDivElement | null) => void;
}

const DailyMenuCard: React.FC<DailyMenuCardProps> = ({
  day,
  dateLabel,
  isSelected,
  onSelect,
  cardRef,
}) => {
  return (
    <div
      ref={cardRef}
      onClick={onSelect}
      className={`group rounded-2xl border transition-all duration-200 overflow-hidden flex flex-col cursor-pointer ${
        isSelected
          ? 'bg-[#17231E] border-[#75E0B0]/70 shadow-[0_6px_24px_rgba(117,224,176,0.10)] ring-1 ring-[#75E0B0]/30'
          : day.is_today
          ? 'bg-[#17231E] border-[#75E0B0]/35 shadow-sm hover:border-[#75E0B0]/60'
          : 'bg-[#17231E] border-[#2B3B32] shadow-sm hover:border-[#75E0B0]/35'
      }`}
    >
      {/* Card Header */}
      <div
        className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 ${
          isSelected
            ? 'bg-[#173D30]/85 border-[#75E0B0]/30'
            : day.is_today
            ? 'bg-[#173D30]/45 border-[#2B3B32]'
            : 'bg-[#1D2D25]/60 border-[#2B3B32]'
        }`}
      >
        <div>
          <h3
            className={`text-sm font-bold tracking-tight ${
              isSelected || day.is_today ? 'text-[#75E0B0]' : 'text-[#F2F6F3]'
            }`}
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {day.day_name}
          </h3>
          <p className="text-[11px] font-medium text-[#A1B0A7] mt-0.5">{dateLabel}</p>
        </div>

        <div className="flex items-center gap-1.5">
          {day.is_today && (
            <span className="px-2 py-0.5 rounded-full bg-[#173D30] border border-[#75E0B0]/40 text-[#75E0B0] text-[10px] font-bold uppercase tracking-wide">
              Today
            </span>
          )}
        </div>
      </div>

      {/* Meals List */}
      <div className="p-4 space-y-3.5 flex-1">
        {MEAL_COLUMNS.map((col) => {
          const cell = day.meals[col.key];
          const scheduled = Boolean(cell?.is_scheduled);
          const dishes = scheduled ? splitDishes(cell.dish) : [];
          const specialDish = cell?.special_dish?.trim() || '';
          const specialAvail = Boolean(cell?.special_dish_available && specialDish);

          return (
            <div
              key={col.key}
              className="rounded-xl bg-[#101916]/65 border border-[#2B3B32]/80 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MealIcon mealType={col.key} className="w-4 h-4" />
                  <span
                    className="text-xs font-semibold text-[#F2F6F3] tracking-tight"
                    style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                  >
                    {col.label}
                  </span>
                </div>
                {!scheduled && (
                  <span className="text-[10px] font-medium italic text-[#A1B0A7]/65">
                    Not scheduled
                  </span>
                )}
              </div>

              {scheduled && dishes.length > 0 ? (
                <ul className="space-y-1 pl-0.5">
                  {dishes.map((d, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs text-[#F2F6F3]/95 leading-snug"
                    >
                      <UtensilsCrossed className="w-3 h-3 text-[#75E0B0] flex-shrink-0 mt-0.5" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              ) : scheduled ? (
                <p className="text-[11px] italic text-[#A1B0A7]/65">Not scheduled</p>
              ) : null}

              {col.key !== 'SNACKS' && specialDish && (
                <div className="pt-2 border-t border-[#2B3B32]/70 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#E6AD62]">
                      <Sparkles className="w-2.5 h-2.5" />
                      Special Dish
                    </span>
                    <p className="text-xs font-semibold text-[#F2F6F3] mt-0.5 break-words">
                      {specialDish}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      specialAvail
                        ? 'bg-[#173D30] text-[#75E0B0] border-[#75E0B0]/35'
                        : 'bg-[#1D2D25] text-[#A1B0A7] border-[#2B3B32]'
                    }`}
                  >
                    {specialAvail ? 'Available' : 'Not Available'}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const StudentWeeklyMenuPage: React.FC = () => {
  const { user } = useAuth();
  const [selectedDayOfWeek, setSelectedDayOfWeek] = useState<number | null>(null);
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const { data, isLoading } = useQuery({
    queryKey: ['student-weekly-menu', user?.user_id],
    queryFn: () => studentService.getWeeklyMenu().then((r) => r.data.data as StudentWeeklyMenuData),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const activeCategory = data?.food_category ?? user?.food_category ?? 'VEG';
  const istToday = useMemo(() => getIstTodayParts(), []);

  const daysWithDates = useMemo(() => {
    if (!data?.days) return [];
    return data.days.map((d) => {
      const offset = d.day_of_week - data.today_day_of_week;
      const dateInfo = formatOffsetDate(istToday, offset);
      return {
        ...d,
        abbr: d.day_name.slice(0, 3).toUpperCase(),
        dateInfo,
      };
    });
  }, [data, istToday]);

  const effectiveSelectedDay =
    selectedDayOfWeek ?? data?.today_day_of_week ?? daysWithDates[0]?.day_of_week ?? null;

  const handleSelectDay = (dayOfWeek: number, scrollToCard = false) => {
    setSelectedDayOfWeek(dayOfWeek);
    if (scrollToCard) {
      cardRefs.current[dayOfWeek]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Food Image Hero Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[#2B3B32] shadow-lg h-44 sm:h-52">
        <img
          src="/images/dining-banner.jpg"
          alt="Fresh Indian hostel meals"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B120F]/95 via-[#101916]/80 to-[#101916]/45" />

        <div className="relative h-full p-5 sm:p-7 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FoodCategoryBadge category={activeCategory} size="md" />
            {data && (
              data.is_published ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#173D30]/90 border border-[#75E0B0]/40 text-[#75E0B0] text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Published Timetable
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#17231E]/90 border border-[#E6AD62]/40 text-[#E6AD62] text-xs font-semibold">
                  <Clock className="w-3.5 h-3.5" />
                  Awaiting Publication
                </span>
              )
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 text-[#75E0B0] text-xs font-semibold uppercase tracking-wider mb-1">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Monday – Sunday Timetable</span>
            </div>
            <h1
              className="text-2xl sm:text-3xl font-bold text-[#F2F6F3] tracking-tight"
              style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
            >
              Weekly Mess Menu
            </h1>
            <p className="text-xs sm:text-sm text-[#A9C7B8] mt-1 font-medium">
              Fresh Meals • Healthy Choices • Better Living
            </p>
          </div>
        </div>
      </div>

      {/* Horizontal Weekday Selector */}
      {daysWithDates.length > 0 && (
        <div className="overflow-x-auto pb-1 -mx-1 px-1">
          <div className="grid grid-cols-7 min-w-[620px] gap-2.5">
            {daysWithDates.map((d) => {
              const selected = d.day_of_week === effectiveSelectedDay;
              return (
                <button
                  key={d.day_of_week}
                  type="button"
                  onClick={() => handleSelectDay(d.day_of_week, true)}
                  className={`rounded-xl px-3 py-2.5 border text-left transition-all duration-150 flex flex-col justify-between ${
                    selected
                      ? 'bg-[#173D30] border-[#75E0B0] text-[#F2F6F3] shadow-sm'
                      : 'bg-[#17231E] border-[#2B3B32] text-[#A1B0A7] hover:border-[#75E0B0]/40 hover:text-[#F2F6F3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        selected ? 'text-[#75E0B0]' : 'text-[#A1B0A7]'
                      }`}
                    >
                      {d.abbr}
                    </span>
                    {d.is_today && (
                      <span
                        className="w-2 h-2 rounded-full bg-[#75E0B0]"
                        title="Today"
                      />
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span
                      className="text-base font-bold text-[#F2F6F3] tabular-nums"
                      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                    >
                      {d.dateInfo.dayNum}
                    </span>
                    <span className="text-[11px] font-medium text-[#A1B0A7]">
                      {d.dateInfo.monthShort}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 7-Day Responsive Meal Cards Grid */}
      {isLoading || !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-72 rounded-2xl bg-[#17231E] border border-[#2B3B32] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {daysWithDates.map((day) => (
            <DailyMenuCard
              key={day.day_of_week}
              day={day}
              dateLabel={day.dateInfo.shortDate}
              isSelected={day.day_of_week === effectiveSelectedDay}
              onSelect={() => handleSelectDay(day.day_of_week, false)}
              cardRef={(el) => {
                cardRefs.current[day.day_of_week] = el;
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default StudentWeeklyMenuPage;
