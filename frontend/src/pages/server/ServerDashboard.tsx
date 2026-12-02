import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { serverService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import {
  CheckCircle2,
  Clock,
  Flame,
  ScanLine,
  Users,
  Utensils,
} from 'lucide-react';
import type { ServerDashboardData } from '../../types';

const ServerDashboard: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['server-dashboard'],
    queryFn: () => serverService.getDashboard().then((r) => r.data.data as ServerDashboardData),
    refetchInterval: 8000,
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-36 rounded-3xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const curr = data.current_session;
  const theme = curr ? mealThemes[curr.meal_type] : null;

  return (
    <div className="space-y-6">
      {/* Live Session Hero Card */}
      <div
        className={`rounded-3xl p-6 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-5 ${
          curr && theme
            ? `bg-gradient-to-br ${theme.gradient}`
            : 'bg-gradient-to-br from-slate-800 to-slate-900'
        }`}
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur text-xs font-bold">
            <span className={`w-2 h-2 rounded-full ${curr ? 'bg-emerald-300 animate-pulse' : 'bg-amber-300'}`} />
            {curr ? 'ACTIVE MEAL SESSION' : 'NO ACTIVE SESSION RIGHT NOW'}
          </div>
          <div className="flex items-center gap-3">
            {curr && <MealIcon mealType={curr.meal_type} className="w-8 h-8 text-white" />}
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold">
                {curr ? curr.meal_label : 'Counter Standby'}
              </h1>
              <p className="text-sm text-white/85 flex items-center gap-1.5 mt-0.5">
                <Clock className="w-4 h-4" />
                {curr
                  ? curr.timing_display
                  : data.next_session
                  ? `Next: ${data.next_session.meal_label} (${data.next_session.timing_display})`
                  : 'All meal sessions for today have concluded'}
              </p>
            </div>
          </div>
        </div>

        <Link
          to="/server/scanner"
          className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white text-slate-900 font-extrabold text-sm shadow-lg hover:bg-slate-50 active:scale-[0.99] transition-all flex-shrink-0"
        >
          <ScanLine className="w-5 h-5 text-blue-600" />
          Launch QR Scanner
        </Link>
      </div>

      {/* Live Counter KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <MetricCard
          label="Eligible Students"
          value={data.total_eligible_students}
          sub={`${data.eligible_veg_students} Veg • ${data.eligible_non_veg_students} Non-Veg`}
          icon={<Users className="w-4 h-4 text-slate-600" />}
          accent="bg-slate-100"
        />
        <MetricCard
          label="Meals Distributed"
          value={data.total_meals_distributed}
          sub={curr ? curr.meal_label : 'Standby'}
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
          accent="bg-emerald-50"
        />
        <MetricCard
          label="Remaining Meals"
          value={data.remaining_meals}
          sub="Expected in current slot"
          icon={<Utensils className="w-4 h-4 text-amber-600" />}
          accent="bg-amber-50"
        />
        <MetricCard
          label="Veg Meals Served"
          value={data.veg_meal_count}
          sub={`of ${data.eligible_veg_students} Veg students`}
          icon={<span className="w-3 h-3 rounded-full bg-emerald-600" />}
          accent="bg-emerald-50"
        />
        <MetricCard
          label="Non-Veg Meals Served"
          value={data.non_veg_meal_count}
          sub={`of ${data.eligible_non_veg_students} Non-Veg`}
          icon={<Flame className="w-4 h-4 text-rose-600" />}
          accent="bg-rose-50"
        />
      </div>

      {/* Current Session Menu Split */}
      {curr && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <FoodCategoryBadge category="VEG" size="sm" />
              <span className="text-xs font-bold text-slate-500">{data.veg_meal_count} served</span>
            </div>
            <p className="text-sm font-medium text-slate-700">{curr.veg_menu || 'Standard Veg Menu'}</p>
          </div>
          <div className="bg-white rounded-2xl border border-rose-200/80 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <FoodCategoryBadge category="NON_VEG" size="sm" />
              <span className="text-xs font-bold text-slate-500">{data.non_veg_meal_count} served</span>
            </div>
            <p className="text-sm font-medium text-slate-700">{curr.non_veg_menu || 'Standard Non-Veg Menu'}</p>
          </div>
        </div>
      )}

      {/* Today's 4-Meal Breakdown + Recent Scans */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900">Today’s Meal Slots</h2>
          <div className="space-y-2.5">
            {data.today_breakdown.map((b) => (
              <div
                key={b.meal_type}
                className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                  b.is_active_now ? 'bg-blue-50/70 border-blue-200' : 'bg-slate-50/70 border-slate-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl ${mealThemes[b.meal_type].softBg} ${mealThemes[b.meal_type].iconColor} flex items-center justify-center`}>
                    <MealIcon mealType={b.meal_type} className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{b.meal_label}</p>
                    <p className="text-[11px] text-slate-500">{b.timing_display}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold text-slate-900">{b.distributed}</p>
                  <p className="text-[10px] font-semibold text-slate-500">
                    {b.veg_count}V / {b.non_veg_count}NV
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">Live Collection Feed</h2>
            <span className="text-xs font-semibold text-slate-400">Auto-updating</span>
          </div>
          {data.recent_collections.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No meals scanned yet today.</div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {data.recent_collections.map((c) => (
                <div key={c.collection_id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-900 truncate">{c.student_name}</p>
                      <FoodCategoryBadge category={c.food_category} size="sm" />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span className="font-mono font-semibold">{c.student_id}</span> • {c.meal_label} • {c.hostel_name}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-400 flex-shrink-0">
                    {new Date(c.collected_at).toLocaleTimeString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Individual Student Statuses for Active Session */}
      {curr && data.student_statuses && data.student_statuses.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">
              {curr.meal_label} — Student-Wise Status
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              {data.total_meals_distributed} Received • {data.remaining_meals} Not Received
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Student ID', 'Name', 'Category', 'Status', 'Collected At'].map((h) => (
                    <th key={h} className="text-left px-5 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.student_statuses.map((st) => {
                  const received = st.collection_status === 'Received';
                  return (
                    <tr key={st.student_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono font-bold text-slate-900">{st.student_id}</td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{st.student_name}</td>
                      <td className="px-5 py-3">
                        <FoodCategoryBadge category={st.food_category} size="sm" />
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                            received
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {st.collection_status}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">
                        {st.collected_at
                          ? new Date(st.collected_at).toLocaleTimeString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const MetricCard: React.FC<{
  label: string;
  value: number;
  sub: string;
  icon: React.ReactNode;
  accent: string;
}> = ({ label, value, sub, icon, accent }) => (
  <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm">
    <div className={`w-8 h-8 rounded-xl ${accent} flex items-center justify-center mb-2.5`}>{icon}</div>
    <p className="text-2xl font-extrabold text-slate-900">{value}</p>
    <p className="text-xs font-bold text-slate-700 mt-0.5">{label}</p>
    <p className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</p>
  </div>
);

export default ServerDashboard;
