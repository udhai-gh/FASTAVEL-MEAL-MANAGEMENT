import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { PageHeader, TableSkeleton } from '../../components/ui';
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
    <tr className="hover:bg-[#FBF9F5] transition-colors">
      <td className="px-5 py-3.5 whitespace-nowrap">
        <div className="flex items-center gap-3">
          <div className={`w-9 h-9 rounded-lg ${theme.softBg} ${theme.iconColor} flex items-center justify-center`}>
            <MealIcon mealType={item.meal_type} className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-[#252B29]">{item.display_name}</span>
              {item.is_live_now && (
                <span className="px-2 py-0.5 rounded bg-[#E6EFE8] text-[#142D25] text-[10px] font-semibold">
                  ACTIVE
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#5C6461]">{item.timing_display} (IST)</p>
          </div>
        </div>
      </td>
      <td className="px-5 py-3.5">
        <input
          type="time"
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          className="fv-input w-auto py-1.5 px-2.5 text-xs font-mono"
        />
      </td>
      <td className="px-5 py-3.5">
        <input
          type="time"
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          className="fv-input w-auto py-1.5 px-2.5 text-xs font-mono"
        />
      </td>
      <td className="px-5 py-3.5">
        <label className="inline-flex items-center gap-2 cursor-pointer px-3 py-1.5 rounded-lg bg-[#FBF9F5] border border-[#E6E3DA]">
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(e) => setIsEnabled(e.target.checked)}
            className="w-4 h-4 accent-[#142D25] rounded"
          />
          <span className="text-xs font-medium text-[#252B29]">
            {isEnabled ? 'Enabled' : 'Disabled'}
          </span>
        </label>
      </td>
      <td className="px-5 py-3.5 text-right whitespace-nowrap">
        <div className="inline-flex items-center gap-2.5">
          {savedToast && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#142D25]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Saved
            </span>
          )}
          {errMsg && <span className="text-xs font-medium text-red-600">{errMsg}</span>}
          <button
            type="button"
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending}
            className="fv-btn-primary py-1.5 px-3 text-xs"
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
    <div className="space-y-6">
      <PageHeader
        title="Meal Timings"
        description="Configure daily Breakfast, Lunch, Snacks, and Dinner windows (Asia/Kolkata)."
        actions={
          <Link to="/admin/weekly-menu" className="fv-btn-secondary">
            <CalendarDays className="w-4 h-4 text-[#142D25]" />
            Open Weekly Mess Menu
          </Link>
        }
      />

      {isLoading || !data ? (
        <TableSkeleton rows={4} cols={5} />
      ) : (
        <div className="fv-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6E3DA] flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#E6EFE8] text-[#142D25] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#252B29]">Meal Windows (IST)</h2>
              <p className="text-xs text-[#5C6461]">
                Set start/end times and availability for each daily meal slot
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="fv-table-head">
                <tr>
                  {['Meal', 'Start Time (IST)', 'End Time (IST)', 'Status', 'Action'].map((h, idx) => (
                    <th key={h} className={`px-5 py-3 ${idx === 4 ? 'text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DA]">
                {data.map((item) => (
                  <MealTimingRow key={item.meal_type} item={item} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminMealsPage;
