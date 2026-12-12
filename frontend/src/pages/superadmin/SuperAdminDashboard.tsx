import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, PauseCircle, ShieldCheck, Users, Utensils } from 'lucide-react';
import { superAdminService } from '../../services';
import { CardGridSkeleton, EmptyState, PageHeader, StatCard, TableSkeleton } from '../../components/ui';
import type { SuperAdminDashboardData } from '../../types';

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
      <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
        Failed to load Super Admin platform overview.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Overview"
        description="Multi-catering SaaS control center — monitor all catering tenants, students, and servers."
        actions={
          <Link to="/super-admin/caterings" className="fv-btn-primary">
            <Building2 className="w-4 h-4" />
            Manage Caterings
          </Link>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
          subtext="Across all caterings"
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
      </div>

      <div className="fv-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E2DC] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#1A1D1B]">Catering Companies Breakdown</h2>
            <p className="text-xs text-[#5A625D] mt-0.5">Active tenant capacity and role distribution</p>
          </div>
          <span className="text-xs font-medium text-[#5A625D] tabular-nums">
            {data.caterings.length} registered
          </span>
        </div>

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
              <tbody className="divide-y divide-[#E4E2DC]">
                {data.caterings.map((cat) => (
                  <tr key={cat.id} className="hover:bg-[#FAFAF7] transition-colors">
                    <td className="px-5 py-3.5 font-mono text-xs text-[#172B25] font-semibold">
                      {cat.code}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-[#1A1D1B]">{cat.name}</td>
                    <td className="px-5 py-3.5">
                      {cat.is_active && cat.status === 'ACTIVE' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[#DCE8DF] text-[#172B25]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                          <PauseCircle className="w-3.5 h-3.5" /> Suspended
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right text-[#1A1D1B] font-medium tabular-nums">
                      {cat.admin_count ?? 0}
                    </td>
                    <td className="px-5 py-3.5 text-right text-[#1A1D1B] font-medium tabular-nums">
                      {cat.student_count ?? 0}
                    </td>
                    <td className="px-5 py-3.5 text-right text-[#1A1D1B] font-medium tabular-nums">
                      {cat.server_count ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperAdminDashboard;
