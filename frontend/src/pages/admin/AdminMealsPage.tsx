import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { CheckCircle2, Clock, Save } from 'lucide-react';
import type { MealConfigItem, MealType } from '../../types';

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

const AdminMealsPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-meal-configs'],
    queryFn: () => adminService.listMealConfigs().then((r) => r.data.data as MealConfigItem[]),
  });

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Meal Sessions & Daily Menus</h1>
        <p className="text-xs text-[#9CA3AF] mt-1">
          Configure Breakfast, Lunch, Snacks, and Dinner timings (Asia/Kolkata) and set Veg / Non-Veg menus
        </p>
      </div>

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
