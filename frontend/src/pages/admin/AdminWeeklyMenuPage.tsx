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
    <div className="space-y-6">
      {/* Header */}
      <div className="fv-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-[#E6EFE8] text-[#75E0B0] flex items-center justify-center flex-shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold text-[#F2F6F3]">Weekly Mess Menu</h1>
              <span className="px-2 py-0.5 rounded bg-[#E6EFE8] text-[#75E0B0] text-[11px] font-semibold">
                {formatShortDate(monday)} – {formatShortDate(sunday)}
              </span>
            </div>
            <p className="text-xs text-[#A1B0A7] mt-1">
              Monday – Sunday timetable • Saving automatically generates QR tokens for Snacks (Regular Dish) and Special Dishes on Breakfast, Lunch &amp; Dinner.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 bg-[#1D2D25]/60 border border-[#2B3B32] rounded-lg px-3 py-1.5">
            <span className="text-[11px] font-medium text-[#A1B0A7]">Week of</span>
            <input
              type="date"
              value={selectedWeekDate}
              onChange={(e) => setSelectedWeekDate(e.target.value)}
              aria-label="Select week"
              className="bg-transparent text-xs font-mono text-[#F2F6F3] focus:outline-none"
            />
          </div>

          {!isEditing ? (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              disabled={isLoading}
              className="fv-btn-primary"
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
                className="fv-btn-secondary"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || isLoading}
                className="fv-btn-primary"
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
          className={`p-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            errorMsg
              ? 'bg-red-500/10 border-red-500/30 text-red-300'
              : 'bg-[#E6EFE8]/60 border-[#75E0B0]/35 text-[#75E0B0]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg || statusMsg}</span>
        </div>
      )}

      {/* Weekly Timetable Table: Monday to Sunday x Breakfast, Lunch, Snacks, Dinner */}
      <div className="fv-card overflow-hidden">
        {isLoading || !data ? (
          <div className="p-10 text-center text-sm text-[#A1B0A7]">Loading weekly mess menu...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead className="fv-table-head">
                <tr>
                  <th className="text-left px-5 py-3.5 w-40">Days</th>
                  {MEAL_COLS.map((col) => (
                    <th key={col.key} className="text-left px-4 py-3.5 min-w-[235px]">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B3B32]">
                {data.days.map((day, idx) => {
                  const rowDate = new Date(monday);
                  rowDate.setDate(monday.getDate() + idx);
                  return (
                    <tr key={day.day_of_week} className="hover:bg-[#1D2D25]/60 transition-colors">
                      <td className="px-5 py-4 align-top">
                        <p className="font-semibold text-[#F2F6F3]">{day.day_name}</p>
                        <p className="text-[11px] font-mono text-[#A1B0A7] mt-0.5">{formatShortDate(rowDate)}</p>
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
                                  <label className="block text-[10px] font-semibold uppercase text-[#A1B0A7] mb-1">
                                    Regular Dish
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={val.regular_dish}
                                    onChange={(e) =>
                                      updateCell(day.day_of_week, col.key, 'regular_dish', e.target.value)
                                    }
                                    placeholder={isSnacks ? 'e.g. Tea, Samosa' : 'e.g. Chapathi'}
                                    className="fv-input py-1.5 px-2.5 text-xs"
                                  />
                                </div>

                                {!isSnacks && (
                                  <div className="pt-2 border-t border-[#2B3B32] space-y-2">
                                    <div>
                                      <label className="block text-[10px] font-semibold uppercase text-[#75E0B0] mb-1">
                                        Veg Special Dish
                                      </label>
                                      <input
                                        type="text"
                                        value={val.veg_special_dish}
                                        onChange={(e) =>
                                          updateCell(day.day_of_week, col.key, 'veg_special_dish', e.target.value)
                                        }
                                        placeholder="e.g. Paneer Kurma"
                                        className="fv-input py-1.5 px-2.5 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-semibold uppercase text-[#E6AD62] mb-1">
                                        Non-Veg Special Dish
                                      </label>
                                      <input
                                        type="text"
                                        value={val.non_veg_special_dish}
                                        onChange={(e) =>
                                          updateCell(day.day_of_week, col.key, 'non_veg_special_dish', e.target.value)
                                        }
                                        placeholder="e.g. Chicken Gravy"
                                        className="fv-input py-1.5 px-2.5 text-xs"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {regularList.length === 0 && !hasVegSpecial && !hasNonVegSpecial ? (
                                  <span className="text-xs italic text-[#A1B0A7]/70">Not scheduled</span>
                                ) : (
                                  <>
                                    {regularList.length > 0 && (
                                      <div>
                                        <p className="text-[10px] font-semibold uppercase text-[#A1B0A7] mb-1">
                                          Regular Dish
                                        </p>
                                        <ul className="space-y-1">
                                          {regularList.map((dish, dIdx) => (
                                            <li key={dIdx} className="flex items-start gap-1.5 text-xs text-[#F2F6F3]">
                                              <UtensilsCrossed className="w-3 h-3 text-[#75E0B0] flex-shrink-0 mt-0.5" />
                                              <span>{dish}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {(hasVegSpecial || hasNonVegSpecial) && (
                                      <div className="pt-2 border-t border-[#2B3B32] space-y-1.5">
                                        {hasVegSpecial && (
                                          <div>
                                            <span className="text-[10px] font-semibold uppercase text-[#75E0B0] flex items-center gap-1">
                                              <Sparkles className="w-3 h-3" />
                                              Veg Special Dish
                                            </span>
                                            <p className="text-xs font-medium text-[#F2F6F3] mt-0.5">
                                              {val.veg_special_dish}
                                            </p>
                                          </div>
                                        )}
                                        {hasNonVegSpecial && (
                                          <div>
                                            <span className="text-[10px] font-semibold uppercase text-[#E6AD62] flex items-center gap-1">
                                              <Sparkles className="w-3 h-3" />
                                              Non-Veg Special Dish
                                            </span>
                                            <p className="text-xs font-medium text-[#F2F6F3] mt-0.5">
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
