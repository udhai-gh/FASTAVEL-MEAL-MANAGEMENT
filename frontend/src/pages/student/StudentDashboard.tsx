import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import {
  Building2,
  CheckCircle2,
  Clock,
  GraduationCap,
  QrCode,
  RefreshCw,
  Sparkles,
  Utensils,
  X,
  XCircle,
} from 'lucide-react';
import type { GeneratedMealQR, MealType, StudentMealCard, StudentMealsDashboard } from '../../types';

function qrCacheKey(studentId: string, mealType: MealType, sessionDate: string) {
  return `fastavel_qr_${studentId}_${mealType}_${sessionDate}`;
}

function CountdownBadge({ expiresAt }: { expiresAt: string }) {
  const [sec, setSec] = useState(() =>
    Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    setSec(Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
    const id = setInterval(() => {
      setSec(Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  const expired = sec <= 0;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-sm font-bold px-3 py-1 rounded-full ${
        expired ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
      }`}
    >
      <Clock className="w-3.5 h-3.5" />
      {expired
        ? 'EXPIRED'
        : hrs > 0
        ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
    </span>
  );
}

const availabilityBadgeStyle: Record<string, string> = {
  AVAILABLE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  RECEIVED: 'bg-teal-100 text-teal-800 border-teal-200',
  NOT_AVAILABLE: 'bg-slate-100 text-slate-600 border-slate-200',
  EXPIRED: 'bg-rose-50 text-rose-600 border-rose-200',
  DISABLED: 'bg-amber-50 text-amber-700 border-amber-200',
};

const StudentDashboard: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeQR, setActiveQR] = useState<GeneratedMealQR | null>(null);
  const [justReceivedMeal, setJustReceivedMeal] = useState<string | null>(null);
  const [qrError, setQrError] = useState('');

  // Reset local modal/banner state whenever the logged-in student changes
  useEffect(() => {
    setActiveQR(null);
    setJustReceivedMeal(null);
    setQrError('');
  }, [user?.user_id]);

  // Poll every 3.5 seconds when QR modal is open so logged-in student sees instant "Received" feedback
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['student-meals-today', user?.user_id],
    queryFn: () => studentService.getTodayMeals().then((r) => r.data.data as StudentMealsDashboard),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: activeQR ? 3500 : 15000,
  });

  // Detect live transition from QR Active -> Received for the logged-in student only
  useEffect(() => {
    if (!activeQR || !data) return;
    if (data.student_id && user?.student_id && data.student_id !== user.student_id) return;
    const card = data.meals.find((m) => m.meal_type === activeQR.meal_type);
    if (card && card.availability === 'RECEIVED') {
      if (user?.student_id) {
        sessionStorage.removeItem(qrCacheKey(user.student_id, activeQR.meal_type, activeQR.session_date));
      }
      setJustReceivedMeal(card.meal_label);
      setActiveQR(null);
    }
  }, [data, activeQR, user?.student_id]);

  const generateMutation = useMutation({
    mutationFn: (mealType: MealType) =>
      studentService.generateMealQR(mealType).then((r) => r.data.data as GeneratedMealQR),
    onSuccess: (qrData) => {
      setQrError('');
      setActiveQR(qrData);
      if (user?.student_id) {
        sessionStorage.setItem(
          qrCacheKey(user.student_id, qrData.meal_type, qrData.session_date),
          JSON.stringify(qrData)
        );
      }
      queryClient.invalidateQueries({ queryKey: ['student-meals-today', user?.user_id] });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setQrError(e?.response?.data?.error?.message || 'Unable to generate QR code right now.');
    },
  });

  const handleOpenOrGenerateQR = (card: StudentMealCard) => {
    setQrError('');
    if (user?.student_id && card.active_token) {
      const cached = sessionStorage.getItem(
        qrCacheKey(user.student_id, card.meal_type, card.session_date)
      );
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as GeneratedMealQR;
          if (parsed.token_id === card.active_token.token_id) {
            setActiveQR(parsed);
            return;
          }
        } catch {
          // regenerate cleanly
        }
      }
    }
    generateMutation.mutate(card.meal_type);
  };

  return (
    <div className="space-y-6">
      {/* Student Profile Banner */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center text-xl font-extrabold shadow-md shadow-emerald-600/20 flex-shrink-0">
              {user?.name?.[0] || 'S'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{user?.name}</h1>
                {user?.food_category && <FoodCategoryBadge category={user.food_category} size="md" />}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs sm:text-sm text-slate-500">
                <span className="font-mono font-semibold text-slate-700">ID: {user?.student_id}</span>
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                  {user?.department}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  {user?.hostel_name}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() => refetch()}
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Status
          </button>
        </div>
      </div>

      {/* Inline Error Banner */}
      {qrError && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium animate-pop-in">
          <div className="flex items-center gap-2.5">
            <XCircle className="w-5 h-5 flex-shrink-0" />
            <span>{qrError}</span>
          </div>
          <button onClick={() => setQrError('')} className="p-1 rounded-lg hover:bg-rose-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Celebratory Toast when meal transitions to Received */}
      {justReceivedMeal && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 shadow-sm animate-success-bounce">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-sm sm:text-base">{justReceivedMeal} Received Successfully!</p>
              <p className="text-xs text-emerald-700">Your meal collection has been verified and recorded.</p>
            </div>
          </div>
          <button onClick={() => setJustReceivedMeal(null)} className="p-1.5 rounded-lg hover:bg-emerald-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Section Title */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">Today’s Meal Schedule</h2>
          <p className="text-xs text-slate-500">
            Independent one-time QR passes enabled only during assigned Asia/Kolkata timings
          </p>
        </div>
      </div>

      {/* 4 Meal Cards Grid */}
      {isLoading || !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-60 rounded-3xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {data.meals.map((meal) => {
            const theme = mealThemes[meal.meal_type];
            const isAvailable = meal.availability === 'AVAILABLE';
            const isReceived = meal.availability === 'RECEIVED';

            return (
              <div
                key={meal.meal_type}
                className={`group relative bg-white rounded-3xl border transition-all duration-200 overflow-hidden flex flex-col justify-between ${
                  isAvailable
                    ? `${theme.border} shadow-md ring-4 ${theme.accentRing}`
                    : isReceived
                    ? 'border-teal-200 shadow-sm'
                    : 'border-slate-200/80 shadow-sm opacity-90'
                }`}
              >
                {/* Top accent bar */}
                <div className={`h-1.5 w-full bg-gradient-to-r ${theme.gradient}`} />

                <div className="p-5 sm:p-6 space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className={`w-12 h-12 rounded-2xl ${theme.softBg} ${theme.iconColor} flex items-center justify-center flex-shrink-0`}>
                        <MealIcon mealType={meal.meal_type} className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg font-extrabold text-slate-900">{meal.meal_label}</h3>
                        <p className="text-xs font-semibold text-slate-500 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3.5 h-3.5" />
                          {meal.timing_display}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-xs font-bold px-3 py-1 rounded-full border flex items-center gap-1.5 ${
                        availabilityBadgeStyle[meal.availability]
                      }`}
                    >
                      {isAvailable && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
                      {isReceived && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {meal.status_label}
                    </span>
                  </div>

                  {/* Assigned Menu */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Utensils className="w-3 h-3" />
                        Today’s {user?.food_category === 'NON_VEG' ? 'Non-Veg' : 'Veg'} Menu
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-slate-700 leading-relaxed">
                      {meal.assigned_menu || 'Standard hostel meal menu'}
                    </p>
                  </div>

                  {/* Collection & Timing Status */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-500 font-medium">{meal.next_available_text}</span>
                    <span className="font-semibold text-slate-700">
                      Status:{' '}
                      <span className={isReceived ? 'text-teal-700' : isAvailable ? 'text-emerald-700' : 'text-slate-500'}>
                        {isReceived ? 'Received' : meal.active_token ? 'QR Active' : meal.status_label}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Action Button */}
                <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                  {isReceived ? (
                    <div className="w-full py-3 rounded-2xl bg-teal-50 border border-teal-200 text-teal-800 font-bold text-sm flex items-center justify-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-teal-600" />
                      {meal.meal_label} Received
                    </div>
                  ) : (
                    <button
                      onClick={() => handleOpenOrGenerateQR(meal)}
                      disabled={!meal.can_generate_qr || generateMutation.isPending}
                      className={`w-full py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                        meal.can_generate_qr
                          ? `bg-gradient-to-r ${theme.gradient} text-white shadow-lg hover:brightness-105 active:scale-[0.99]`
                          : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <QrCode className="w-4 h-4" />
                      {meal.can_generate_qr
                        ? meal.active_token
                          ? 'View / Generate QR Code'
                          : 'Generate QR Code'
                        : meal.availability === 'EXPIRED'
                        ? 'Expired'
                        : meal.next_available_text}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Digital Meal Pass QR Modal */}
      {activeQR && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveQR(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className={`bg-gradient-to-r ${mealThemes[activeQR.meal_type].gradient} p-5 text-white flex items-center justify-between`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center">
                  <MealIcon mealType={activeQR.meal_type} className="w-5 h-5 text-white" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-white/80 uppercase tracking-wider">Fastavel Meal Pass</p>
                  <h3 className="text-lg font-extrabold">{activeQR.meal_label} QR Code</h3>
                </div>
              </div>
              <button
                onClick={() => setActiveQR(null)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition-colors"
                aria-label="Close QR Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* QR Body */}
            <div className="p-6 text-center space-y-4">
              <div className="flex items-center justify-between">
                <FoodCategoryBadge category={activeQR.food_category} size="md" />
                <CountdownBadge expiresAt={activeQR.expires_at} />
              </div>

              <div className="p-4 rounded-3xl bg-white border-2 border-slate-100 shadow-inner inline-block">
                <img
                  src={activeQR.qr_image}
                  alt={`${activeQR.meal_label} QR Code`}
                  className="w-56 h-56 mx-auto rounded-xl"
                />
              </div>

              <div className="bg-slate-50 rounded-2xl p-3.5 text-left border border-slate-100 space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Student</span>
                  <span className="font-bold text-slate-900">{user?.name} ({user?.student_id})</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Valid Slot</span>
                  <span className="font-semibold text-slate-700">{activeQR.timing_display}</span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs text-emerald-700 font-semibold">
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                Present this QR at the food counter — updates live on scan
              </div>

              <button
                onClick={() => generateMutation.mutate(activeQR.meal_type)}
                disabled={generateMutation.isPending}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generateMutation.isPending ? 'animate-spin' : ''}`} />
                Regenerate Fresh QR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentDashboard;
