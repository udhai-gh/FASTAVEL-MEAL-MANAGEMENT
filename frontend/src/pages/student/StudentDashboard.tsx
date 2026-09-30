import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { CheckCircle2, Clock, QrCode, Utensils } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { TodayDinnerStatus } from '../../types';

const StudentDashboard: React.FC = () => {
  const { user } = useAuth();
  const { data: dinnerData } = useQuery({
    queryKey: ['student-dinner-today'],
    queryFn: () => studentService.getTodayDinner().then((r) => r.data.data as TodayDinnerStatus),
    refetchInterval: 60000,
  });

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{greeting}, {user?.name?.split(' ')[0]}!</h1>
        <p className="text-slate-500 mt-1">
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
      </div>

      {/* Dinner Status Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center">
            <Utensils className="w-5 h-5 text-green-600" />
          </div>
          <h2 className="text-lg font-semibold text-slate-800">Tonight's Dinner</h2>
        </div>

        {!dinnerData ? (
          <div className="animate-pulse space-y-3">
            <div className="h-4 bg-slate-100 rounded w-1/2" />
            <div className="h-4 bg-slate-100 rounded w-1/3" />
          </div>
        ) : !dinnerData.session ? (
          <div className="text-center py-6">
            <p className="text-slate-500 font-medium">No dinner session configured today</p>
          </div>
        ) : dinnerData.reason === 'ALREADY_SERVED' ? (
          <div className="flex flex-col items-center gap-3 py-4">
            <CheckCircle2 className="w-12 h-12 text-green-500" />
            <p className="text-lg font-bold text-green-700">Dinner Received ✓</p>
            {dinnerData.serving && (
              <p className="text-slate-500 text-sm">
                Served at {new Date(dinnerData.serving.served_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-green-500" />
              <span className="text-sm font-semibold text-green-600 uppercase tracking-wide">Eligible</span>
            </div>
            <p className="text-slate-600 text-sm">
              Dinner Time: <span className="font-medium">{dinnerData.session.start_time} – {dinnerData.session.end_time}</span>
            </p>
            <Link
              to="/student/dinner"
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold transition-colors"
            >
              <QrCode className="w-5 h-5" />
              Generate Dinner QR
            </Link>
          </div>
        )}
      </div>

      {/* Quick Links */}
      <div className="grid grid-cols-2 gap-4">
        <Link
          to="/student/history"
          className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-sm transition-shadow"
        >
          <Clock className="w-6 h-6 text-slate-400 mb-2" />
          <p className="font-semibold text-slate-800 text-sm">Dinner History</p>
          <p className="text-slate-500 text-xs mt-0.5">View past meals</p>
        </Link>
        <Link
          to="/student/profile"
          className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-sm transition-shadow"
        >
          <div className="w-6 h-6 rounded-full bg-green-100 flex items-center justify-center mb-2">
            <span className="text-xs font-bold text-green-700">{user?.name?.[0] || 'S'}</span>
          </div>
          <p className="font-semibold text-slate-800 text-sm">My Profile</p>
          <p className="text-slate-500 text-xs mt-0.5">Room & hostel details</p>
        </Link>
      </div>
    </div>
  );
};

export default StudentDashboard;
