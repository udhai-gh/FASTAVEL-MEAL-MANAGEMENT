import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import {
  BarChart,
  Bar,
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
            <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-3xl bg-white border border-slate-200 animate-pulse" />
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
    { name: 'Veg Students', value: data.veg_students, color: '#10b981' },
    { name: 'Non-Veg Students', value: data.non_veg_students, color: '#f43f5e' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Admin Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time hostel meal analytics • {data.date} (Asia/Kolkata)
          </p>
        </div>
        <Link
          to="/admin/meals"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors self-start sm:self-auto"
        >
          <CalendarClock className="w-4 h-4" />
          Configure Meal Timings & Menus
        </Link>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          label="Active Students"
          value={data.active_students}
          sub={`${data.veg_students} Veg • ${data.non_veg_students} Non-Veg`}
          icon={<Users className="w-5 h-5 text-blue-600" />}
          bg="bg-blue-50"
        />
        <KPICard
          label="Meals Distributed Today"
          value={data.total_distributed_today}
          sub="Across all 4 meal slots"
          icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
          bg="bg-emerald-50"
        />
        <KPICard
          label="Active Slot Now"
          value={data.active_meal_type || 'Standby'}
          sub="Auto-controlled by IST"
          icon={<UtensilsCrossed className="w-5 h-5 text-violet-600" />}
          bg="bg-violet-50"
        />
        <KPICard
          label="Rejected Scans Today"
          value={data.rejected_today}
          sub="Blocked duplicates / expired"
          icon={<ShieldAlert className="w-5 h-5 text-rose-600" />}
          bg="bg-rose-50"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
          <h2 className="text-sm font-extrabold text-slate-900 mb-4">
            Meal Distribution by Slot (Veg vs Non-Veg vs Remaining)
          </h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={barData} barSize={28}>
              <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="Veg" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
              <Bar dataKey="Non-Veg" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Remaining" fill="#e2e8f0" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
          <h2 className="text-sm font-extrabold text-slate-900 mb-4">Student Diet Split</h2>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="46%" innerRadius={55} outerRadius={85}>
                {pieData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-Meal Live Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.meal_stats.map((m) => {
          const theme = mealThemes[m.meal_type];
          return (
            <div key={m.meal_type} className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className={`w-9 h-9 rounded-xl ${theme.softBg} ${theme.iconColor} flex items-center justify-center`}>
                    <MealIcon mealType={m.meal_type} className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 text-sm">{m.meal_label}</p>
                    <p className="text-[11px] text-slate-500">{m.timing_display}</p>
                  </div>
                </div>
                {m.is_live && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                    LIVE
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                <div>
                  <p className="text-base font-extrabold text-slate-900">{m.collected}</p>
                  <p className="text-[10px] text-slate-400 font-semibold">Served</p>
                </div>
                <div>
                  <p className="text-base font-extrabold text-emerald-600">{m.veg_collected}</p>
                  <p className="text-[10px] text-slate-400 font-semibold">Veg</p>
                </div>
                <div>
                  <p className="text-base font-extrabold text-rose-600">{m.non_veg_collected}</p>
                  <p className="text-[10px] text-slate-400 font-semibold">Non-Veg</p>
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
  <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
    <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center mb-3`}>{icon}</div>
    <p className="text-2xl font-extrabold text-slate-900">{value}</p>
    <p className="text-xs font-bold text-slate-700 mt-0.5">{label}</p>
    <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>
  </div>
);

export default AdminDashboard;
