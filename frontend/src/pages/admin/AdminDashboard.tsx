import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  CalendarClock,
  CheckCircle2,
  ShieldAlert,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import type { AdminDashboardData } from '../../types';

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#151D27',
  borderColor: '#263442',
  borderRadius: '14px',
  color: '#F9FAFB',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
};

const AdminDashboard: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => adminService.getDashboard().then((r) => r.data.data as AdminDashboardData),
    refetchInterval: 15000,
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-[#151D27] border border-[#263442] animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-3xl bg-[#151D27] border border-[#263442] animate-pulse" />
      </div>
    );
  }

  const barData = data.meal_stats.map((m) => ({
    name: m.meal_label,
    Veg: m.veg_collected,
    'Non-Veg': m.non_veg_collected,
    Remaining: m.remaining,
  }));

  const pieData = [
    { name: 'Veg Students', value: data.veg_students, color: '#10B981' },
    { name: 'Non-Veg Students', value: data.non_veg_students, color: '#F43F5E' },
  ];

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Admin Overview</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Real-time hostel meal analytics • {data.date} (Asia/Kolkata)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/admin/weekly-menu"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-950/40 transition-all"
          >
            <UtensilsCrossed className="w-4 h-4" />
            Weekly Mess Menu
          </Link>
          <Link
            to="/admin/meals"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-bold transition-all"
          >
            <CalendarClock className="w-4 h-4 text-[#34D399]" />
            Meal Timings
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label="Active Students"
          value={data.active_students}
          sub={`${data.veg_students} Veg • ${data.non_veg_students} Non-Veg`}
          icon={<Users className="w-5 h-5 text-cyan-400" />}
          bg="bg-cyan-500/15 border border-cyan-500/30"
        />
        <KPICard
          label="Meals Distributed Today"
          value={data.total_distributed_today}
          sub="Across all 4 meal slots"
          icon={<CheckCircle2 className="w-5 h-5 text-[#34D399]" />}
          bg="bg-emerald-500/15 border border-emerald-500/30"
        />
        <KPICard
          label="Active Slot Now"
          value={data.active_meal_type || 'Standby'}
          sub="Auto-controlled by IST"
          icon={<UtensilsCrossed className="w-5 h-5 text-violet-400" />}
          bg="bg-violet-500/15 border border-violet-500/30"
        />
        <KPICard
          label="Rejected Scans Today"
          value={data.rejected_today}
          sub="Blocked duplicates / expired"
          icon={<ShieldAlert className="w-5 h-5 text-[#EF4444]" />}
          bg="bg-red-500/15 border border-red-500/30"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6">
          <h2 className="text-sm font-extrabold text-[#F9FAFB] mb-4">
            Meal Distribution by Slot (Veg vs Non-Veg vs Remaining)
          </h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={barData} barSize={28}>
              <CartesianGrid stroke="#263442" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#9CA3AF', fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#9CA3AF', fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'rgba(27, 38, 51, 0.55)' }}
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={{ color: '#F9FAFB', fontSize: '12px' }}
                labelStyle={{ color: '#34D399', fontWeight: 700, marginBottom: '4px' }}
              />
              <Legend wrapperStyle={{ color: '#9CA3AF', fontSize: '12px' }} />
              <Bar dataKey="Veg" stackId="a" fill="#10B981" radius={[0, 0, 0, 0]} />
              <Bar dataKey="Non-Veg" stackId="a" fill="#F43F5E" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Remaining" fill="#263442" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6">
          <h2 className="text-sm font-extrabold text-[#F9FAFB] mb-4">Student Diet Split</h2>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="46%"
                innerRadius={55}
                outerRadius={85}
                stroke="#151D27"
                strokeWidth={3}
              >
                {pieData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={{ color: '#F9FAFB', fontSize: '12px' }}
              />
              <Legend wrapperStyle={{ color: '#9CA3AF', fontSize: '12px' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-Meal Live Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.meal_stats.map((m) => {
          const theme = mealThemes[m.meal_type];
          return (
            <div
              key={m.meal_type}
              className={`bg-[#151D27] rounded-2xl border p-4 shadow-md space-y-3 transition-colors ${
                m.is_live ? 'border-[#10B981]/60 ring-1 ring-[#10B981]/25' : 'border-[#263442]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className={`w-9 h-9 rounded-xl ${theme.softBg} ${theme.iconColor} flex items-center justify-center`}>
                    <MealIcon mealType={m.meal_type} className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-[#F9FAFB] text-sm">{m.meal_label}</p>
                    <p className="text-[11px] text-[#9CA3AF]">{m.timing_display}</p>
                  </div>
                </div>
                {m.is_live && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] text-[10px] font-bold">
                    LIVE
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#263442] text-center">
                <div>
                  <p className="text-base font-extrabold text-[#F9FAFB]">{m.collected}</p>
                  <p className="text-[10px] text-[#9CA3AF] font-semibold">Served</p>
                </div>
                <div>
                  <p className="text-base font-extrabold text-[#34D399]">{m.veg_collected}</p>
                  <p className="text-[10px] text-[#9CA3AF] font-semibold">Veg</p>
                </div>
                <div>
                  <p className="text-base font-extrabold text-rose-400">{m.non_veg_collected}</p>
                  <p className="text-[10px] text-[#9CA3AF] font-semibold">Non-Veg</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const KPICard: React.FC<{
  label: string;
  value: number | string;
  sub: string;
  icon: React.ReactNode;
  bg: string;
}> = ({ label, value, sub, icon, bg }) => (
  <div className="bg-[#151D27] rounded-2xl border border-[#263442] p-5 shadow-md hover:border-[#10B981]/35 transition-colors">
    <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center mb-3`}>{icon}</div>
    <p className="text-2xl font-extrabold text-[#F9FAFB]">{value}</p>
    <p className="text-xs font-bold text-[#F9FAFB]/90 mt-0.5">{label}</p>
    <p className="text-[11px] text-[#9CA3AF] mt-0.5">{sub}</p>
  </div>
);

export default AdminDashboard;
