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

const MealEditorCard: React.FC<{ item: MealConfigItem }> = ({ item }) => {
  const queryClient = useQueryClient();
  const [startTime, setStartTime] = useState(item.start_time);
  const [endTime, setEndTime] = useState(item.end_time);
  const [isEnabled, setIsEnabled] = useState(item.is_enabled);
  const [vegMenu, setVegMenu] = useState(item.veg_menu);
  const [nonVegMenu, setNonVegMenu] = useState(item.non_veg_menu);
  const [savedToast, setSavedToast] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    setStartTime(item.start_time);
    setEndTime(item.end_time);
    setIsEnabled(item.is_enabled);
    setVegMenu(item.veg_menu);
    setNonVegMenu(item.non_veg_menu);
  }, [item]);

  const mutation = useMutation({
    mutationFn: () =>
      adminService.updateMealConfig(item.meal_type as MealType, {
        start_time: startTime,
        end_time: endTime,
        is_enabled: isEnabled,
        veg_menu: vegMenu,
        non_veg_menu: nonVegMenu,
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
      setErrMsg(e?.response?.data?.error?.message || 'Failed to save configuration.');
    },
  });

  const theme = mealThemes[item.meal_type];

  return (
    <div
      className={`bg-[#151D27] rounded-3xl border shadow-lg overflow-hidden transition-colors ${
        item.is_live_now ? 'border-[#10B981]/60 ring-1 ring-[#10B981]/20' : 'border-[#263442]'
      }`}
    >
      <div className={`h-1.5 bg-gradient-to-r ${theme.gradient}`} />
      <div className="p-5 sm:p-6 space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-2xl ${theme.softBg} ${theme.iconColor} flex items-center justify-center`}>
              <MealIcon mealType={item.meal_type} className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-extrabold text-[#F9FAFB]">{item.display_name}</h3>
                {item.is_live_now && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] text-[10px] font-bold">
                    ACTIVE NOW
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9CA3AF] flex items-center gap-1 mt-0.5">
                <Clock className="w-3.5 h-3.5 text-[#10B981]" />
                Current: {item.timing_display} (IST)
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-xl bg-[#1B2633] border border-[#263442]">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#10B981] rounded"
            />
            <span className="text-xs font-bold text-[#F9FAFB]">{isEnabled ? 'Enabled' : 'Disabled'}</span>
          </label>
        </div>

        {/* Timings */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#9CA3AF] mb-1.5">Start Time (IST)</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] text-sm font-mono font-semibold focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#9CA3AF] mb-1.5">End Time (IST)</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] text-sm font-mono font-semibold focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
            />
          </div>
        </div>

        {/* Menus */}
        {item.meal_type === 'SNACKS' ? (
          <div>
            <label className="block text-xs font-bold text-amber-400 mb-1.5">Snacks Menu</label>
            <textarea
              rows={2}
              value={vegMenu}
              onChange={(e) => {
                setVegMenu(e.target.value);
                setNonVegMenu(e.target.value);
              }}
              placeholder="e.g. Samosa, Mint Chutney, Tea/Milk"
              className="w-full px-3.5 py-2.5 rounded-xl border border-amber-500/30 bg-[#1B2633] text-[#F9FAFB] placeholder-[#9CA3AF]/50 text-sm focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25"
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#34D399] mb-1.5">Veg Daily Menu</label>
              <textarea
                rows={2}
                value={vegMenu}
                onChange={(e) => setVegMenu(e.target.value)}
                placeholder="e.g. Chapati, Paneer Butter Masala, Jeera Rice"
                className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-500/30 bg-[#1B2633] text-[#F9FAFB] placeholder-[#9CA3AF]/50 text-sm focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-rose-400 mb-1.5">Non-Veg Daily Menu</label>
              <textarea
                rows={2}
                value={nonVegMenu}
                onChange={(e) => setNonVegMenu(e.target.value)}
                placeholder="e.g. Chapati, Chicken Curry, Jeera Rice, Boiled Egg"
                className="w-full px-3.5 py-2.5 rounded-xl border border-rose-500/30 bg-[#1B2633] text-[#F9FAFB] placeholder-[#9CA3AF]/50 text-sm focus:outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-500/25"
              />
            </div>
          </div>
        )}

        {errMsg && <p className="text-xs font-semibold text-red-400">{errMsg}</p>}

        <div className="flex items-center justify-between pt-1">
          {savedToast ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#22C55E]">
              <CheckCircle2 className="w-4 h-4" />
              Saved & applied to today’s session
            </span>
          ) : (
            <span className="text-[11px] text-[#9CA3AF]">Applies immediately to student & server portals</span>
          )}
          <button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold transition-all disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {mutation.isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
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
  const [addDay, setAddDay] = useState<number>(0);
  const [addMeal, setAddMeal] = useState<MealType>('BREAKFAST');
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

  const visibleCols = MEAL_COLS.filter((col) =>
    (data?.days ?? []).some((day) => {
      const key = cellKey(day.day_of_week, col.key);
      const val = grid[key];
      return Boolean(activeCells[key] || val?.veg_dish.trim() || val?.non_veg_dish.trim());
    })
  );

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
              Unmarked columns are hidden automatically. Use Add Dish to add a dish for any day and meal time.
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

      {/* Add Dish for Specific Day & Meal Time */}
      {data && (
        <div className="px-5 py-3.5 border-b border-[#263442] bg-[#151D27] flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold text-[#9CA3AF]">Add dish for:</span>
          <select
            value={addDay}
            onChange={(e) => setAddDay(Number(e.target.value))}
            className="px-3 py-1.5 rounded-xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] text-xs font-semibold focus:outline-none focus:border-[#10B981]"
          >
            {data.days.map((d) => (
              <option key={d.day_of_week} value={d.day_of_week}>
                {d.day_name}
              </option>
            ))}
          </select>
          <select
            value={addMeal}
            onChange={(e) => setAddMeal(e.target.value as MealType)}
            className="px-3 py-1.5 rounded-xl border border-[#263442] bg-[#1B2633] text-[#F9FAFB] text-xs font-semibold focus:outline-none focus:border-[#10B981]"
          >
            {MEAL_COLS.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => activateCell(addDay, addMeal)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[#34D399] text-xs font-bold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Dish
          </button>
        </div>
      )}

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
      ) : visibleCols.length === 0 ? (
        <div className="p-10 text-center space-y-2">
          <p className="text-sm font-bold text-[#F9FAFB]">No dishes added yet</p>
          <p className="text-xs text-[#9CA3AF]">
            Select a day and meal time above and click <strong className="text-[#34D399]">Add Dish</strong> to schedule
            dishes.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto p-4 sm:p-5">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#111820] border-b border-[#263442]">
                <th className="text-left px-3.5 py-3 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-32">
                  Day
                </th>
                {visibleCols.map((col) => (
                  <th
                    key={col.key}
                    className="text-left px-3 py-3 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider min-w-[210px]"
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
                  {visibleCols.map((col) => {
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

      {isLoading || !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 rounded-3xl bg-[#151D27] border border-[#263442] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {data.map((item) => (
            <MealEditorCard key={item.meal_type} item={item} />
          ))}
        </div>
      )}
    </div>
  );
};

export default AdminMealsPage;
