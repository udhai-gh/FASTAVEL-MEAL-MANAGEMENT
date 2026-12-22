import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { adminService } from '../../services';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import {
  CardGridSkeleton,
  PageHeader,
  StaggerGroup,
  StaggerItem,
  StatCard,
} from '../../components/ui';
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
  ClipboardList,
  ShieldAlert,
  UserPlus,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import type { AdminDashboardData } from '../../types';

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: '#E5E7E4',
  borderRadius: '10px',
  color: '#172B25',
  boxShadow: '0 8px 24px rgba(23, 43, 37, 0.08)',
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
    { name: 'Veg Students', value: data.veg_students, color: '#173D30' },
    { name: 'Non-Veg Students', value: data.non_veg_students, color: '#C47A3A' },
  ];

  return (
    <StaggerGroup className="space-y-7">
      <StaggerItem>
        <PageHeader
          title="Catering Overview"
          description={`Real-time meal analytics for ${data.date} (Asia/Kolkata)`}
          actions={
            <>
              <Link to="/admin/registrations" className="fv-btn-secondary">
                <UserPlus className="w-4 h-4 text-[#1F6E50]" />
                Approvals
              </Link>
              <Link to="/admin/meals" className="fv-btn-secondary">
                <CalendarClock className="w-4 h-4 text-[#1F6E50]" />
                Meal Timings
              </Link>
              <Link to="/admin/weekly-menu" className="fv-btn-primary">
                <UtensilsCrossed className="w-4 h-4" />
                Weekly Mess Menu
              </Link>
            </>
          }
        />
      </StaggerItem>

      {/* Operational KPI Cards */}
      <StaggerItem>
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
        </section>
      </StaggerItem>

      {/* Analytics Row */}
      <StaggerItem>
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 fv-card p-5 sm:p-6">
            <div className="flex items-baseline justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#172B25]">Meal Distribution by Slot</h2>
                <p className="text-xs text-[#5F6E68]">Veg, Non-Veg, and remaining capacity</p>
              </div>
              <Link
                to="/admin/collections"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#173D30] hover:underline"
              >
                <ClipboardList className="w-3.5 h-3.5" /> View Reports
              </Link>
            </div>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={barData} barSize={28}>
                <CartesianGrid stroke="#E5E7E4" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#5F6E68', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#5F6E68', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(23, 61, 48, 0.05)' }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  itemStyle={{ color: '#172B25', fontSize: '12px' }}
                  labelStyle={{ color: '#173D30', fontWeight: 600, marginBottom: '4px' }}
                />
                <Legend wrapperStyle={{ color: '#5F6E68', fontSize: '12px' }} />
                <Bar dataKey="Veg" stackId="a" fill="#173D30" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Non-Veg" stackId="a" fill="#C47A3A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Remaining" fill="#E5E7E4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="fv-card p-5 sm:p-6">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-[#172B25]">Student Diet Split</h2>
              <p className="text-xs text-[#5F6E68]">Enrolled preference ratio</p>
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
                  stroke="#FFFFFF"
                  strokeWidth={3}
                >
                  {pieData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  itemStyle={{ color: '#172B25', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ color: '#5F6E68', fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
      </StaggerItem>

      {/* Per-Meal Live Status Section */}
      <StaggerItem>
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#172B25]">Today’s Meal Slots</h2>
            <p className="text-xs text-[#5F6E68]">Live serving progress across each scheduled meal window</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.meal_stats.map((m) => {
              const theme = mealThemes[m.meal_type];
              return (
                <div
                  key={m.meal_type}
                  className={`fv-card p-4 space-y-3 ${
                    m.is_live ? 'border-[#1F6E50] ring-2 ring-[#1F6E50]/15' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-lg ${theme.softBg} ${theme.iconColor} border ${theme.border} flex items-center justify-center`}
                      >
                        <MealIcon mealType={m.meal_type} className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-semibold text-[#172B25] text-sm">{m.meal_label}</p>
                        <p className="text-[11px] text-[#5F6E68]">{m.timing_display}</p>
                      </div>
                    </div>
                    {m.is_live && (
                      <span className="px-2 py-0.5 rounded-full bg-[#E8F3EE] border border-[#C5DFD3] text-[#173D30] text-[10px] font-bold">
                        LIVE
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#E5E7E4] text-center">
                    <div>
                      <p className="text-base font-bold text-[#172B25] tabular-nums">{m.collected}</p>
                      <p className="text-[11px] text-[#5F6E68]">Served</p>
                    </div>
                    <div>
                      <p className="text-base font-bold text-[#173D30] tabular-nums">
                        {m.veg_collected}
                      </p>
                      <p className="text-[11px] text-[#5F6E68]">Veg</p>
                    </div>
                    <div>
                      <p className="text-base font-bold text-[#C47A3A] tabular-nums">
                        {m.non_veg_collected}
                      </p>
                      <p className="text-[11px] text-[#5F6E68]">Non-Veg</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </StaggerItem>
    </StaggerGroup>
  );
};

export default AdminDashboard;
