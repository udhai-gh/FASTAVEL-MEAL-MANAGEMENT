import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../../services';
import {
  CheckCircle2,
  Users,
  Utensils,
  XCircle,
  Calendar,
  BarChart3,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

const StatCard: React.FC<{ label: string; value: number | string; icon: React.ReactNode; color: string }> = ({
  label, value, icon, color,
}) => (
  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${color}`}>
      {icon}
    </div>
    <p className="text-2xl font-bold text-slate-900">{value}</p>
    <p className="text-slate-500 text-sm mt-0.5">{label}</p>
  </div>
);

const AdminDashboard: React.FC = () => {
  const { data: dashRaw, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => adminService.getDashboard().then((r) => r.data.data),
    refetchInterval: 30000,
  });

  const dash = dashRaw as Record<string, number> | undefined;

  const pieData = dash
    ? [
        { name: 'Served', value: dash.served_today || 0, color: '#22c55e' },
        { name: 'Remaining', value: dash.remaining_today || 0, color: '#e2e8f0' },
      ]
    : [];

  const barData = dash
    ? [
        { name: 'Eligible', count: dash.eligible_today || 0 },
        { name: 'Served', count: dash.served_today || 0 },
        { name: 'Remaining', count: dash.remaining_today || 0 },
        { name: 'Rejected', count: dash.rejected_attempts || 0 },
      ]
    : [];

  if (isLoading) {
    return (
      <div className="animate-pulse space-y-6">
        <div className="h-8 bg-slate-100 rounded w-1/3" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 bg-slate-100 rounded-2xl" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard</h1>
        <p className="text-slate-500 mt-1">Real-time dinner statistics</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Active Students"
          value={dash?.total_active_students ?? '—'}
          icon={<Users className="w-5 h-5 text-blue-600" />}
          color="bg-blue-50"
        />
        <StatCard
          label="Served Today"
          value={dash?.served_today ?? '—'}
          icon={<CheckCircle2 className="w-5 h-5 text-green-600" />}
          color="bg-green-50"
        />
        <StatCard
          label="Remaining"
          value={dash?.remaining_today ?? '—'}
          icon={<Utensils className="w-5 h-5 text-orange-600" />}
          color="bg-orange-50"
        />
        <StatCard
          label="Rejected Attempts"
          value={dash?.rejected_attempts ?? '—'}
          icon={<XCircle className="w-5 h-5 text-red-600" />}
          color="bg-red-50"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Bar Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-slate-400" />
            <h3 className="font-semibold text-slate-700 text-sm">Today's Summary</h3>
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={barData} barSize={32}>
              <XAxis dataKey="name" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip />
              <Bar dataKey="count" fill="#22c55e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Pie Chart */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="w-4 h-4 text-slate-400" />
            <h3 className="font-semibold text-slate-700 text-sm">Served vs Remaining</h3>
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80}>
                {pieData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Food Demand Insight */}
      {dash && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
          <p className="font-semibold text-amber-800 text-sm">📊 Food Demand Estimate</p>
          <p className="text-amber-700 text-sm mt-1">
            Out of <strong>{dash.eligible_today}</strong> eligible students,{' '}
            <strong>{dash.served_today}</strong> have been served.{' '}
            Approximately <strong>{dash.remaining_today}</strong> more are expected.
          </p>
          <p className="text-amber-600 text-xs mt-2">
            Note: This is an estimate based on active student count. Actual attendance may vary.
          </p>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;
