import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, PauseCircle, ShieldCheck, Users, Utensils } from 'lucide-react';
import { superAdminService } from '../../services';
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
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-[#151D27] border border-[#263442]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-[#151D27] border border-[#263442]" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-300">
        Failed to load Super Admin platform overview.
      </div>
    );
  }

  const statCards = [
    {
      label: 'Total Caterings',
      value: data.total_caterings,
      sub: `${data.active_caterings} active • ${data.suspended_caterings} suspended`,
      icon: Building2,
      color: 'text-emerald-400',
    },
    {
      label: 'Total Students',
      value: data.total_students,
      sub: 'Across all caterings',
      icon: Users,
      color: 'text-sky-400',
    },
    {
      label: 'Food Servers',
      value: data.total_servers,
      sub: 'Active serving counters',
      icon: ShieldCheck,
      color: 'text-amber-400',
    },
    {
      label: 'Meals Served Today',
      value: data.today_meals_collected,
      sub: 'Platform-wide collections',
      icon: Utensils,
      color: 'text-emerald-300',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB] tracking-tight">Platform Overview</h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Multi-catering SaaS control center — monitor all catering tenants, students, and servers.
          </p>
        </div>
        <Link
          to="/super-admin/caterings"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 font-bold text-sm hover:opacity-95 transition"
        >
          <Building2 className="w-4 h-4" />
          Manage Caterings
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="p-5 rounded-2xl bg-[#151D27] border border-[#263442] flex items-start justify-between"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">{card.label}</p>
                <p className="text-3xl font-extrabold text-[#F9FAFB] mt-2">{card.value}</p>
                <p className="text-xs text-[#9CA3AF] mt-1">{card.sub}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#1B2633] border border-[#263442]">
                <Icon className={`w-5 h-5 ${card.color}`} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl bg-[#151D27] border border-[#263442] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#263442] flex items-center justify-between">
          <h2 className="text-base font-bold text-[#F9FAFB]">Catering Companies Breakdown</h2>
          <span className="text-xs text-[#9CA3AF]">{data.caterings.length} registered</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#111820] text-[#9CA3AF] text-xs uppercase">
              <tr>
                <th className="px-6 py-3">Code</th>
                <th className="px-6 py-3">Catering Name</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Admins</th>
                <th className="px-6 py-3 text-right">Students</th>
                <th className="px-6 py-3 text-right">Servers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263442]">
              {data.caterings.map((cat) => (
                <tr key={cat.id} className="hover:bg-[#1B2633]/50">
                  <td className="px-6 py-3.5 font-mono text-xs text-[#34D399] font-semibold">{cat.code}</td>
                  <td className="px-6 py-3.5 font-semibold text-[#F9FAFB]">{cat.name}</td>
                  <td className="px-6 py-3.5">
                    {cat.is_active && cat.status === 'ACTIVE' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        <CheckCircle2 className="w-3.5 h-3.5" /> ACTIVE
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-500/15 text-red-300 border border-red-500/30">
                        <PauseCircle className="w-3.5 h-3.5" /> SUSPENDED
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-right text-[#F9FAFB] font-medium">{cat.admin_count ?? 0}</td>
                  <td className="px-6 py-3.5 text-right text-[#F9FAFB] font-medium">{cat.student_count ?? 0}</td>
                  <td className="px-6 py-3.5 text-right text-[#F9FAFB] font-medium">{cat.server_count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SuperAdminDashboard;
