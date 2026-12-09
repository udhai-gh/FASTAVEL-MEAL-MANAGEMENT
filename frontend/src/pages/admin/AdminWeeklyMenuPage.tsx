import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Edit3,
  Loader2,
  QrCode,
  Save,
  Sparkles,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { GenerateTokensResult, MealType, WeeklyTimetableAdminData } from '../../types';

const MEAL_COLS: Array<{ key: MealType; label: string }> = [
  { key: 'BREAKFAST', label: 'Breakfast' },
  { key: 'LUNCH', label: 'Lunch' },
  { key: 'SNACKS', label: 'Snacks' },
  { key: 'DINNER', label: 'Dinner' },
];

type CellState = {
  veg_dish: string;
  non_veg_dish: string;
  special_dish: string;
  special_dish_available: boolean;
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

const AdminWeeklyMenuPage: React.FC = () => {
  const queryClient = useQueryClient();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedWeekDate, setSelectedWeekDate] = useState(todayStr);
  const [isEditing, setIsEditing] = useState(false);
  const [grid, setGrid] = useState<GridState>({});
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Explicit Special Dish QR generation state
  const [genDate, setGenDate] = useState(todayStr);
  const [genMealType, setGenMealType] = useState<MealType>('BREAKFAST');
  const [confirmGenOpen, setConfirmGenOpen] = useState(false);
  const [genResult, setGenResult] = useState<GenerateTokensResult | null>(null);
  const [genError, setGenError] = useState('');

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
          special_dish: cell?.special_dish ?? '',
          special_dish_available: Boolean(cell?.special_dish_available),
        };
      }
    }
    setGrid(next);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const entries = (data?.days ?? []).flatMap((day) =>
        MEAL_COLS.map((col) => {
          const val = grid[cellKey(day.day_of_week, col.key)] || {
            veg_dish: '',
            non_veg_dish: '',
            special_dish: '',
            special_dish_available: false,
          };
          return {
            day_of_week: day.day_of_week,
            meal_type: col.key,
            veg_dish: val.veg_dish,
            non_veg_dish: val.non_veg_dish,
            special_dish: val.special_dish,
            special_dish_available: val.special_dish_available,
          };
        })
      );
      return adminService.saveWeeklyTimetable({ entries, publish: true });
    },
    onSuccess: (res) => {
      setErrorMsg('');
      setIsEditing(false);
      setStatusMsg(res.data?.message || 'Weekly mess menu saved (no tokens generated).');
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

  const genMutation = useMutation({
    mutationFn: () =>
      adminService
        .generateMealTokens({ meal_date: genDate, meal_type: genMealType })
        .then((r) => r.data.data as GenerateTokensResult & { special_dish?: string }),
    onSuccess: (res) => {
      setGenResult(res);
      setGenError('');
      setConfirmGenOpen(false);
    },
    onError: (err: unknown) => {
      const e = err as {
        response?: { data?: { error?: { message?: string }; detail?: { message?: string } | string } };
      };
      const detail = e?.response?.data?.detail;
      const msg =
        e?.response?.data?.error?.message ||
        (typeof detail === 'string' ? detail : detail?.message) ||
        'Unable to generate Special Dish QR tokens.';
      setGenError(msg);
      setGenResult(null);
      setConfirmGenOpen(false);
    },
  });

  const updateCell = (
    dayOfWeek: number,
    mealType: MealType,
    field: keyof CellState,
    value: string | boolean
  ) => {
    const key = cellKey(dayOfWeek, mealType);
    setGrid((prev) => ({
      ...prev,
      [key]: {
        veg_dish: prev[key]?.veg_dish ?? '',
        non_veg_dish: prev[key]?.non_veg_dish ?? '',
        special_dish: prev[key]?.special_dish ?? '',
        special_dish_available: prev[key]?.special_dish_available ?? false,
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
              Monday – Sunday timetable • Regular dishes &amp; optional Special Dish availability. Saving never generates tokens.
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
                          veg_dish: '',
                          non_veg_dish: '',
                          special_dish: '',
                          special_dish_available: false,
                        };
                        const vegList = splitDishes(val.veg_dish);
                        const nonVegList = splitDishes(val.non_veg_dish);
                        const hasSpecial = Boolean(val.special_dish.trim());

                        return (
                          <td key={col.key} className="px-4 py-4 align-top">
                            {isEditing ? (
                              <div className="space-y-2.5">
                                <div>
                                  <label className="block text-[10px] font-bold uppercase text-[#34D399] mb-1">
                                    {col.key === 'SNACKS' ? 'Regular Snacks' : 'Regular Veg Dishes'}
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
                                      Regular Non-Veg Dishes
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={val.non_veg_dish}
                                      onChange={(e) =>
                                        updateCell(day.day_of_week, col.key, 'non_veg_dish', e.target.value)
                                      }
                                      placeholder="e.g. Idli, Sambar, Chicken Curry"
                                      className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-rose-400"
                                    />
                                  </div>
                                )}

                                {/* Special Dish field + Available/Not Available toggle */}
                                <div className="pt-2 border-t border-[#263442]/80 space-y-1.5">
                                  <label className="block text-[10px] font-bold uppercase text-amber-400">
                                    Special Dish (QR Eligible)
                                  </label>
                                  <input
                                    type="text"
                                    value={val.special_dish}
                                    onChange={(e) =>
                                      updateCell(day.day_of_week, col.key, 'special_dish', e.target.value)
                                    }
                                    placeholder="e.g. Bread Omelette"
                                    className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-amber-400"
                                  />
                                  <select
                                    value={val.special_dish_available ? 'AVAILABLE' : 'NOT_AVAILABLE'}
                                    onChange={(e) =>
                                      updateCell(
                                        day.day_of_week,
                                        col.key,
                                        'special_dish_available',
                                        e.target.value === 'AVAILABLE'
                                      )
                                    }
                                    className="w-full rounded-xl bg-[#111820] border border-[#263442] px-2.5 py-1.5 text-[11px] font-semibold text-[#F9FAFB] focus:outline-none focus:border-amber-400"
                                  >
                                    <option value="NOT_AVAILABLE">Not Available</option>
                                    <option value="AVAILABLE">Available</option>
                                  </select>
                                </div>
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
                                          {col.key === 'SNACKS' ? 'Regular' : 'Regular Veg'}
                                        </p>
                                        <ul className="space-y-1">
                                          {vegList.map((dish, dIdx) => (
                                            <li key={dIdx} className="flex items-start gap-1.5 text-xs text-[#F9FAFB]">
                                              <UtensilsCrossed className="w-3 h-3 text-[#10B981] flex-shrink-0 mt-0.5" />
                                              <span>{dish}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                    {col.key !== 'SNACKS' && nonVegList.length > 0 && (
                                      <div className={vegList.length > 0 ? 'pt-1.5 border-t border-[#263442]/70' : ''}>
                                        <p className="text-[10px] font-bold uppercase text-rose-400 mb-1">
                                          Regular Non-Veg
                                        </p>
                                        <ul className="space-y-1">
                                          {nonVegList.map((dish, dIdx) => (
                                            <li key={dIdx} className="flex items-start gap-1.5 text-xs text-[#F9FAFB]">
                                              <UtensilsCrossed className="w-3 h-3 text-rose-400 flex-shrink-0 mt-0.5" />
                                              <span>{dish}</span>
                                            </li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}
                                  </>
                                )}

                                {hasSpecial && (
                                  <div className="pt-2 border-t border-[#263442]/70">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-bold uppercase text-amber-400 flex items-center gap-1">
                                        <Sparkles className="w-3 h-3" />
                                        Special Dish
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          val.special_dish_available
                                            ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/35'
                                            : 'bg-[#1B2633] text-[#9CA3AF] border-[#263442]'
                                        }`}
                                      >
                                        {val.special_dish_available ? 'Available' : 'Not Available'}
                                      </span>
                                    </div>
                                    <p className="text-xs font-semibold text-[#F9FAFB] mt-1">{val.special_dish}</p>
                                  </div>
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

      {/* Explicit Special Dish QR Token Generation */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center flex-shrink-0">
            <QrCode className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#F9FAFB]">Generate Special Dish QR Tokens</h2>
            <p className="text-xs text-[#9CA3AF]">
              QR tokens are generated only for a Special Dish marked <span className="text-[#34D399] font-semibold">Available</span> (never for regular dishes).
            </p>
          </div>
        </div>

        {genError && (
          <div className="flex items-center gap-2 rounded-xl bg-red-500/10 border border-red-500/35 px-4 py-2.5 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{genError}</span>
          </div>
        )}

        {genResult && (
          <div className="flex items-start gap-2.5 rounded-2xl bg-[#22C55E]/15 border border-[#22C55E]/35 px-4 py-3 text-xs text-[#86EFAC]">
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#F9FAFB]">
                Generated {genResult.generated_count} Special Dish token(s) for {genResult.meal_label} on{' '}
                {genResult.meal_date}.
              </p>
              <p className="text-[#9CA3AF] mt-0.5">
                Active students: {genResult.total_active_students} • Skipped (already issued/collected):{' '}
                {genResult.skipped_count}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#9CA3AF] mb-1.5">Select Date</label>
            <input
              type="date"
              value={genDate}
              onChange={(e) => setGenDate(e.target.value)}
              className="w-full rounded-xl bg-[#111820] border border-[#263442] px-3.5 py-2.5 text-sm text-[#F9FAFB] focus:outline-none focus:border-[#10B981]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#9CA3AF] mb-1.5">Select Meal Type</label>
            <select
              value={genMealType}
              onChange={(e) => setGenMealType(e.target.value as MealType)}
              className="w-full rounded-xl bg-[#111820] border border-[#263442] px-3.5 py-2.5 text-sm text-[#F9FAFB] focus:outline-none focus:border-[#10B981]"
            >
              {MEAL_COLS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <button
              type="button"
              onClick={() => {
                setGenError('');
                setConfirmGenOpen(true);
              }}
              disabled={!genDate || genMutation.isPending}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-sm font-bold shadow-lg shadow-emerald-950/40 transition disabled:opacity-60"
            >
              <QrCode className="w-4 h-4" />
              Generate Special Dish QR
            </button>
          </div>
        </div>
      </div>

      {confirmGenOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold text-[#F9FAFB]">Confirm Special Dish Token Generation</h3>
            <p className="text-sm text-[#9CA3AF]">
              Generate QR tokens for the Available Special Dish in{' '}
              <span className="text-[#34D399] font-bold">
                {MEAL_COLS.find((c) => c.key === genMealType)?.label}
              </span>{' '}
              on <span className="font-mono text-[#F9FAFB] font-bold">{genDate}</span>?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmGenOpen(false)}
                disabled={genMutation.isPending}
                className="px-4 py-2 rounded-xl bg-[#1B2633] text-[#9CA3AF] hover:text-[#F9FAFB] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => genMutation.mutate()}
                disabled={genMutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-slate-950 text-xs font-bold"
              >
                {genMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm &amp; Generate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminWeeklyMenuPage;
