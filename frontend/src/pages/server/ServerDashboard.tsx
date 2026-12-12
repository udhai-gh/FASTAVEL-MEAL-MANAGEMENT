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
        <div className="h-36 rounded-xl bg-[#17231E] border border-[#2B3B32] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-28 rounded-lg bg-[#17231E] border border-[#2B3B32] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const curr = data.current_session;

  return (
    <div className="space-y-6 ">
      {/* Live Session Hero Card */}
      <div
        className={`rounded-xl p-6 border shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-5 ${
          curr
            ? 'bg-[#17231E] border-[#75E0B0]/50 shadow-sm'
            : 'bg-[#17231E] border-[#2B3B32]'
        }`}
      >
        <div className="space-y-2">
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-bold ${
              curr
                ? 'bg-[#173D30] border-[#75E0B0]/35 text-[#75E0B0]'
                : 'bg-[#1D2D25] border-[#2B3B32] text-[#E6AD62]'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${curr ? 'bg-[#34D399] animate-pulse' : 'bg-[#F59E0B]'}`} />
            {curr ? 'ACTIVE MEAL SESSION' : 'NO ACTIVE SESSION RIGHT NOW'}
          </div>
          <div className="flex items-center gap-3">
            {curr && (
              <div className="w-11 h-11 rounded-lg bg-[#173D30] border border-[#75E0B0]/35 flex items-center justify-center">
                <MealIcon mealType={curr.meal_type} className="w-6 h-6 text-[#75E0B0]" />
              </div>
            )}
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F2F6F3]">
                {curr ? curr.meal_label : 'Counter Standby'}
              </h1>
              <p className="text-sm text-[#A1B0A7] flex items-center gap-1.5 mt-0.5">
                <Clock className="w-4 h-4 text-[#75E0B0]" />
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
          className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg bg-[#75E0B0] hover:bg-[#8CE6BD] text-[#0B120F] font-extrabold text-sm shadow-lg shadow-sm active:scale-[0.99] transition-all flex-shrink-0"
        >
          <ScanLine className="w-5 h-5" />
          Launch QR Scanner
        </Link>
      </div>

      {/* Live Counter KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <MetricCard
          label="Eligible Students"
          value={data.total_eligible_students}
          sub={`${data.eligible_veg_students} Veg • ${data.eligible_non_veg_students} Non-Veg`}
          icon={<Users className="w-4 h-4 text-[#A1B0A7]" />}
          accent="bg-[#1D2D25] border border-[#2B3B32]"
        />
        <MetricCard
          label="Meals Distributed"
          value={data.total_meals_distributed}
          sub={curr ? curr.meal_label : 'Standby'}
          icon={<CheckCircle2 className="w-4 h-4 text-[#75E0B0]" />}
          accent="bg-[#173D30] border border-[#75E0B0]/35"
        />
        <MetricCard
          label="Remaining Meals"
          value={data.remaining_meals}
          sub="Expected in current slot"
          icon={<Utensils className="w-4 h-4 text-[#E6AD62]" />}
          accent="bg-[#E6AD62]/15 border border-[#E6AD62]/35"
        />
        <MetricCard
          label="Veg Meals Served"
          value={data.veg_meal_count}
          sub={`of ${data.eligible_veg_students} Veg students`}
          icon={<span className="w-3 h-3 rounded-full bg-[#34D399]" />}
          accent="bg-[#173D30] border border-[#75E0B0]/35"
        />
        <MetricCard
          label="Non-Veg Meals Served"
          value={data.non_veg_meal_count}
          sub={`of ${data.eligible_non_veg_students} Non-Veg`}
          icon={<Flame className="w-4 h-4 text-[#E6AD62]" />}
          accent="bg-[#E6AD62]/15 border border-[#E6AD62]/35"
        />
      </div>

      {/* Current Session Menu Split */}
      {curr && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#17231E] rounded-lg border border-[#75E0B0]/35 p-4 shadow-md">
            <div className="flex items-center justify-between mb-2">
              <FoodCategoryBadge category="VEG" size="sm" />
              <span className="text-xs font-bold text-[#A1B0A7]">{data.veg_meal_count} served</span>
            </div>
            <p className="text-sm font-medium text-[#F2F6F3]">{curr.veg_menu || 'Standard Veg Menu'}</p>
          </div>
          <div className="bg-[#17231E] rounded-lg border border-[#E6AD62]/35 p-4 shadow-md">
            <div className="flex items-center justify-between mb-2">
              <FoodCategoryBadge category="NON_VEG" size="sm" />
              <span className="text-xs font-bold text-[#A1B0A7]">{data.non_veg_meal_count} served</span>
            </div>
            <p className="text-sm font-medium text-[#F2F6F3]">{curr.non_veg_menu || 'Standard Non-Veg Menu'}</p>
          </div>
        </div>
      )}

      {/* Today's 4-Meal Breakdown + Recent Scans */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 bg-[#17231E] rounded-xl border border-[#2B3B32] shadow-lg p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-[#F2F6F3]">Today’s Meal Slots</h2>
          <div className="space-y-2.5">
            {data.today_breakdown.map((b) => (
              <div
                key={b.meal_type}
                className={`p-3.5 rounded-lg border flex items-center justify-between transition-colors ${
                  b.is_active_now
                    ? 'bg-[#173D30]/60 border-[#75E0B0]/50'
                    : 'bg-[#1D2D25]/60 border-[#2B3B32]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl ${mealThemes[b.meal_type].softBg} ${mealThemes[b.meal_type].iconColor} flex items-center justify-center`}>
                    <MealIcon mealType={b.meal_type} className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#F2F6F3]">{b.meal_label}</p>
                    <p className="text-[11px] text-[#A1B0A7]">{b.timing_display}</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-extrabold text-[#F2F6F3]">{b.distributed}</p>
                  <p className="text-[10px] font-semibold text-[#A1B0A7]">
                    {b.veg_count}V / {b.non_veg_count}NV
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 bg-[#17231E] rounded-xl border border-[#2B3B32] shadow-lg overflow-hidden">
          <div className="p-5 border-b border-[#2B3B32] flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#F2F6F3]">Live Collection Feed</h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#75E0B0]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] animate-pulse" />
              Auto-updating
            </span>
          </div>
          {data.recent_collections.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#A1B0A7]">No meals scanned yet today.</div>
          ) : (
            <div className="divide-y divide-[#2B3B32] max-h-96 overflow-y-auto">
              {data.recent_collections.map((c) => (
                <div key={c.collection_id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#1D2D25]/60 transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-[#F2F6F3] truncate">{c.student_name}</p>
                      <FoodCategoryBadge category={c.food_category} size="sm" />
                    </div>
                    <p className="text-xs text-[#A1B0A7] mt-0.5">
                      <span className="font-mono font-semibold text-[#F2F6F3]/80">{c.student_id}</span> • {c.meal_label} • {c.hostel_name}
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#A1B0A7] flex-shrink-0">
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
        <div className="bg-[#17231E] rounded-xl border border-[#2B3B32] shadow-lg overflow-hidden">
          <div className="p-5 border-b border-[#2B3B32] flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-extrabold text-[#F2F6F3]">
              {curr.meal_label} — Student-Wise Status
            </h2>
            <span className="text-xs font-semibold text-[#A1B0A7]">
              <span className="text-[#75E0B0]">{data.total_meals_distributed} Received</span> •{' '}
              <span>{data.remaining_meals} Not Received</span>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#1D2D25]/60 border-b border-[#2B3B32]">
                  {['Student ID', 'Name', 'Category', 'Status', 'Collected At'].map((h) => (
                    <th key={h} className="text-left px-5 py-3 text-[11px] font-bold text-[#A1B0A7] uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B3B32]">
                {data.student_statuses.map((st) => {
                  const received = st.collection_status === 'Received';
                  return (
                    <tr key={st.student_id} className="hover:bg-[#1D2D25]/60 transition-colors">
                      <td className="px-5 py-3 font-mono font-bold text-[#F2F6F3]">{st.student_id}</td>
                      <td className="px-5 py-3 font-semibold text-[#F2F6F3]">{st.student_name}</td>
                      <td className="px-5 py-3">
                        <FoodCategoryBadge category={st.food_category} size="sm" />
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                            received
                              ? 'bg-[#173D30] text-[#75E0B0] border-[#75E0B0]/35'
                              : 'bg-[#1D2D25] text-[#A1B0A7] border-[#2B3B32]'
                          }`}
                        >
                          {st.collection_status}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-[#A1B0A7]">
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
  <div className="bg-[#17231E] rounded-lg border border-[#2B3B32] p-4 shadow-md hover:border-[#10B981]/35 transition-colors">
    <div className={`w-8 h-8 rounded-xl ${accent} flex items-center justify-center mb-2.5`}>{icon}</div>
    <p className="text-2xl font-extrabold text-[#F2F6F3]">{value}</p>
    <p className="text-xs font-bold text-[#F2F6F3] mt-0.5">{label}</p>
    <p className="text-[11px] text-[#A1B0A7] mt-0.5 truncate">{sub}</p>
  </div>
);

export default ServerDashboard;
