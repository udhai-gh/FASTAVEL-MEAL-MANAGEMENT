import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { CalendarDays, CheckCircle2, Clock, Plus, Save, Send, X } from 'lucide-react';
import type { MealConfigItem, MealType, WeeklyTimetableAdminData } from '../../types';

const MEAL_COLS: Array<{ key: MealType; label: string }> = [
  { key: 'BREAKFAST', label: 'Breakfast' },
  { key: 'LUNCH', label: 'Lunch' },
  { key: 'SNACKS', label: 'Snacks' },
  { key: 'DINNER', label: 'Dinner' },
];

const MealTimingRow: React.FC<{ item: MealConfigItem }> = ({ item }) => {
  const queryClient = useQueryClient();
  const [startTime, setStartTime] = useState(item.start_time);
  const [endTime, setEndTime] = useState(item.end_time);
  const [isEnabled, setIsEnabled] = useState(item.is_enabled);
  const [savedToast, setSavedToast] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    setStartTime(item.start_time);
    setEndTime(item.end_time);
    setIsEnabled(item.is_enabled);
  }, [item]);

  const mutation = useMutation({
    mutationFn: () =>
      adminService.updateMealConfig(item.meal_type as MealType, {
        start_time: startTime,
        end_time: endTime,
        is_enabled: isEnabled,
        veg_menu: item.veg_menu,
        non_veg_menu: item.non_veg_menu,
      }),
    onSuccess: () => {
      setErrMsg('');
      setSavedToast(true);
      queryClient.invalidateQueries({ queryKey: ['admin-meal-configs'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      setTimeout(() => setSavedToast(false), 2500);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrMsg(e?.response?.data?.error?.message || 'Failed to save timing.');
    },
  });

  const theme = mealThemes[item.meal_type];

  return (
    <tr className="hover:bg-[#1B2633]/40 transition-colors">
      <td className="px-4 py-3.5 whitespace-nowrap">
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-xl ${theme.softBg} ${theme.iconColor} flex items-center justify-center`}>
            <MealIcon mealType={item.meal_type} className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-[#F9FAFB]">{item.display_name}</span>
              {item.is_live_now && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] text-[10px] font-bold">
                  ACTIVE
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#9CA3AF]">{item.timing_display} (IST)</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3.5">
        <input
          type="time"
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] text-xs font-mono font-semibold focus:outline-none focus:border-[#10B981]"
        />
      </td>
      <td className="px-4 py-3.5">
        <input
          type="time"
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          className="px-3 py-2 rounded-xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] text-xs font-mono font-semibold focus:outline-none focus:border-[#10B981]"
        />
      </td>
      <td className="px-4 py-3.5">
        <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-xl bg-[#1B2633] border border-[#263442]">
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(e) => setIsEnabled(e.target.checked)}
            className="w-4 h-4 accent-[#10B981] rounded"
          />
          <span className="text-xs font-bold text-[#F9FAFB]">{isEnabled ? 'Enabled' : 'Disabled'}</span>
        </label>
      </td>
      <td className="px-4 py-3.5 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-2.5">
          {savedToast && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#22C55E]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
          {errMsg && <span className="text-xs font-semibold text-red-400">{errMsg}</span>}
          <button
            type="button"
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold transition-all disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {mutation.isPending ? 'Saving...' : 'Save'}
          </button>
        </div>
      </td>
    </tr>
  );
};

type GridState = Record<string, { veg_dish: string; non_veg_dish: string }>;

function cellKey(dayOfWeek: number, mealType: MealType) {
  return `${dayOfWeek}_${mealType}`;
}

const WeeklyMealTimetableSection: React.FC = () => {
  const queryClient = useQueryClient();
  const [grid, setGrid] = useState<GridState>({});
  const [activeCells, setActiveCells] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-weekly-timetable'],
    queryFn: () => adminService.getWeeklyTimetable().then((r) => r.data.data as WeeklyTimetableAdminData),
  });

  useEffect(() => {
    if (!data) return;
    const next: GridState = {};
    const nextActive: Record<string, boolean> = {};
    for (const day of data.days) {
      for (const col of MEAL_COLS) {
        const cell = day.meals[col.key];
        const veg = cell?.veg_dish ?? '';
        const nonVeg = cell?.non_veg_dish ?? '';
        const key = cellKey(day.day_of_week, col.key);
        next[key] = { veg_dish: veg, non_veg_dish: nonVeg };
        if (veg.trim() || nonVeg.trim()) {
          nextActive[key] = true;
        }
      }
    }
    setGrid(next);
    setActiveCells(nextActive);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: (publish: boolean) => {
      const entries = (data?.days ?? []).flatMap((day) =>
        MEAL_COLS.map((col) => {
          const key = cellKey(day.day_of_week, col.key);
          const isMarked = activeCells[key];
          const val = isMarked ? grid[key] || { veg_dish: '', non_veg_dish: '' } : { veg_dish: '', non_veg_dish: '' };
          return {
            day_of_week: day.day_of_week,
            meal_type: col.key,
            veg_dish: val.veg_dish,
            non_veg_dish: val.non_veg_dish,
          };
        })
      );
      return adminService.saveWeeklyTimetable({ entries, publish });
    },
    onSuccess: (res) => {
      setErrorMsg('');
      setStatusMsg(res.data?.message || 'Weekly timetable updated.');
      queryClient.invalidateQueries({ queryKey: ['admin-weekly-timetable'] });
      queryClient.invalidateQueries({ queryKey: ['admin-meal-configs'] });
      queryClient.invalidateQueries({ queryKey: ['student-weekly-menu'] });
      queryClient.invalidateQueries({ queryKey: ['student-meals-today'] });
      setTimeout(() => setStatusMsg(''), 3500);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Failed to save weekly timetable.');
    },
  });

  const updateCell = (dayOfWeek: number, mealType: MealType, field: 'veg_dish' | 'non_veg_dish', value: string) => {
    const key = cellKey(dayOfWeek, mealType);
    setGrid((prev) => ({
      ...prev,
      [key]: {
        veg_dish: prev[key]?.veg_dish ?? '',
        non_veg_dish: prev[key]?.non_veg_dish ?? '',
        [field]: value,
      },
    }));
  };

  const activateCell = (dayOfWeek: number, mealType: MealType) => {
    const key = cellKey(dayOfWeek, mealType);
    setActiveCells((prev) => ({ ...prev, [key]: true }));
  };

  const clearCell = (dayOfWeek: number, mealType: MealType) => {
    const key = cellKey(dayOfWeek, mealType);
    setActiveCells((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    setGrid((prev) => ({
      ...prev,
      [key]: { veg_dish: '', non_veg_dish: '' },
    }));
  };

  return (
    <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-[#263442] bg-[#111820] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center flex-shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">Weekly Meal Timetable (Monday – Sunday)</h2>
              {data?.is_published ? (
                <span className="px-2.5 py-0.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/35 text-[#22C55E] text-[10px] font-bold uppercase">
                  Published
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[#F59E0B] text-[10px] font-bold uppercase">
                  Draft
                </span>
              )}
            </div>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Click Add Dish in any cell (or use the selector below) to add dishes for Breakfast, Lunch, Snacks, or
              Dinner.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => saveMutation.mutate(false)}
            disabled={saveMutation.isPending || isLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate(true)}
            disabled={saveMutation.isPending || isLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold shadow-lg shadow-emerald-950/40 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {saveMutation.isPending ? 'Publishing...' : 'Save & Publish Timetable'}
          </button>
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div
          className={`mx-5 mt-4 p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            errorMsg
              ? 'bg-red-500/10 border-red-500/35 text-red-400'
              : 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#34D399]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg || statusMsg}</span>
        </div>
      )}

      {isLoading || !data ? (
        <div className="p-8 text-center text-sm text-[#9CA3AF]">Loading weekly timetable...</div>
      ) : (
        <div className="overflow-x-auto p-4 sm:p-5">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#111820] border-b border-[#263442]">
                <th className="text-left px-3.5 py-3 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-32">
                  Day
                </th>
                {MEAL_COLS.map((col) => (
                  <th
                    key={col.key}
                    className="text-left px-3 py-3 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider min-w-[190px]"
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263442]">
              {data.days.map((day) => (
                <tr key={day.day_of_week} className="hover:bg-[#1B2633]/35">
                  <td className="px-3.5 py-3.5 align-top font-bold text-sm text-[#F9FAFB] whitespace-nowrap">
                    {day.day_name}
                  </td>
                  {MEAL_COLS.map((col) => {
                    const key = cellKey(day.day_of_week, col.key);
                    const val = grid[key] || { veg_dish: '', non_veg_dish: '' };
                    const isMarked = Boolean(activeCells[key] || val.veg_dish.trim() || val.non_veg_dish.trim());

                    if (!isMarked) {
                      return (
                        <td key={col.key} className="px-3 py-3 align-middle">
                          <button
                            type="button"
                            onClick={() => activateCell(day.day_of_week, col.key)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-dashed border-[#263442] hover:border-[#10B981]/50 text-[#9CA3AF] hover:text-[#34D399] text-xs font-semibold transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Dish
                          </button>
                        </td>
                      );
                    }

                    if (col.key === 'SNACKS') {
                      const snackVal = val.veg_dish || val.non_veg_dish;
                      return (
                        <td key={col.key} className="px-3 py-3 align-top">
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-bold text-amber-400 uppercase">Snacks</label>
                            <button
                              type="button"
                              onClick={() => clearCell(day.day_of_week, col.key)}
                              title="Remove dish"
                              className="p-0.5 rounded text-[#9CA3AF] hover:text-red-400"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={snackVal}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setGrid((prev) => ({
                                ...prev,
                                [key]: { veg_dish: nextVal, non_veg_dish: nextVal },
                              }));
                            }}
                            placeholder="e.g. Samosa & Tea"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-[#1B2633] text-[#F9FAFB] placeholder-[#9CA3AF]/45 text-xs focus:outline-none focus:border-amber-400"
                          />
                        </td>
                      );
                    }

                    return (
                      <td key={col.key} className="px-3 py-3 align-top space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] font-bold text-[#34D399] uppercase">Veg Dish</label>
                          <button
                            type="button"
                            onClick={() => clearCell(day.day_of_week, col.key)}
                            title="Remove dish"
                            className="p-0.5 rounded text-[#9CA3AF] hover:text-red-400"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={val.veg_dish}
                          onChange={(e) => updateCell(day.day_of_week, col.key, 'veg_dish', e.target.value)}
                          placeholder="e.g. Paneer"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-[#1B2633] text-[#F9FAFB] placeholder-[#9CA3AF]/45 text-xs focus:outline-none focus:border-[#10B981]"
                        />
                        <div>
                          <label className="block text-[10px] font-bold text-rose-400 uppercase mb-1">
                            Non-Veg Dish
                          </label>
                          <input
                            type="text"
                            value={val.non_veg_dish}
                            onChange={(e) => updateCell(day.day_of_week, col.key, 'non_veg_dish', e.target.value)}
                            placeholder="e.g. Chicken Gravy"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-[#1B2633] text-[#F9FAFB] placeholder-[#9CA3AF]/45 text-xs focus:outline-none focus:border-rose-400"
                          />
                        </div>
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
  );
};

const AdminMealsPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-meal-configs'],
    queryFn: () => adminService.listMealConfigs().then((r) => r.data.data as MealConfigItem[]),
  });

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Meal Sessions & Weekly Timetable</h1>
        <p className="text-xs text-[#9CA3AF] mt-1">
          Configure Breakfast, Lunch, Snacks, and Dinner timings (Asia/Kolkata) and publish the 7-day Veg / Non-Veg
          meal timetable
        </p>
      </div>

      <WeeklyMealTimetableSection />

      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-[#263442] bg-[#111820] flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center flex-shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#F9FAFB]">Meal Timings (IST)</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Set Breakfast, Lunch, Snacks, and Dinner start/end times and availability
            </p>
          </div>
        </div>

        {isLoading || !data ? (
          <div className="p-8 text-center text-sm text-[#9CA3AF]">Loading meal timings...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#111820] border-b border-[#263442]">
                  {['Meal', 'Start Time (IST)', 'End Time (IST)', 'Status', 'Action'].map((h, idx) => (
                    <th
                      key={h}
                      className={`px-4 py-3 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider ${
                        idx === 4 ? 'text-right' : 'text-left'
                      }`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263442]">
                {data.map((item) => (
                  <MealTimingRow key={item.meal_type} item={item} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminMealsPage;
