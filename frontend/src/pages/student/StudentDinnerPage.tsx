import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { studentService } from '../../services';
import { CheckCircle2, Clock, QrCode, RefreshCw, Utensils, XCircle } from 'lucide-react';
import type { TodayDinnerStatus } from '../../types';

function formatTime(isoStr: string) {
  return new Date(isoStr).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function Countdown({ expiresAt }: { expiresAt: string }) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [secondsLeft]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const expired = secondsLeft === 0;

  return (
    <div className={`text-center font-mono text-2xl font-bold ${expired ? 'text-red-500' : 'text-slate-700'}`}>
      {expired ? 'EXPIRED' : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
    </div>
  );
}

const StudentDinnerPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['student-dinner-today'],
    queryFn: () => studentService.getTodayDinner().then((r) => r.data.data as TodayDinnerStatus),
    refetchInterval: 30000,
  });

  const generateMutation = useMutation({
    mutationFn: () => studentService.generateToken().then((r) => r.data.data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['student-dinner-today'] }),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-green-600" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 rounded-2xl border border-red-200 text-red-700">
        Failed to load dinner status. Please refresh.
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Today's Dinner</h1>
        {data.session && (
          <p className="text-slate-500 mt-1">
            {new Date(data.session.session_date).toLocaleDateString('en-IN', {
              weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
            })}
            &nbsp;•&nbsp;{data.session.start_time} – {data.session.end_time}
          </p>
        )}
      </div>

      {/* No Session */}
      {!data.session && (
        <div className="bg-slate-100 rounded-2xl p-8 text-center">
          <Utensils className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <p className="font-semibold text-slate-600">No Dinner Session Today</p>
          <p className="text-slate-400 text-sm mt-1">Check back later or contact admin.</p>
        </div>
      )}

      {/* Already Served */}
      {data.reason === 'ALREADY_SERVED' && data.serving && (
        <div className="bg-green-50 border border-green-200 rounded-2xl p-8 text-center">
          <CheckCircle2 className="w-12 h-12 text-green-600 mx-auto mb-3" />
          <p className="text-xl font-bold text-green-700">Dinner Received ✓</p>
          <p className="text-green-600 mt-1">Served at {formatTime(data.serving.served_at)}</p>
        </div>
      )}

      {/* Eligible - Show Generate or Active QR */}
      {data.eligible && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {data.active_token ? (
            <div className="p-6 text-center space-y-4">
              <div className="flex items-center justify-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                <span className="text-sm font-semibold text-green-600 uppercase tracking-wide">QR Active</span>
              </div>

              {/* Show QR from generate mutation if available */}
              {generateMutation.data?.qr_image && (
                <img
                  src={generateMutation.data.qr_image}
                  alt="Dinner QR Code"
                  className="w-48 h-48 mx-auto rounded-xl border-4 border-white shadow-md"
                />
              )}

              <div>
                <p className="text-slate-500 text-sm mb-1">Expires in</p>
                <Countdown expiresAt={data.active_token.expires_at} />
                <p className="text-slate-400 text-xs mt-1">Show this QR to the mess server</p>
              </div>

              <button
                onClick={() => generateMutation.mutate()}
                disabled={generateMutation.isPending}
                className="flex items-center gap-2 mx-auto px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-medium transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Regenerate QR
              </button>
            </div>
          ) : (
            <div className="p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-green-50 flex items-center justify-center mx-auto">
                <QrCode className="w-8 h-8 text-green-600" />
              </div>
              <div>
                <p className="text-lg font-semibold text-slate-800">You're Eligible</p>
                <p className="text-slate-500 text-sm mt-1">Generate your dinner QR token to receive your meal.</p>
              </div>

              {generateMutation.isError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-left">
                  <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                  <p className="text-red-600 text-sm">
                    {(generateMutation.error as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ||
                      'Failed to generate token.'}
                  </p>
                </div>
              )}

              <button
                onClick={() => generateMutation.mutate()}
                disabled={generateMutation.isPending}
                className="w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white font-semibold transition-colors"
              >
                {generateMutation.isPending ? (
                  <span className="flex items-center justify-center gap-2">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                    Generating...
                  </span>
                ) : (
                  'Generate Dinner QR'
                )}
              </button>
            </div>
          )}

          {/* Show newly generated QR if fresh */}
          {generateMutation.isSuccess && generateMutation.data?.qr_image && !data.active_token && (
            <div className="border-t border-slate-100 p-6 text-center space-y-4">
              <p className="text-sm font-semibold text-green-600">QR Generated! Show to mess server:</p>
              <img
                src={generateMutation.data.qr_image}
                alt="Dinner QR Code"
                className="w-48 h-48 mx-auto rounded-xl border-4 border-white shadow-md"
              />
              <Countdown expiresAt={generateMutation.data.expires_at} />
            </div>
          )}
        </div>
      )}

      {/* Status badge */}
      {data.session && (
        <div className={`flex items-center gap-3 p-4 rounded-xl border text-sm font-medium ${
          data.reason === 'ALREADY_SERVED'
            ? 'bg-green-50 border-green-200 text-green-700'
            : data.eligible
            ? 'bg-blue-50 border-blue-200 text-blue-700'
            : 'bg-slate-50 border-slate-200 text-slate-600'
        }`}>
          {data.reason === 'ALREADY_SERVED' ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <Clock className="w-4 h-4" />
          )}
          {data.message}
        </div>
      )}
    </div>
  );
};

export default StudentDinnerPage;
