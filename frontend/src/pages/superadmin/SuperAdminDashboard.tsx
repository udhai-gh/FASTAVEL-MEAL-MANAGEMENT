import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  PauseCircle,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  Utensils,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { superAdminService } from '../../services';
import {
  CardGridSkeleton,
  EmptyState,
  PageHeader,
  StaggerGroup,
  StaggerItem,
  StatCard,
  TableSkeleton,
} from '../../components/ui';
import type { SuperAdminDashboardData } from '../../types';

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: '#E5E7E4',
  borderRadius: '10px',
  color: '#172B25',
  boxShadow: '0 8px 24px rgba(23, 43, 37, 0.08)',
};

const SuperAdminDashboard: React.FC = () => {
  const { data, isLoading, isError } = useQuery<SuperAdminDashboardData>({
    queryKey: ['super-admin-dashboard'],
    queryFn: async () => {
      const res = await superAdminService.getDashboard();
      return res.data.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Platform Overview"
          description="Monitor catering tenants, student enrollment, and daily meal collections."
        />
        <CardGridSkeleton count={4} />
        <TableSkeleton rows={4} cols={6} />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
        Failed to load Super Admin platform overview.
      </div>
    );
  }

  const chartData = data.caterings.map((c) => ({
    name: c.code,
    Students: c.student_count ?? 0,
    Servers: c.server_count ?? 0,
    Admins: c.admin_count ?? 0,
  }));

  return (
    <StaggerGroup className="space-y-7">
      <StaggerItem>
        <PageHeader
          title="Platform Overview"
          description="Multi-catering SaaS control center — monitor tenants, enrollment, and daily dining volume."
          actions={
            <>
              <Link to="/super-admin/audits" className="fv-btn-secondary">
                <ShieldAlert className="w-4 h-4 text-[#C47A3A]" />
                Audit Logs
              </Link>
              <Link to="/super-admin/caterings" className="fv-btn-primary">
                <Building2 className="w-4 h-4" />
                Manage Caterings
              </Link>
            </>
          }
        />
      </StaggerItem>

      {/* Bento KPI Grid */}
      <StaggerItem>
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Caterings"
            value={data.total_caterings}
            subtext={`${data.active_caterings} active • ${data.suspended_caterings} suspended`}
            icon={<Building2 className="w-4 h-4" />}
            tone="forest"
          />
          <StatCard
            label="Total Students"
            value={data.total_students}
            subtext="Across all catering tenants"
            icon={<Users className="w-4 h-4" />}
            tone="neutral"
          />
          <StatCard
            label="Food Servers"
            value={data.total_servers}
            subtext="Active serving counters"
            icon={<ShieldCheck className="w-4 h-4" />}
            tone="terracotta"
          />
          <StatCard
            label="Meals Served Today"
            value={data.today_meals_collected}
            subtext="Platform-wide collections"
            icon={<Utensils className="w-4 h-4" />}
            tone="forest"
          />
        </section>
      </StaggerItem>

      {/* Bento Split: Chart + Platform Quick Actions */}
      <StaggerItem>
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 fv-card p-5 sm:p-6">
            <div className="flex items-baseline justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#172B25]">Tenant Distribution</h2>
                <p className="text-xs text-[#5F6E68]">Students and counter servers per catering code</p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6E50] bg-[#E8F3EE] px-2.5 py-1 rounded-full">
                <Activity className="w-3.5 h-3.5" /> Live Capacity
              </span>
            </div>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={chartData} barSize={28}>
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
                  <Bar dataKey="Students" fill="#173D30" radius={[5, 5, 0, 0]} />
                  <Bar dataKey="Servers" fill="#C47A3A" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyState
                icon={<Building2 className="w-5 h-5" />}
                title="No tenant data yet"
                description="Add a catering company to view enrollment distribution."
              />
            )}
          </div>

          <div className="fv-card p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div>
              <h2 className="text-sm font-semibold text-[#172B25]">Platform Controls</h2>
              <p className="text-xs text-[#5F6E68] mt-0.5">Quick governance &amp; tenant shortcuts</p>

              <div className="mt-4 space-y-2.5">
                <Link
                  to="/super-admin/caterings"
                  className="flex items-center justify-between p-3 rounded-xl border border-[#E5E7E4] bg-[#FAF9F5] hover:border-[#C5DFD3] hover:bg-[#E8F3EE]/50 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <Building2 className="w-4 h-4 text-[#173D30]" />
                    <span className="text-xs font-semibold text-[#172B25]">Onboard &amp; Manage Caterings</span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#5F6E68]" />
                </Link>
                <Link
                  to="/super-admin/audits"
                  className="flex items-center justify-between p-3 rounded-xl border border-[#E5E7E4] bg-[#FAF9F5] hover:border-[#C5DFD3] hover:bg-[#E8F3EE]/50 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-[#C47A3A]" />
                    <span className="text-xs font-semibold text-[#172B25]">Inspect Platform Audit Logs</span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#5F6E68]" />
                </Link>
                <Link
                  to="/super-admin/settings"
                  className="flex items-center justify-between p-3 rounded-xl border border-[#E5E7E4] bg-[#FAF9F5] hover:border-[#C5DFD3] hover:bg-[#E8F3EE]/50 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <Settings className="w-4 h-4 text-[#5F6E68]" />
                    <span className="text-xs font-semibold text-[#172B25]">Global Platform Settings</span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#5F6E68]" />
                </Link>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#E8F3EE] border border-[#C5DFD3]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1F6E50]">
                Tenant Health
              </p>
              <p className="text-sm font-bold text-[#173D30] mt-1">
                {data.active_caterings} / {data.total_caterings} Active Tenants
              </p>
              <p className="text-xs text-[#5F6E68] mt-0.5">
                Strict data isolation enforced per catering ID.
              </p>
            </div>
          </div>
        </section>
      </StaggerItem>

      {/* Tenant Breakdown Table */}
      <StaggerItem>
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#172B25]">Catering Companies Breakdown</h2>
              <p className="text-xs text-[#5F6E68]">Active tenant capacity and role distribution</p>
            </div>
            <span className="text-xs font-medium text-[#5F6E68] tabular-nums">
              {data.caterings.length} registered
            </span>
          </div>

          <div className="fv-card overflow-hidden">
            {data.caterings.length === 0 ? (
              <EmptyState
                icon={<Building2 className="w-5 h-5" />}
                title="No catering companies registered"
                description="Create your first catering tenant to start onboarding students and servers."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="fv-table-head">
                    <tr>
                      <th className="px-5 py-3">Code</th>
                      <th className="px-5 py-3">Catering Name</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Admins</th>
                      <th className="px-5 py-3 text-right">Students</th>
                      <th className="px-5 py-3 text-right">Servers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7E4]">
                    {data.caterings.map((cat) => (
                      <tr key={cat.id} className="hover:bg-[#FAF9F5] transition-colors">
                        <td className="px-5 py-3.5 font-mono text-xs text-[#173D30] font-semibold">
                          {cat.code}
                        </td>
                        <td className="px-5 py-3.5 font-medium text-[#172B25]">{cat.name}</td>
                        <td className="px-5 py-3.5">
                          {cat.is_active && cat.status === 'ACTIVE' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3]">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#1F6E50]" /> Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                              <PauseCircle className="w-3.5 h-3.5" /> Suspended
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#172B25] font-medium tabular-nums">
                          {cat.admin_count ?? 0}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#172B25] font-medium tabular-nums">
                          {cat.student_count ?? 0}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#172B25] font-medium tabular-nums">
                          {cat.server_count ?? 0}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </StaggerItem>
    </StaggerGroup>
  );
};

export default SuperAdminDashboard;
