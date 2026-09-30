import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { serverService } from '../../services';
import { CheckCircle2, Clock, Scan, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

const ServerDashboard: React.FC = () => {
  const { user } = useAuth();
  const { data: dashData, isLoading } = useQuery({
    queryKey: ['server-dashboard'],
    queryFn: () => serverService.getDashboard().then((r) => r.data.data),
    refetchInterval: 30000,
  });
  const { data: recentData } = useQuery({
    queryKey: ['server-recent'],
    queryFn: () => serverService.getRecentServings().then((r) => r.data.data as Array<Record<string, string>>),
    refetchInterval: 15000,
  });

  const dash = dashData as Record<string, unknown> | undefined;
  const session = dash?.session as Record<string, string> | null | undefined;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Server Dashboard</h1>
        <p className="text-slate-500 mt-1">Welcome, {user?.name}</p>
      </div>

      {/* Today Session */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex items-center gap-2 mb-3">
          <Clock className="w-4 h-4 text-slate-400" />
          <span className="font-semibold text-slate-700 text-sm">Today's Session</span>
        </div>
        {isLoading ? (
          <div className="animate-pulse h-8 bg-slate-100 rounded w-1/2" />
        ) : session ? (
          <div>
            <p className="text-slate-700">
              <span className="font-bold">{session.meal_type}</span> — {session.session_date}
            </p>
            <p className="text-slate-500 text-sm">{session.start_time} – {session.end_time}</p>
          </div>
        ) : (
          <p className="text-slate-500 text-sm">No active dinner session today</p>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 text-center">
          <p className="text-3xl font-bold text-green-600">{String(dash?.total_served_today ?? '—')}</p>
          <p className="text-slate-500 text-sm mt-1 flex items-center justify-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Served Today
          </p>
        </div>
        <Link
          to="/server/scanner"
          className="bg-blue-600 hover:bg-blue-700 rounded-2xl p-5 text-center flex flex-col items-center justify-center gap-2 transition-colors"
        >
          <Scan className="w-7 h-7 text-white" />
          <span className="text-white font-semibold text-sm">Open Scanner</span>
        </Link>
      </div>

      {/* Recent Servings */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
        <div className="p-5 border-b border-slate-100 flex items-center gap-2">
          <Users className="w-4 h-4 text-slate-400" />
          <span className="font-semibold text-slate-700 text-sm">Recent Servings</span>
        </div>
        {!recentData || recentData.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">No servings yet today</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentData.slice(0, 10).map((s) => (
              <div key={s.serving_id} className="px-5 py-3 flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-800 text-sm">{s.student_name}</p>
                  <p className="text-slate-500 text-xs">{s.student_id} · {s.hostel}</p>
                </div>
                <span className="text-xs text-slate-400">
                  {new Date(s.served_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ServerDashboard;
