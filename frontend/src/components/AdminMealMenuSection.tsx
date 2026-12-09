import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../services';
import { CalendarDays, Edit3, Loader2, Plus, Trash2, UtensilsCrossed, X } from 'lucide-react';
import type { DateMealMenuItem, MealType } from '../types';

const MEAL_OPTIONS: Array<{ value: MealType; label: string }> = [
  { value: 'BREAKFAST', label: 'Breakfast' },
  { value: 'LUNCH', label: 'Lunch' },
  { value: 'SNACKS', label: 'Snacks' },
  { value: 'DINNER', label: 'Dinner' },
];

const extractError = (err: unknown, fallback: string): string => {
  const e = err as { response?: { data?: { error?: { message?: string }; detail?: { message?: string } | string } } };
  if (e?.response?.data?.error?.message) return e.response.data.error.message;
  const d = e?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (d && typeof d === 'object' && d.message) return d.message;
  return fallback;
};

export const AdminMealMenuSection: React.FC<{ defaultDate: string }> = ({ defaultDate }) => {
  const queryClient = useQueryClient();
  const [filterDate, setFilterDate] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [mealDate, setMealDate] = useState(defaultDate);
  const [mealType, setMealType] = useState<MealType>('BREAKFAST');
  const [vegDish, setVegDish] = useState('');
  const [nonVegDish, setNonVegDish] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const { data: menus = [], isLoading } = useQuery({
    queryKey: ['admin-meal-menus', filterDate],
    queryFn: () => adminService.listMealMenus(filterDate || undefined).then((r) => r.data.data as DateMealMenuItem[]),
  });

  const resetForm = () => {
    setEditingId(null);
    setMealDate(defaultDate);
    setMealType('BREAKFAST');
    setVegDish('');
    setNonVegDish('');
    setDescription('');
    setError('');
    setFormOpen(false);
  };

  const openAdd = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEdit = (item: DateMealMenuItem) => {
    setEditingId(item.id);
    setMealDate(item.meal_date);
    setMealType(item.meal_type);
    setVegDish(item.veg_dish);
    setNonVegDish(item.non_veg_dish);
    setDescription(item.description);
    setError('');
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        meal_date: mealDate,
        meal_type: mealType,
        veg_dish: vegDish.trim(),
        non_veg_dish: nonVegDish.trim(),
        description: description.trim(),
      };
      return editingId ? adminService.updateMealMenu(editingId, payload) : adminService.createMealMenu(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-meal-menus'] });
      resetForm();
    },
    onError: (err) => setError(extractError(err, 'Unable to save meal menu entry.')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminService.deleteMealMenu(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-meal-menus'] }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!mealDate) {
      setError('Please select a meal date.');
      return;
    }
    if (!vegDish.trim() && !nonVegDish.trim()) {
      setError('Please enter at least a Veg dish or Non-Veg dish.');
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center flex-shrink-0">
            <UtensilsCrossed className="w-5 h-5 text-[#34D399]" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-[#F9FAFB]">Meal Menu Management</h2>
            <p className="text-xs text-[#9CA3AF]">
              Prepare and save date-wise Veg &amp; Non-Veg menus in advance (does not generate tokens)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#111820] border border-[#263442] rounded-xl px-3 py-1.5">
            <CalendarDays className="w-3.5 h-3.5 text-[#9CA3AF]" />
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              aria-label="Filter menus by date"
              className="bg-transparent text-xs text-[#F9FAFB] focus:outline-none"
            />
            {filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate('')}
                className="text-[#9CA3AF] hover:text-[#F9FAFB]"
                title="Clear date filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold shadow-md transition"
          >
            <Plus className="w-4 h-4" />
            Add Menu Entry
          </button>
        </div>
      </div>

      {formOpen && (
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 rounded-2xl bg-[#111820] border border-[#263442] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#F9FAFB]">
              {editingId ? 'Edit Meal Menu Entry' : 'Add Meal Menu Entry'}
            </h3>
            <button type="button" onClick={resetForm} className="text-[#9CA3AF] hover:text-[#F9FAFB]">
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/35 px-3.5 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#9CA3AF] mb-1">Meal Date</label>
              <input
                type="date"
                value={mealDate}
                onChange={(e) => setMealDate(e.target.value)}
                required
                className="w-full rounded-xl bg-[#151D27] border border-[#263442] px-3 py-2 text-xs text-[#F9FAFB] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#9CA3AF] mb-1">Meal Type</label>
              <select
                value={mealType}
                onChange={(e) => setMealType(e.target.value as MealType)}
                className="w-full rounded-xl bg-[#151D27] border border-[#263442] px-3 py-2 text-xs text-[#F9FAFB] focus:outline-none focus:border-[#10B981]"
              >
                {MEAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#9CA3AF] mb-1">Veg Dish</label>
              <input
                type="text"
                value={vegDish}
                onChange={(e) => setVegDish(e.target.value)}
                placeholder="e.g. Idli, Sambar, Chutney"
                className="w-full rounded-xl bg-[#151D27] border border-[#263442] px-3 py-2 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#9CA3AF] mb-1">Non-Veg Dish</label>
              <input
                type="text"
                value={nonVegDish}
                onChange={(e) => setNonVegDish(e.target.value)}
                placeholder="e.g. Chicken Biryani, Egg"
                className="w-full rounded-xl bg-[#151D27] border border-[#263442] px-3 py-2 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#9CA3AF] mb-1">Description (Optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes (e.g. Special weekend menu, allergen info)"
              className="w-full rounded-xl bg-[#151D27] border border-[#263442] px-3 py-2 text-xs text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981]"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-slate-950 text-xs font-bold transition disabled:opacity-60"
            >
              {saveMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingId ? 'Update Menu' : 'Save Menu'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-3.5 py-2 rounded-xl bg-[#1B2633] text-[#9CA3AF] hover:text-[#F9FAFB] text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="h-32 rounded-2xl bg-[#111820] border border-[#263442] animate-pulse" />
      ) : menus.length === 0 ? (
        <div className="rounded-2xl bg-[#111820] border border-[#263442] p-6 text-center text-xs text-[#9CA3AF]">
          No date-specific meal menus saved yet. Click <span className="text-[#34D399] font-semibold">Add Menu Entry</span> to prepare menus for today or upcoming dates.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#263442]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1B2633] text-[#9CA3AF] uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Meal</th>
                <th className="px-4 py-3 font-semibold">Veg Dish</th>
                <th className="px-4 py-3 font-semibold">Non-Veg Dish</th>
                <th className="px-4 py-3 font-semibold">Description</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263442] bg-[#111820]">
              {menus.map((item) => (
                <tr key={item.id} className="hover:bg-[#151D27]/80 transition-colors">
                  <td className="px-4 py-3 font-mono font-semibold text-[#F9FAFB] whitespace-nowrap">{item.meal_date}</td>
                  <td className="px-4 py-3 font-bold text-[#34D399] whitespace-nowrap">{item.meal_label}</td>
                  <td className="px-4 py-3 text-[#F9FAFB]">{item.veg_dish || '—'}</td>
                  <td className="px-4 py-3 text-[#F9FAFB]">{item.non_veg_dish || '—'}</td>
                  <td className="px-4 py-3 text-[#9CA3AF]">{item.description || '—'}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="p-1.5 rounded-lg bg-[#1B2633] hover:bg-[#263442] text-[#34D399] transition"
                        title="Edit menu"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(item.id)}
                        disabled={deleteMutation.isPending}
                        className="p-1.5 rounded-lg bg-[#1B2633] hover:bg-red-500/20 text-red-400 transition"
                        title="Delete menu"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
