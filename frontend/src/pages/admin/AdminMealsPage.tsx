import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { CalendarDays, CheckCircle2, Clock, Save } from 'lucide-react';
import type { MealConfigItem, MealType } from '../../types';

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

const AdminMealsPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-meal-configs'],
    queryFn: () => adminService.listMealConfigs().then((r) => r.data.data as MealConfigItem[]),
  });

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Meal Timings</h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Configure daily Breakfast, Lunch, Snacks, and Dinner windows (Asia/Kolkata)
          </p>
        </div>
        <Link
          to="/admin/weekly-menu"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#34D399] text-xs font-bold transition self-start sm:self-auto"
        >
          <CalendarDays className="w-4 h-4" />
          Open Weekly Mess Menu
        </Link>
      </div>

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
