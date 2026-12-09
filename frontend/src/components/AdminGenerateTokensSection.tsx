import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { adminService } from '../services';
import { AlertCircle, CheckCircle2, Loader2, QrCode } from 'lucide-react';
import type { GenerateTokensResult, MealType } from '../types';

const MEAL_OPTIONS: Array<{ value: MealType; label: string }> = [
  { value: 'BREAKFAST', label: 'Breakfast' },
  { value: 'LUNCH', label: 'Lunch' },
  { value: 'SNACKS', label: 'Snacks' },
  { value: 'DINNER', label: 'Dinner' },
];

export const AdminGenerateTokensSection: React.FC<{ defaultDate: string }> = ({ defaultDate }) => {
  const [mealDate, setMealDate] = useState(defaultDate);
  const [mealType, setMealType] = useState<MealType>('BREAKFAST');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<GenerateTokensResult | null>(null);
  const [error, setError] = useState('');

  const mutation = useMutation({
    mutationFn: () => adminService.generateMealTokens({ meal_date: mealDate, meal_type: mealType }).then((r) => r.data.data as GenerateTokensResult),
    onSuccess: (data) => {
      setResult(data);
      setError('');
      setConfirmOpen(false);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setError(e?.response?.data?.error?.message || 'Failed to generate tokens.');
      setConfirmOpen(false);
    },
  });

  const selectedLabel = MEAL_OPTIONS.find((m) => m.value === mealType)?.label || mealType;

  return (
    <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center flex-shrink-0">
          <QrCode className="w-5 h-5 text-violet-400" />
        </div>
        <div>
          <h2 className="text-lg font-extrabold text-[#F9FAFB]">Generate Meal Tokens</h2>
          <p className="text-xs text-[#9CA3AF]">
            Manually generate QR meal tokens only for the selected date and meal slot (duplicates are skipped automatically)
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-red-500/10 border border-red-500/35 px-4 py-2.5 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-[#22C55E]/15 border border-[#22C55E]/35 px-4 py-3 text-xs text-[#86EFAC]">
          <CheckCircle2 className="w-4 h-4 text-[#22C55E] flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-[#F9FAFB]">
              Generated {result.generated_count} token(s) for {result.meal_label} on {result.meal_date}.
            </p>
            <p className="text-[#9CA3AF] mt-0.5">
              Active students: {result.total_active_students} • Skipped (already had token or collected): {result.skipped_count}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
        <div>
          <label className="block text-xs font-semibold text-[#9CA3AF] mb-1.5">Select Date</label>
          <input
            type="date"
            value={mealDate}
            onChange={(e) => setMealDate(e.target.value)}
            className="w-full rounded-xl bg-[#111820] border border-[#263442] px-3.5 py-2.5 text-sm text-[#F9FAFB] focus:outline-none focus:border-[#10B981]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#9CA3AF] mb-1.5">Select Meal Type</label>
          <select
            value={mealType}
            onChange={(e) => setMealType(e.target.value as MealType)}
            className="w-full rounded-xl bg-[#111820] border border-[#263442] px-3.5 py-2.5 text-sm text-[#F9FAFB] focus:outline-none focus:border-[#10B981]"
          >
            {MEAL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setConfirmOpen(true);
            }}
            disabled={!mealDate || mutation.isPending}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-sm font-bold shadow-lg shadow-emerald-950/40 transition disabled:opacity-60"
          >
            <QrCode className="w-4 h-4" />
            Generate Tokens
          </button>
        </div>
      </div>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold text-[#F9FAFB]">Confirm Token Generation</h3>
            <p className="text-sm text-[#9CA3AF]">
              Generate meal tokens for <span className="text-[#34D399] font-bold">{selectedLabel}</span> on{' '}
              <span className="font-mono text-[#F9FAFB] font-bold">{mealDate}</span>? Students who already have a token or collected this meal will be skipped.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={mutation.isPending}
                className="px-4 py-2 rounded-xl bg-[#1B2633] text-[#9CA3AF] hover:text-[#F9FAFB] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => mutation.mutate()}
                disabled={mutation.isPending}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-slate-950 text-xs font-bold"
              >
                {mutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm &amp; Generate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
