import React, { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coffee,
  Cookie,
  Moon,
  Sparkles,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import type { MealType, StudentWeeklyMenuData, StudentWeeklyMenuDay } from '../../types';

const MEAL_COLUMNS: Array<{
  key: MealType;
  label: string;
  icon: React.ReactNode;
  iconWrap: string;
}> = [
  {
    key: 'BREAKFAST',
    label: 'Breakfast',
    icon: <Coffee className="w-4 h-4" />,
    iconWrap: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
  },
  {
    key: 'LUNCH',
    label: 'Lunch',
    icon: <Sun className="w-4 h-4" />,
    iconWrap: 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]',
  },
  {
    key: 'SNACKS',
    label: 'Snacks',
    icon: <Cookie className="w-4 h-4" />,
    iconWrap: 'bg-[#F3E8FF] text-[#6B21A8] border-[#E9D5FF]',
  },
  {
    key: 'DINNER',
    label: 'Dinner',
    icon: <Moon className="w-4 h-4" />,
    iconWrap: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
  },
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
      className={`group rounded-2xl bg-white border transition-all duration-200 overflow-hidden flex flex-col cursor-pointer ${
        isSelected
          ? 'border-[#1F6E50] shadow-[0_10px_28px_rgba(23,43,37,0.10)] ring-2 ring-[#1F6E50]/15'
          : day.is_today
          ? 'border-[#1F6E50]/45 shadow-[0_4px_14px_rgba(23,43,37,0.05)] hover:border-[#1F6E50]/70'
          : 'border-[#E5E7E4] shadow-[0_2px_10px_rgba(23,43,37,0.04)] hover:border-[#C5DFD3] hover:shadow-[0_6px_18px_rgba(23,43,37,0.07)]'
      }`}
    >
      {/* Card Header */}
      <div
        className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 ${
          isSelected
            ? 'bg-[#173D30] border-[#173D30] text-white'
            : day.is_today
            ? 'bg-[#E8F3EE] border-[#D3E6DC] text-[#172B25]'
            : 'bg-[#FAF9F5] border-[#ECEEEB] text-[#172B25]'
        }`}
      >
        <div>
          <h3
            className={`text-sm font-bold tracking-tight ${
              isSelected ? 'text-white' : day.is_today ? 'text-[#173D30]' : 'text-[#172B25]'
            }`}
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {day.day_name}
          </h3>
          <p className={`text-[11px] font-medium mt-0.5 ${isSelected ? 'text-white/80' : 'text-[#64746E]'}`}>
            {dateLabel}
          </p>
        </div>

        {day.is_today && (
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
              isSelected
                ? 'bg-white/20 text-white border border-white/30'
                : 'bg-[#173D30] text-white'
            }`}
          >
            Today
          </span>
        )}
      </div>

      {/* Meals List */}
      <div className="p-4 space-y-3 flex-1 bg-white">
        {MEAL_COLUMNS.map((col) => {
          const cell = day.meals[col.key];
          const scheduled = Boolean(cell?.is_scheduled);
          const dishes = scheduled ? splitDishes(cell.dish) : [];
          const specialDish = cell?.special_dish?.trim() || '';
          const specialAvail = Boolean(cell?.special_dish_available && specialDish);

          return (
            <div
              key={col.key}
              className="rounded-xl bg-[#F9F9F6] border border-[#ECEEEB] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${col.iconWrap}`}
                  >
                    {col.icon}
                  </span>
                  <span
                    className="text-xs font-bold text-[#172B25] tracking-tight"
                    style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                  >
                    {col.label}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    scheduled && dishes.length > 0
                      ? 'bg-[#E8F3EE] text-[#173D30]'
                      : 'bg-[#EFEFEA] text-[#64746E] italic'
                  }`}
                >
                  {scheduled && dishes.length > 0 ? 'Scheduled' : 'Not scheduled'}
                </span>
              </div>

              {scheduled && dishes.length > 0 ? (
                <ul className="space-y-1 pl-0.5">
                  {dishes.map((d, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-xs text-[#252B29] leading-snug"
                    >
                      <UtensilsCrossed className="w-3 h-3 text-[#1F6E50] flex-shrink-0 mt-0.5" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] italic text-[#8A948E]">Not scheduled</p>
              )}

              {col.key !== 'SNACKS' && specialDish && (
                <div className="pt-2 border-t border-[#E5E7E4] flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                      <Sparkles className="w-2.5 h-2.5" />
                      Special Dish
                    </span>
                    <p className="text-xs font-semibold text-[#172B25] mt-0.5 break-words">
                      {specialDish}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      specialAvail
                        ? 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]'
                        : 'bg-[#F3F4F6] text-[#64746E] border-[#E5E7E4]'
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

  const { data, isLoading, isError, refetch } = useQuery({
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
      <div className="relative rounded-2xl overflow-hidden border border-[#E5E7E4] shadow-[0_6px_24px_rgba(23,43,37,0.08)] h-44 sm:h-52">
        <img
          src="/images/dining-banner.jpg"
          alt="Fresh Indian hostel meals"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#172B25]/92 via-[#172B25]/72 to-[#172B25]/30" />

        <div className="relative h-full p-5 sm:p-7 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="bg-white/95 backdrop-blur-sm px-1.5 py-1 rounded-lg shadow-sm">
              <FoodCategoryBadge category={activeCategory} size="sm" variant="light" />
            </div>
            {data && (
              data.is_published ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 text-[#173D30] text-xs font-semibold shadow-sm">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1F6E50]" />
                  Published Timetable
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-semibold shadow-sm">
                  <Clock className="w-3.5 h-3.5" />
                  Awaiting Publication
                </span>
              )
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 text-[#A9DFC7] text-xs font-semibold uppercase tracking-wider mb-1">
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Monday – Sunday Timetable</span>
            </div>
            <h1
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
              style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
            >
              Weekly Mess Menu
            </h1>
            <p className="text-xs sm:text-sm text-white/85 mt-1 font-medium">
              Fresh Meals • Healthy Choices • Better Living
            </p>
          </div>
        </div>
      </div>

      {/* Horizontal Weekday Selector */}
      {daysWithDates.length > 0 && (
        <div className="overflow-x-auto pb-1 -mx-1 px-1">
          <div className="grid grid-cols-7 min-w-[640px] gap-2.5">
            {daysWithDates.map((d) => {
              const selected = d.day_of_week === effectiveSelectedDay;
              return (
                <button
                  key={d.day_of_week}
                  type="button"
                  onClick={() => handleSelectDay(d.day_of_week, true)}
                  className={`rounded-xl px-3.5 py-2.5 border text-left transition-all duration-150 flex flex-col justify-between ${
                    selected
                      ? 'bg-[#173D30] border-[#173D30] text-white shadow-[0_4px_12px_rgba(23,61,48,0.22)]'
                      : 'bg-white border-[#E5E7E4] text-[#172B25] hover:border-[#1F6E50]/45 shadow-[0_1px_4px_rgba(23,43,37,0.03)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        selected ? 'text-[#A9DFC7]' : 'text-[#64746E]'
                      }`}
                    >
                      {d.abbr}
                    </span>
                    {d.is_today && (
                      <span
                        className={`w-2 h-2 rounded-full ${selected ? 'bg-[#75E0B0]' : 'bg-[#1F6E50]'}`}
                        title="Today"
                      />
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span
                      className={`text-base font-bold tabular-nums ${
                        selected ? 'text-white' : 'text-[#172B25]'
                      }`}
                      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                    >
                      {d.dateInfo.dayNum}
                    </span>
                    <span className={`text-[11px] font-medium ${selected ? 'text-white/80' : 'text-[#64746E]'}`}>
                      {d.dateInfo.monthShort}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Error State */}
      {isError ? (
        <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <p className="text-sm font-semibold text-[#172B25]">Unable to load weekly mess menu</p>
          <p className="text-xs text-[#64746E]">Please check your connection and try again.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#173D30] text-white text-xs font-semibold hover:bg-[#1F4F3F] transition-colors"
          >
            Retry
          </button>
        </div>
      ) : isLoading || !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-80 rounded-2xl bg-white border border-[#E5E7E4] animate-pulse"
            />
          ))}
        </div>
      ) : daysWithDates.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E7E4] p-10 text-center space-y-2 shadow-sm">
          <CalendarDays className="w-8 h-8 text-[#64746E] mx-auto" />
          <p className="text-sm font-semibold text-[#172B25]">No weekly menu scheduled yet</p>
          <p className="text-xs text-[#64746E]">Your catering admin will publish the timetable soon.</p>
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
