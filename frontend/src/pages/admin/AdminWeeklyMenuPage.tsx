import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import {
  CalendarDays,
  CheckCircle2,
  Edit3,
  Save,
  Sparkles,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { MealType, WeeklyTimetableAdminData } from '../../types';

const MEAL_COLS: Array<{ key: MealType; label: string }> = [
  { key: 'BREAKFAST', label: 'Breakfast' },
  { key: 'LUNCH', label: 'Lunch' },
  { key: 'SNACKS', label: 'Snacks' },
  { key: 'DINNER', label: 'Dinner' },
];

type CellState = {
  regular_dish: string;
  veg_special_dish: string;
  non_veg_special_dish: string;
};

type GridState = Record<string, CellState>;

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
  const day = base.getDay();
  const diff = (day + 6) % 7;
  const mon = new Date(base);
  mon.setDate(base.getDate() - diff);
  return mon;
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const AdminWeeklyMenuPage: React.FC = () => {
  const queryClient = useQueryClient();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedWeekDate, setSelectedWeekDate] = useState(todayStr);
  const [isEditing, setIsEditing] = useState(false);
  const [grid, setGrid] = useState<GridState>({});
  const [dirtyCells, setDirtyCells] = useState<Set<string>>(new Set());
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
          regular_dish: cell?.regular_dish || cell?.veg_dish || cell?.non_veg_dish || '',
          veg_special_dish: cell?.veg_special_dish ?? '',
          non_veg_special_dish: cell?.non_veg_special_dish ?? '',
        };
      }
    }
    setGrid(next);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const weekMon = getMondayOfWeek(selectedWeekDate);
      const targetDays = data?.days ?? [];
      const entriesToSave = targetDays.flatMap((day) => {
        const rowDate = new Date(weekMon);
        rowDate.setDate(weekMon.getDate() + day.day_of_week);
        const mealDateStr = formatIsoDate(rowDate);
        return MEAL_COLS.filter((col) => dirtyCells.size === 0 || dirtyCells.has(cellKey(day.day_of_week, col.key))).map(
          (col) => {
            const key = cellKey(day.day_of_week, col.key);
            const val = grid[key] || {
              regular_dish: '',
              veg_special_dish: '',
              non_veg_special_dish: '',
            };
            const isSnacks = col.key === 'SNACKS';
            return {
              day_of_week: day.day_of_week,
              meal_type: col.key,
              ...(dirtyCells.has(key) ? { meal_date: mealDateStr } : {}),
              regular_dish: val.regular_dish,
              veg_dish: val.regular_dish,
              non_veg_dish: val.regular_dish,
              veg_special_dish: isSnacks ? '' : val.veg_special_dish,
              non_veg_special_dish: isSnacks ? '' : val.non_veg_special_dish,
            };
          }
        );
      });
      return adminService.saveWeeklyTimetable({ entries: entriesToSave, publish: true });
    },
    onSuccess: (res) => {
      setErrorMsg('');
      setIsEditing(false);
      setDirtyCells(new Set());
      const summary = res.data?.data?.token_summary as
        | {
            generated_count?: number;
            revoked_count?: number;
            preserved_used_count?: number;
          }
        | undefined;
      const parts = ['Weekly mess menu saved.'];
      if (summary?.generated_count) {
        parts.push(`Auto-generated ${summary.generated_count} Special Dish QR token(s).`);
      }
      if (summary?.revoked_count) {
        parts.push(`Revoked ${summary.revoked_count} outdated uncollected token(s).`);
      }
      if (summary?.preserved_used_count) {
        parts.push(`Preserved ${summary.preserved_used_count} already-collected token(s).`);
      }
      setStatusMsg(parts.join(' '));
      queryClient.invalidateQueries({ queryKey: ['admin-weekly-timetable'] });
      queryClient.invalidateQueries({ queryKey: ['admin-meal-configs'] });
      queryClient.invalidateQueries({ queryKey: ['student-weekly-menu'] });
      queryClient.invalidateQueries({ queryKey: ['student-meals-today'] });
      setTimeout(() => setStatusMsg(''), 5000);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Failed to save weekly mess menu.');
    },
  });

  const updateCell = (
    dayOfWeek: number,
    mealType: MealType,
    field: keyof CellState,
    value: string
  ) => {
    const key = cellKey(dayOfWeek, mealType);
    setDirtyCells((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setGrid((prev) => ({
      ...prev,
      [key]: {
        regular_dish: prev[key]?.regular_dish ?? '',
        veg_special_dish: prev[key]?.veg_special_dish ?? '',
        non_veg_special_dish: prev[key]?.non_veg_special_dish ?? '',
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
              Monday – Sunday timetable • Saving a Special Dish automatically generates QR tokens for that date &amp; meal (Snacks &amp; Regular dishes never generate QR tokens).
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
                      className="text-left px-4 py-4 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider min-w-[235px]"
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
                        const val = grid[key] || {
                          regular_dish: '',
                          veg_special_dish: '',
                          non_veg_special_dish: '',
                        };
                        const regularList = splitDishes(val.regular_dish);
                        const isSnacks = col.key === 'SNACKS';
                        const hasVegSpecial = !isSnacks && Boolean(val.veg_special_dish.trim());
                        const hasNonVegSpecial = !isSnacks && Boolean(val.non_veg_special_dish.trim());

                        return (
                          <td key={col.key} className="px-4 py-4 align-top">
                            {isEditing ? (
                              <div className="space-y-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">
                                    Regular Dish
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={val.regular_dish}
                                    onChange={(e) =>
                                      updateCell(day.day_of_week, col.key, 'regular_dish', e.target.value)
                                    }
                                    placeholder={isSnacks ? 'e.g. Tea, Samosa' : 'e.g. Chapathi'}
                                    className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
                                  />
                                </div>

                                {!isSnacks && (
                                  <div className="pt-2 border-t border-[#263442]/80 space-y-2">
                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-[#34D399] mb-1">
                                        Veg Special Dish
                                      </label>
                                      <input
                                        type="text"
                                        value={val.veg_special_dish}
                                        onChange={(e) =>
                                          updateCell(day.day_of_week, col.key, 'veg_special_dish', e.target.value)
                                        }
                                        placeholder="e.g. Paneer Kurma"
                                        className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-bold uppercase text-rose-400 mb-1">
                                        Non-Veg Special Dish
                                      </label>
                                      <input
                                        type="text"
                                        value={val.non_veg_special_dish}
                                        onChange={(e) =>
                                          updateCell(day.day_of_week, col.key, 'non_veg_special_dish', e.target.value)
                                        }
                                        placeholder="e.g. Chicken Gravy"
                                        className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-rose-400"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {regularList.length === 0 && !hasVegSpecial && !hasNonVegSpecial ? (
                                  <span className="text-xs italic text-[#9CA3AF]/60">Not scheduled</span>
                                ) : (
                                  <>
                                    {regularList.length > 0 && (
                                      <div>
                                        <p className="text-[10px] font-bold uppercase text-[#9CA3AF] mb-1">
                                          Regular Dish
                                        </p>
                                        <ul className="space-y-1">
                                          {regularList.map((dish, dIdx) => (
                                            <li key={dIdx} className="flex items-start gap-1.5 text-xs text-[#F9FAFB]">
                                              <UtensilsCrossed className="w-3 h-3 text-[#10B981] flex-shrink-0 mt-0.5" />
                                              <span>{dish}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {(hasVegSpecial || hasNonVegSpecial) && (
                                      <div className="pt-2 border-t border-[#263442]/70 space-y-1.5">
                                        {hasVegSpecial && (
                                          <div>
                                            <span className="text-[10px] font-bold uppercase text-[#34D399] flex items-center gap-1">
                                              <Sparkles className="w-3 h-3" />
                                              Veg Special Dish
                                            </span>
                                            <p className="text-xs font-semibold text-[#F9FAFB] mt-0.5">
                                              {val.veg_special_dish}
                                            </p>
                                          </div>
                                        )}
                                        {hasNonVegSpecial && (
                                          <div>
                                            <span className="text-[10px] font-bold uppercase text-rose-400 flex items-center gap-1">
                                              <Sparkles className="w-3 h-3" />
                                              Non-Veg Special Dish
                                            </span>
                                            <p className="text-xs font-semibold text-[#F9FAFB] mt-0.5">
                                              {val.non_veg_special_dish}
                                            </p>
                                          </div>
                                        )}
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
