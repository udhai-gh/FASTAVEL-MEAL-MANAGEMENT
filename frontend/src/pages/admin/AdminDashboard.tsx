import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { CardGridSkeleton, PageHeader } from '../../components/ui';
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
  backgroundColor: '#17231E',
  borderColor: '#2B3B32',
  borderRadius: '8px',
  color: '#F2F6F3',
  boxShadow: '0 4px 16px rgba(20, 45, 37, 0.08)',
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
    { name: 'Veg Students', value: data.veg_students, color: '#75E0B0' },
    { name: 'Non-Veg Students', value: data.non_veg_students, color: '#E6AD62' },
  ];

  const kpis = [
    {
      label: 'Active Students',
      value: data.active_students,
      sub: `${data.veg_students} Veg • ${data.non_veg_students} Non-Veg`,
      icon: Users,
      tone: 'bg-[#173D30] text-[#75E0B0]',
    },
    {
      label: 'Meals Distributed Today',
      value: data.total_distributed_today,
      sub: 'Across all 4 meal slots',
      icon: CheckCircle2,
      tone: 'bg-[#173D30] text-[#75E0B0]',
    },
    {
      label: 'Active Slot Now',
      value: data.active_meal_type || 'Standby',
      sub: 'Auto-controlled by IST',
      icon: UtensilsCrossed,
      tone: 'bg-[#1D2D25] text-[#F2F6F3]',
    },
    {
      label: 'Rejected Scans Today',
      value: data.rejected_today,
      sub: 'Blocked duplicates / expired',
      icon: ShieldAlert,
      tone: 'bg-[#E6AD62]/15 text-[#E6AD62]',
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Catering Overview"
        description={`Real-time meal analytics for ${data.date} (Asia/Kolkata)`}
        actions={
          <>
            <Link to="/admin/meals" className="fv-btn-secondary">
              <CalendarClock className="w-4 h-4 text-[#75E0B0]" />
              Meal Timings
            </Link>
            <Link to="/admin/weekly-menu" className="fv-btn-primary">
              <UtensilsCrossed className="w-4 h-4" />
              Weekly Mess Menu
            </Link>
          </>
        }
      />

      {/* Unified KPI Strip */}
      <section className="fv-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#2B3B32]">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="p-5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#A1B0A7]">{k.label}</p>
                <p className="text-2xl font-semibold text-[#F2F6F3] mt-1.5 tabular-nums tracking-tight">
                  {k.value}
                </p>
                <p className="text-xs text-[#A1B0A7]/70 mt-1 truncate">{k.sub}</p>
              </div>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${k.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </section>

      {/* Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 fv-card p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#F2F6F3]">
              Meal Distribution by Slot
            </h2>
            <p className="text-xs text-[#A1B0A7]">Veg, Non-Veg, and remaining capacity</p>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={barData} barSize={28}>
              <CartesianGrid stroke="#2B3B32" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fill: '#A1B0A7', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#A1B0A7', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(169, 189, 170, 0.2)' }}
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={{ color: '#F2F6F3', fontSize: '12px' }}
                labelStyle={{ color: '#75E0B0', fontWeight: 600, marginBottom: '4px' }}
              />
              <Legend wrapperStyle={{ color: '#A1B0A7', fontSize: '12px' }} />
              <Bar dataKey="Veg" stackId="a" fill="#75E0B0" radius={[0, 0, 0, 0]} />
              <Bar dataKey="Non-Veg" stackId="a" fill="#E6AD62" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Remaining" fill="#2B3B32" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="fv-card p-5 sm:p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#F2F6F3]">Student Diet Split</h2>
            <p className="text-xs text-[#A1B0A7]">Enrolled preference ratio</p>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="46%"
                innerRadius={56}
                outerRadius={86}
                stroke="#17231E"
                strokeWidth={3}
              >
                {pieData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={{ color: '#F2F6F3', fontSize: '12px' }}
              />
              <Legend wrapperStyle={{ color: '#A1B0A7', fontSize: '12px' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Per-Meal Live Status Section */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F2F6F3]">Today’s Meal Slots</h2>
          <p className="text-xs text-[#A1B0A7]">Live serving progress across each scheduled meal window</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {data.meal_stats.map((m) => {
            const theme = mealThemes[m.meal_type];
            return (
              <div
                key={m.meal_type}
                className={`fv-card p-4 space-y-3 ${
                  m.is_live ? 'border-[#75E0B0]/50 ring-1 ring-[#75E0B0]/20' : ''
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
                      <p className="font-semibold text-[#F2F6F3] text-sm">{m.meal_label}</p>
                      <p className="text-[11px] text-[#A1B0A7]">{m.timing_display}</p>
                    </div>
                  </div>
                  {m.is_live && (
                    <span className="px-2 py-0.5 rounded bg-[#173D30] text-[#75E0B0] text-[10px] font-semibold">
                      LIVE
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#2B3B32] text-center">
                  <div>
                    <p className="text-base font-semibold text-[#F2F6F3] tabular-nums">{m.collected}</p>
                    <p className="text-[11px] text-[#A1B0A7]">Served</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[#75E0B0] tabular-nums">
                      {m.veg_collected}
                    </p>
                    <p className="text-[11px] text-[#A1B0A7]">Veg</p>
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[#E6AD62] tabular-nums">
                      {m.non_veg_collected}
                    </p>
                    <p className="text-[11px] text-[#A1B0A7]">Non-Veg</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default AdminDashboard;
