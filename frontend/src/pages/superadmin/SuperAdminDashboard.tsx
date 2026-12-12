import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, PauseCircle, ShieldCheck, Users, Utensils } from 'lucide-react';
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
import { CardGridSkeleton, EmptyState, PageHeader, TableSkeleton } from '../../components/ui';
import type { SuperAdminDashboardData } from '../../types';

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#17231E',
  borderColor: '#2B3B32',
  borderRadius: '8px',
  color: '#F2F6F3',
  boxShadow: '0 4px 16px rgba(20, 45, 37, 0.08)',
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
      <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">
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

  const metrics = [
    {
      label: 'Total Caterings',
      value: data.total_caterings,
      sub: `${data.active_caterings} active • ${data.suspended_caterings} suspended`,
      icon: Building2,
      tone: 'bg-[#173D30] text-[#75E0B0]',
    },
    {
      label: 'Total Students',
      value: data.total_students,
      sub: 'Across all catering tenants',
      icon: Users,
      tone: 'bg-[#1D2D25] text-[#F2F6F3]',
    },
    {
      label: 'Food Servers',
      value: data.total_servers,
      sub: 'Active serving counters',
      icon: ShieldCheck,
      tone: 'bg-[#E6AD62]/15 text-[#E6AD62]',
    },
    {
      label: 'Meals Served Today',
      value: data.today_meals_collected,
      sub: 'Platform-wide collections',
      icon: Utensils,
      tone: 'bg-[#173D30] text-[#75E0B0]',
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Platform Overview"
        description="Multi-catering SaaS control center — monitor tenants, enrollment, and daily dining volume."
        actions={
          <Link to="/super-admin/caterings" className="fv-btn-primary">
            <Building2 className="w-4 h-4" />
            Manage Caterings
          </Link>
        }
      />

      {/* Unified Executive Metrics Strip */}
      <section className="fv-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#2B3B32]">
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="p-5 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#A1B0A7]">{m.label}</p>
                <p className="text-2xl font-semibold text-[#F2F6F3] mt-1.5 tabular-nums tracking-tight">
                  {m.value}
                </p>
                <p className="text-xs text-[#A1B0A7]/70 mt-1 truncate">{m.sub}</p>
              </div>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${m.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </section>

      {/* Tenant Capacity Chart */}
      {chartData.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#F2F6F3]">Tenant Distribution</h2>
              <p className="text-xs text-[#A1B0A7]">Students and counter servers per catering code</p>
            </div>
          </div>
          <div className="fv-card p-5 sm:p-6">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={chartData} barSize={28}>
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
                  cursor={{ fill: 'rgba(169, 189, 170, 0.18)' }}
                  contentStyle={CHART_TOOLTIP_STYLE}
                  itemStyle={{ color: '#F2F6F3', fontSize: '12px' }}
                  labelStyle={{ color: '#75E0B0', fontWeight: 600, marginBottom: '4px' }}
                />
                <Legend wrapperStyle={{ color: '#A1B0A7', fontSize: '12px' }} />
                <Bar dataKey="Students" fill="#75E0B0" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Servers" fill="#E6AD62" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Tenant Breakdown Table */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#F2F6F3]">Catering Companies Breakdown</h2>
            <p className="text-xs text-[#A1B0A7]">Active tenant capacity and role distribution</p>
          </div>
          <span className="text-xs font-medium text-[#A1B0A7] tabular-nums">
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
                <tbody className="divide-y divide-[#2B3B32]">
                  {data.caterings.map((cat) => (
                    <tr key={cat.id} className="hover:bg-[#1D2D25]/60 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-xs text-[#75E0B0] font-semibold">
                        {cat.code}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-[#F2F6F3]">{cat.name}</td>
                      <td className="px-5 py-3.5">
                        {cat.is_active && cat.status === 'ACTIVE' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[#173D30] text-[#75E0B0]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-red-500/10 text-red-300 border border-red-500/30">
                            <PauseCircle className="w-3.5 h-3.5" /> Suspended
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[#F2F6F3] font-medium tabular-nums">
                        {cat.admin_count ?? 0}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[#F2F6F3] font-medium tabular-nums">
                        {cat.student_count ?? 0}
                      </td>
                      <td className="px-5 py-3.5 text-right text-[#F2F6F3] font-medium tabular-nums">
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
    </div>
  );
};

export default SuperAdminDashboard;
