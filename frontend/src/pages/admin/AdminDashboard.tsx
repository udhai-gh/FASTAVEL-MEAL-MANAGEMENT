import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { CardGridSkeleton, PageHeader, StatCard } from '../../components/ui';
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
  backgroundColor: '#FFFFFF',
  borderColor: '#E4E2DC',
  borderRadius: '8px',
  color: '#1A1D1B',
  boxShadow: '0 4px 12px rgba(23, 43, 37, 0.08)',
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
        <PageHeader
          title="Catering Overview"
          description="Real-time hostel meal analytics (Asia/Kolkata)"
        />
        <CardGridSkeleton count={4} />
        <div className="fv-card p-6 h-72 fv-skeleton" />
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
    { name: 'Veg Students', value: data.veg_students, color: '#172B25' },
    { name: 'Non-Veg Students', value: data.non_veg_students, color: '#C47A52' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catering Overview"
        description={`Real-time meal analytics for ${data.date} (Asia/Kolkata)`}
        actions={
          <>
            <Link to="/admin/meals" className="fv-btn-secondary">
              <CalendarClock className="w-4 h-4 text-[#172B25]" />
              Meal Timings
            </Link>
            <Link to="/admin/weekly-menu" className="fv-btn-primary">
              <UtensilsCrossed className="w-4 h-4" />
              Weekly Mess Menu
            </Link>
          </>
        }
      />

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Active Students"
          value={data.active_students}
          subtext={`${data.veg_students} Veg • ${data.non_veg_students} Non-Veg`}
          icon={<Users className="w-4 h-4" />}
          tone="forest"
        />
        <StatCard
          label="Meals Distributed Today"
          value={data.total_distributed_today}
          subtext="Across all 4 meal slots"
          icon={<CheckCircle2 className="w-4 h-4" />}
          tone="forest"
        />
        <StatCard
          label="Active Slot Now"
          value={data.active_meal_type || 'Standby'}
          subtext="Auto-controlled by IST"
          icon={<UtensilsCrossed className="w-4 h-4" />}
          tone="neutral"
        />
        <StatCard
          label="Rejected Scans Today"
          value={data.rejected_today}
          subtext="Blocked duplicates / expired"
          icon={<ShieldAlert className="w-4 h-4" />}
          tone="terracotta"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 fv-card p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[#1A1D1B] mb-4">
            Meal Distribution by Slot (Veg vs Non-Veg vs Remaining)
          </h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={barData} barSize={28}>
              <CartesianGrid stroke="#E4E2DC" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: '#5A625D', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#5A625D', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(220, 232, 223, 0.35)' }}
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={{ color: '#1A1D1B', fontSize: '12px' }}
                labelStyle={{ color: '#172B25', fontWeight: 600, marginBottom: '4px' }}
              />
              <Legend wrapperStyle={{ color: '#5A625D', fontSize: '12px' }} />
              <Bar dataKey="Veg" stackId="a" fill="#172B25" radius={[0, 0, 0, 0]} />
              <Bar dataKey="Non-Veg" stackId="a" fill="#C47A52" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Remaining" fill="#DCE8DF" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="fv-card p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-[#1A1D1B] mb-4">Student Diet Split</h2>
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
                stroke="#FFFFFF"
                strokeWidth={3}
              >
                {pieData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={{ color: '#1A1D1B', fontSize: '12px' }}
              />
              <Legend wrapperStyle={{ color: '#5A625D', fontSize: '12px' }} />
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
              className={`fv-card p-4 space-y-3 ${
                m.is_live ? 'border-[#172B25] ring-1 ring-[#172B25]/15' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-lg ${theme.softBg} ${theme.iconColor} flex items-center justify-center`}
                  >
                    <MealIcon mealType={m.meal_type} className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-semibold text-[#1A1D1B] text-sm">{m.meal_label}</p>
                    <p className="text-[11px] text-[#5A625D]">{m.timing_display}</p>
                  </div>
                </div>
                {m.is_live && (
                  <span className="px-2 py-0.5 rounded bg-[#DCE8DF] text-[#172B25] text-[10px] font-semibold">
                    LIVE
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E4E2DC] text-center">
                <div>
                  <p className="text-base font-semibold text-[#1A1D1B] tabular-nums">{m.collected}</p>
                  <p className="text-[11px] text-[#5A625D]">Served</p>
                </div>
                <div>
                  <p className="text-base font-semibold text-[#172B25] tabular-nums">
                    {m.veg_collected}
                  </p>
                  <p className="text-[11px] text-[#5A625D]">Veg</p>
                </div>
                <div>
                  <p className="text-base font-semibold text-[#9A5533] tabular-nums">
                    {m.non_veg_collected}
                  </p>
                  <p className="text-[11px] text-[#5A625D]">Non-Veg</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default AdminDashboard;
