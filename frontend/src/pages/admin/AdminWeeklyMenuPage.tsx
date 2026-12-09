import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { CalendarDays, CheckCircle2, Edit3, Save, UtensilsCrossed, X } from 'lucide-react';
import type { MealType, WeeklyTimetableAdminData } from '../../types';

const MEAL_COLS: Array<{ key: MealType; label: string }> = [
  { key: 'BREAKFAST', label: 'Breakfast' },
  { key: 'LUNCH', label: 'Lunch' },
  { key: 'SNACKS', label: 'Snacks' },
  { key: 'DINNER', label: 'Dinner' },
];

type GridState = Record<string, { veg_dish: string; non_veg_dish: string }>;

function cellKey(dayOfWeek: number, mealType: MealType) {
  return `${dayOfWeek}_${mealType}`;
}

function splitDishes(raw: string): string[] {
  return raw
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function getMondayOfWeek(dateStr: string): Date {
  const base = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const day = base.getDay(); // 0=Sun..6=Sat
  const diff = (day + 6) % 7;
  const mon = new Date(base);
  mon.setDate(base.getDate() - diff);
  return mon;
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

const AdminWeeklyMenuPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedWeekDate, setSelectedWeekDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [isEditing, setIsEditing] = useState(false);
  const [grid, setGrid] = useState<GridState>({});
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-weekly-timetable'],
    queryFn: () => adminService.getWeeklyTimetable().then((r) => r.data.data as WeeklyTimetableAdminData),
  });

  useEffect(() => {
    if (!data) return;
    const next: GridState = {};
    for (const day of data.days) {
      for (const col of MEAL_COLS) {
        const cell = day.meals[col.key];
        next[cellKey(day.day_of_week, col.key)] = {
          veg_dish: cell?.veg_dish ?? '',
          non_veg_dish: cell?.non_veg_dish ?? '',
        };
      }
    }
    setGrid(next);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const entries = (data?.days ?? []).flatMap((day) =>
        MEAL_COLS.map((col) => {
          const val = grid[cellKey(day.day_of_week, col.key)] || { veg_dish: '', non_veg_dish: '' };
          return {
            day_of_week: day.day_of_week,
            meal_type: col.key,
            veg_dish: val.veg_dish,
            non_veg_dish: val.non_veg_dish,
          };
        })
      );
      return adminService.saveWeeklyTimetable({ entries, publish: true });
    },
    onSuccess: (res) => {
      setErrorMsg('');
      setIsEditing(false);
      setStatusMsg(res.data?.message || 'Weekly mess menu saved.');
      queryClient.invalidateQueries({ queryKey: ['admin-weekly-timetable'] });
      queryClient.invalidateQueries({ queryKey: ['admin-meal-configs'] });
      queryClient.invalidateQueries({ queryKey: ['student-weekly-menu'] });
      queryClient.invalidateQueries({ queryKey: ['student-meals-today'] });
      setTimeout(() => setStatusMsg(''), 3500);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Failed to save weekly mess menu.');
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

  const monday = getMondayOfWeek(selectedWeekDate);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  return (
    <div className="space-y-6 animate-fade-slide-up">
      {/* Header */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center flex-shrink-0">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#F9FAFB]">Weekly Mess Menu</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] text-[10px] font-bold uppercase">
                {formatShortDate(monday)} – {formatShortDate(sunday)}
              </span>
            </div>
            <p className="text-xs text-[#9CA3AF] mt-1">
              Monday – Sunday timetable • Separate dishes by comma (e.g. Idli, Sambar, Bread, Bread Omelette, Chutney). Saving never generates tokens.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-[#111820] border border-[#263442] rounded-xl px-3 py-2">
            <span className="text-[11px] font-semibold text-[#9CA3AF]">Week of</span>
            <input
              type="date"
              value={selectedWeekDate}
              onChange={(e) => setSelectedWeekDate(e.target.value)}
              aria-label="Select week"
              className="bg-transparent text-xs font-mono text-[#F9FAFB] focus:outline-none"
            />
          </div>

          {!isEditing ? (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold shadow-lg shadow-emerald-950/40 transition disabled:opacity-50"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Menu
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setErrorMsg('');
                }}
                disabled={saveMutation.isPending}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-bold transition"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || isLoading}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold shadow-lg shadow-emerald-950/40 transition disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saveMutation.isPending ? 'Saving...' : 'Save Menu'}
              </button>
            </>
          )}
        </div>
      </div>

      {(statusMsg || errorMsg) && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            errorMsg
              ? 'bg-red-500/10 border-red-500/35 text-red-400'
              : 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#34D399]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg || statusMsg}</span>
        </div>
      )}

      {/* Weekly Timetable Table: Monday to Sunday x Breakfast, Lunch, Snacks, Dinner */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        {isLoading || !data ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">Loading weekly mess menu...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-[#111820] border-b border-[#263442]">
                  <th className="text-left px-5 py-4 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-40">
                    Days
                  </th>
                  {MEAL_COLS.map((col) => (
                    <th
                      key={col.key}
                      className="text-left px-4 py-4 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider min-w-[220px]"
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263442]">
                {data.days.map((day, idx) => {
                  const rowDate = new Date(monday);
                  rowDate.setDate(monday.getDate() + idx);
                  return (
                    <tr key={day.day_of_week} className="hover:bg-[#1B2633]/40 transition-colors">
                      <td className="px-5 py-4 align-top">
                        <p className="font-bold text-[#F9FAFB]">{day.day_name}</p>
                        <p className="text-[11px] font-mono text-[#9CA3AF] mt-0.5">{formatShortDate(rowDate)}</p>
                      </td>

                      {MEAL_COLS.map((col) => {
                        const key = cellKey(day.day_of_week, col.key);
                        const val = grid[key] || { veg_dish: '', non_veg_dish: '' };
                        const vegList = splitDishes(val.veg_dish);
                        const nonVegList = splitDishes(val.non_veg_dish);

                        return (
                          <td key={col.key} className="px-4 py-4 align-top">
                            {isEditing ? (
                              <div className="space-y-2">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-[#34D399] mb-1">
                                    {col.key === 'SNACKS' ? 'Snacks Dishes' : 'Veg Dishes'}
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={val.veg_dish}
                                    onChange={(e) => updateCell(day.day_of_week, col.key, 'veg_dish', e.target.value)}
                                    placeholder="e.g. Idli, Sambar, Bread, Chutney"
                                    className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
                                  />
                                </div>
                                {col.key !== 'SNACKS' && (
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase text-rose-400 mb-1">
                                      Non-Veg Dishes
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={val.non_veg_dish}
                                      onChange={(e) =>
                                        updateCell(day.day_of_week, col.key, 'non_veg_dish', e.target.value)
                                      }
                                      placeholder="e.g. Idli, Sambar, Bread Omelette"
                                      className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-rose-400"
                                    />
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {vegList.length === 0 && nonVegList.length === 0 ? (
                                  <span className="text-xs italic text-[#9CA3AF]/60">Not scheduled</span>
                                ) : (
                                  <>
                                    {vegList.length > 0 && (
                                      <div>
                                        <p className="text-[10px] font-bold uppercase text-[#34D399] mb-1">
                                          {col.key === 'SNACKS' ? 'Menu' : 'Veg'}
                                        </p>
                                        <ul className="space-y-1">
                                          {vegList.map((dish, dIdx) => (
                                            <li
                                              key={dIdx}
                                              className="flex items-start gap-1.5 text-xs text-[#F9FAFB]"
                                            >
                                              <UtensilsCrossed className="w-3 h-3 text-[#10B981] flex-shrink-0 mt-0.5" />
                                              <span>{dish}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                    {col.key !== 'SNACKS' && nonVegList.length > 0 && (
                                      <div className={vegList.length > 0 ? 'pt-1.5 border-t border-[#263442]/70' : ''}>
                                        <p className="text-[10px] font-bold uppercase text-rose-400 mb-1">Non-Veg</p>
                                        <ul className="space-y-1">
                                          {nonVegList.map((dish, dIdx) => (
                                            <li
                                              key={dIdx}
                                              className="flex items-start gap-1.5 text-xs text-[#F9FAFB]"
                                            >
                                              <UtensilsCrossed className="w-3 h-3 text-rose-400 flex-shrink-0 mt-0.5" />
                                              <span>{dish}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminWeeklyMenuPage;
