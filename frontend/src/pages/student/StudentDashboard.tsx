import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import { MealQRCode } from '../../components/MealQRCode';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  GraduationCap,
  QrCode,
  RefreshCw,
  Sparkles,
  User as UserIcon,
  Utensils,
  X,
  XCircle,
} from 'lucide-react';
import type {
  GeneratedMealQR,
  MealType,
  StudentMealsDashboard,
  StudentTokenItem,
} from '../../types';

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
      className={`inline-flex items-center gap-1.5 font-mono text-sm font-bold px-3 py-1 rounded-full border ${
        expired
          ? 'bg-red-50 text-red-700 border-red-200'
          : 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]'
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
  AVAILABLE: 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]',
  RECEIVED: 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]',
  NOT_AVAILABLE: 'bg-[#FAF9F5] text-[#5F6E68] border-[#E5E7E4]',
  EXPIRED: 'bg-red-50 text-red-700 border-red-200',
  DISABLED: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
};

const StudentDashboard: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeQR, setActiveQR] = useState<GeneratedMealQR | null>(null);
  const [justReceivedMeal, setJustReceivedMeal] = useState<string | null>(null);
  const [qrError, setQrError] = useState('');

  const qrMutation = useMutation({
    mutationFn: (mealType: MealType) =>
      studentService.generateMealQR(mealType).then((r) => r.data.data as GeneratedMealQR),
    onSuccess: (qr) => {
      setQrError('');
      setActiveQR(qr);
      queryClient.invalidateQueries({ queryKey: ['student-tokens'] });
      queryClient.invalidateQueries({ queryKey: ['student-meals-today'] });
    },
    onError: (err: unknown) => {
      const e = err as {
        response?: { data?: { error?: { message?: string }; detail?: { message?: string } | string } };
      };
      const detail = e?.response?.data?.detail;
      setQrError(
        e?.response?.data?.error?.message ||
          (typeof detail === 'string' ? detail : detail?.message) ||
          'Unable to generate Special Dish QR.'
      );
    },
  });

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

  const { data: myTokens = [], refetch: refetchTokens } = useQuery({
    queryKey: ['student-tokens', user?.user_id],
    queryFn: () => studentService.getMyTokens().then((r) => r.data.data as StudentTokenItem[]),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: activeQR ? 3500 : 15000,
  });

  const { data: studentProfile } = useQuery({
    queryKey: ['student-profile', user?.user_id],
    queryFn: () => studentService.getProfile().then((r) => r.data.data as { profile_photo_url?: string | null }),
    enabled: !!user?.user_id,
    staleTime: 30_000,
  });

  // Detect live transition from QR Active -> Received for the logged-in student only
  useEffect(() => {
    if (!activeQR || !data) return;
    if (data.student_id && user?.student_id && data.student_id !== user.student_id) return;
    const card = data.meals.find((m) => m.meal_type === activeQR.meal_type);
    if (card && card.availability === 'RECEIVED' && activeQR.session_date === data.date) {
      if (user?.student_id) {
        sessionStorage.removeItem(qrCacheKey(user.student_id, activeQR.meal_type, activeQR.session_date));
      }
      setJustReceivedMeal(card.meal_label);
      setActiveQR(null);
      return;
    }
    const isExpiredModal =
      (card && card.availability === 'EXPIRED') ||
      new Date(activeQR.expires_at).getTime() <= Date.now();
    if (isExpiredModal) {
      setActiveQR(null);
    }
  }, [data, activeQR, user?.student_id]);

  return (
    <div className="space-y-8">
      {/* Editorial Hospitality Profile Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[#E5E7E4] bg-[#172B25] shadow-[0_8px_24px_rgba(23,43,37,0.08)]">
        <img
          src="/images/dining-banner.jpg"
          alt="Campus dining preparation"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#172B25]/92 via-[#172B25]/78 to-[#172B25]/35" />

        <div className="relative z-10 p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <Link
              to="/student/profile"
              title="Open My Profile"
              className="w-16 h-16 rounded-xl bg-white text-[#173D30] flex items-center justify-center text-xl font-semibold shadow-sm flex-shrink-0 overflow-hidden border-2 border-white/80"
            >
              {studentProfile?.profile_photo_url ? (
                <img
                  src={studentProfile.profile_photo_url}
                  alt={user?.name || 'Student'}
                  className="w-full h-full object-cover"
                />
              ) : (
                user?.name?.[0] || 'S'
              )}
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight font-display">
                  {user?.name}
                </h1>
                {user?.food_category && (
                  <div className="bg-white/95 rounded-lg px-0.5 py-0.5 shadow-sm">
                    <FoodCategoryBadge category={user.food_category} size="sm" variant="light" />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs sm:text-sm text-white/85">
                <span className="font-mono font-medium text-white">ID: {user?.student_id}</span>
                <span className="inline-flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-[#FDE68A]" />
                  {user?.department}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#FDE68A]" />
                  {user?.hostel_name}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
            <Link
              to="/student/profile"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/95 hover:bg-white text-[#172B25] text-xs font-semibold transition-colors shadow-sm"
            >
              <UserIcon className="w-3.5 h-3.5" />
              My Profile
            </Link>
            <Link
              to="/student/weekly-menu"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C47A3A] hover:bg-[#B26B2E] text-white text-xs font-semibold transition-colors shadow-sm"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Weekly Mess Menu
            </Link>
            <button
              onClick={() => {
                refetch();
                refetchTokens();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#173D30] hover:bg-[#1F5140] text-white text-xs font-semibold transition-colors shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Inline Error Banner */}
      {qrError && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-medium ">
          <div className="flex items-center gap-2.5">
            <XCircle className="w-5 h-5 flex-shrink-0" />
            <span>{qrError}</span>
          </div>
          <button onClick={() => setQrError('')} className="p-1 rounded-lg hover:bg-red-500/15">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Celebratory Toast when meal transitions to Received */}
      {justReceivedMeal && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-lg bg-[#E8F3EE] border border-[#C5DFD3] text-[#172B25] shadow-lg ">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#173D30] text-white flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-sm sm:text-base text-[#173D30]">
                {justReceivedMeal} Received Successfully!
              </p>
              <p className="text-xs text-[#5F6E68]">Your meal collection has been verified and recorded.</p>
            </div>
          </div>
          <button onClick={() => setJustReceivedMeal(null)} className="p-1.5 rounded-lg hover:bg-white/10 text-[#5F6E68]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Section Title */}
      <div id="student-today-section" className="flex items-center justify-between scroll-mt-20">
        <div>
          <h2 className="text-lg font-extrabold text-[#172B25]">Today’s Meal Schedule</h2>
        </div>
      </div>

      {/* 4 Meal Cards Grid */}
      {isLoading || !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-60 rounded-xl bg-white border border-[#E5E7E4] animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {data.meals.map((meal) => {
            const theme = mealThemes[meal.meal_type];
            const isAvailable = meal.availability === 'AVAILABLE';
            const isReceived = meal.availability === 'RECEIVED';
            const isExpired = meal.availability === 'EXPIRED';

            return (
              <div
                key={meal.meal_type}
                className={`group relative rounded-xl border transition-all duration-200 overflow-hidden flex flex-col justify-between ${
                  isAvailable
                    ? 'bg-white border-[#1F6E50] shadow-xl shadow-sm ring-2 ring-[#75E0B0]/20 hover:-translate-y-0.5'
                    : isReceived
                    ? 'bg-white border-[#C5DFD3] shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)]'
                    : 'bg-[#FAF9F5] border-[#E5E7E4] opacity-85'
                }`}
              >
                {/* Top accent bar */}
                <div
                  className={`h-1.5 w-full ${
                    isAvailable
                      ? 'bg-[#E8F3EE]'
                      : isReceived
                      ? 'bg-[#E8F3EE]'
                      : `bg-gradient-to-r ${theme.gradient} opacity-45`
                  }`}
                />

                <div className="p-5 sm:p-6 space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-12 h-12 rounded-lg ${
                          isAvailable ? 'bg-[#E8F3EE] text-[#173D30]' : `${theme.softBg} ${theme.iconColor}`
                        } flex items-center justify-center flex-shrink-0`}
                      >
                        <MealIcon mealType={meal.meal_type} className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg font-extrabold text-[#172B25]">{meal.meal_label}</h3>
                        <p className="text-xs font-semibold text-[#5F6E68] flex items-center gap-1 mt-0.5">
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
                      {isAvailable && <span className="w-2 h-2 rounded-full bg-[#34D399] animate-pulse" />}
                      {isReceived && <CheckCircle2 className="w-3.5 h-3.5" />}
                      {meal.status_label}
                    </span>
                  </div>

                  {/* Assigned Menu */}
                  <div className="p-3.5 rounded-lg bg-[#FAF9F5] border border-[#E5E7E4]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#5F6E68] flex items-center gap-1">
                        <Utensils className="w-3 h-3 text-[#173D30]" />
                        {meal.meal_type === 'SNACKS'
                          ? 'Today’s Snacks'
                          : `Today’s ${user?.food_category === 'NON_VEG' ? 'Non-Veg' : 'Veg'} Menu`}
                      </span>
                    </div>
                    <p
                      className={`text-xs sm:text-sm leading-relaxed ${
                        meal.assigned_menu === 'Not scheduled'
                          ? 'italic text-[#5F6E68]/75'
                          : 'font-medium text-[#172B25]'
                      }`}
                    >
                      {meal.assigned_menu || 'Not scheduled'}
                    </p>

                    {meal.special_dish && (
                      <div className="mt-2.5 pt-2 border-t border-[#E5E7E4]/80 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-[#B45309] flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            Special Dish
                          </span>
                          <p className="text-xs font-semibold text-[#172B25] mt-0.5">{meal.special_dish}</p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isExpired
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : (isAvailable || isReceived) && meal.special_dish_available
                              ? 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]'
                              : 'bg-white text-[#5F6E68] border-[#E5E7E4]'
                          }`}
                        >
                          {isExpired
                            ? 'Expired'
                            : isReceived
                            ? 'Received'
                            : isAvailable && meal.special_dish_available
                            ? 'Available'
                            : 'Not Available'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Collection & Timing Status */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-[#5F6E68] font-medium">{meal.next_available_text}</span>
                    <span className="font-semibold text-[#5F6E68]">
                      Status:{' '}
                      <span
                        className={
                          isReceived
                            ? 'text-[#173D30]'
                            : isAvailable
                            ? 'text-[#173D30]'
                            : isExpired
                            ? 'text-red-700'
                            : 'text-[#5F6E68]'
                        }
                      >
                        {isReceived ? 'Received' : meal.active_token ? 'QR Active' : meal.status_label}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Action Button: QR token shown only when meal is Available (never when Expired or before Snacks 4 PM) */}
                <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                  {(() => {
                    const isSnacksQr = meal.meal_type === 'SNACKS';
                    const qrEligible =
                      meal.special_dish_available || (isSnacksQr && meal.assigned_menu !== 'Not scheduled');
                    const nowMs = Date.now();
                    const specialToken = myTokens.find(
                      (t) =>
                        t.meal_date === meal.session_date &&
                        t.meal_type === meal.meal_type &&
                        t.status === 'ACTIVE' &&
                        Boolean(t.special_dish_name) &&
                        new Date(t.expires_at).getTime() > nowMs
                    );
                    if (isReceived) {
                      return (
                        <div className="w-full py-3 rounded-lg bg-[#E8F3EE] border border-[#C5DFD3] text-[#173D30] font-bold text-sm flex items-center justify-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          {meal.meal_label} Received
                        </div>
                      );
                    }
                    if (!qrEligible) {
                      return (
                        <div className="w-full py-3.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 bg-[#FAF9F5] border border-[#E5E7E4] text-[#5F6E68]/70">
                          <QrCode className="w-4 h-4" />
                          No Special Dish QR (Regular menu only)
                        </div>
                      );
                    }
                    if (isExpired) {
                      return (
                        <div className="w-full py-3.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 bg-red-50 border border-red-200 text-red-700">
                          <XCircle className="w-4 h-4" />
                          {isSnacksQr ? 'Snacks QR Expired' : 'QR Expired'}
                        </div>
                      );
                    }
                    if (isAvailable && qrEligible && specialToken && specialToken.qr_image && specialToken.raw_token) {
                      return (
                        <button
                          onClick={() =>
                            setActiveQR({
                              token_id: specialToken.token_id,
                              raw_token: specialToken.raw_token!,
                              qr_image: specialToken.qr_image!,
                              meal_type: specialToken.meal_type,
                              meal_label: specialToken.meal_label,
                              food_category: specialToken.food_category,
                              session_date: specialToken.meal_date,
                              timing_display: specialToken.timing_display,
                              expires_at: specialToken.expires_at,
                              generated_at: specialToken.generated_at,
                            })
                          }
                          className="w-full py-3.5 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition-all bg-[#173D30] hover:bg-[#1F5140] text-white shadow-lg shadow-sm active:scale-[0.99]"
                        >
                          <QrCode className="w-4 h-4" />
                          View {isSnacksQr ? 'Snacks' : 'Special Dish'} QR ({specialToken.special_dish_name})
                        </button>
                      );
                    }
                    if (isAvailable && qrEligible && meal.can_generate_qr) {
                      return (
                        <button
                          onClick={() => qrMutation.mutate(meal.meal_type)}
                          disabled={qrMutation.isPending}
                          className="w-full py-3.5 rounded-lg font-bold text-sm flex items-center justify-center gap-2 transition-all bg-[#173D30] hover:bg-[#1F5140] text-white shadow-lg shadow-sm active:scale-[0.99] disabled:opacity-60"
                        >
                          <QrCode className="w-4 h-4" />
                          {qrMutation.isPending
                            ? 'Generating QR...'
                            : `Generate ${isSnacksQr ? 'Snacks' : 'Special Dish'} QR (${
                                isSnacksQr ? meal.assigned_menu : meal.special_dish
                              })`}
                        </button>
                      );
                    }
                    if (isSnacksQr && qrEligible) {
                      return (
                        <div className="w-full py-3.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 bg-[#FAF9F5] border border-[#E5E7E4] text-[#5F6E68]/85">
                          <Clock className="w-4 h-4" />
                          Snacks QR Available at 4:00 PM
                        </div>
                      );
                    }
                    if (qrEligible) {
                      return (
                        <div className="w-full py-3.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 bg-[#FAF9F5] border border-[#E5E7E4] text-[#5F6E68]/85">
                          <QrCode className="w-4 h-4" />
                          Special Dish QR available during {meal.timing_display}
                        </div>
                      );
                    }
                    return (
                      <div className="w-full py-3.5 rounded-lg font-bold text-xs flex items-center justify-center gap-2 bg-[#FAF9F5] border border-[#E5E7E4] text-[#5F6E68]/65">
                        <QrCode className="w-4 h-4" />
                        No Special Dish QR (Regular menu only)
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Digital Meal Pass QR Modal */}
      {activeQR && (
        <div
          className="fixed inset-0 z-50 bg-[#172B25]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setActiveQR(null)}
        >
          <div
            className="w-full max-w-sm bg-white border border-[#E5E7E4] rounded-xl shadow-2xl overflow-hidden "
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#10B981] to-teal-600 p-5 text-slate-950 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-950/15 flex items-center justify-center">
                  <MealIcon mealType={activeQR.meal_type} className="w-5 h-5 text-slate-950" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-950/75 uppercase tracking-wider">Fastavel Meal Pass</p>
                  <h3 className="text-lg font-extrabold">{activeQR.meal_label} QR Code</h3>
                </div>
              </div>
              <button
                onClick={() => setActiveQR(null)}
                className="p-1.5 rounded-xl bg-slate-950/15 hover:bg-slate-950/25 transition-colors"
                aria-label="Close QR Modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* QR Body (high-contrast white square directly behind QR image for reliable scanning) */}
            <div className="p-6 text-center space-y-4">
              <div className="flex items-center justify-between">
                <FoodCategoryBadge category={activeQR.food_category} size="md" />
                <CountdownBadge expiresAt={activeQR.expires_at} />
              </div>

              <MealQRCode
                qrImage={activeQR.qr_image}
                mealLabel={activeQR.meal_label}
                photoUrl={activeQR.profile_photo_url ?? studentProfile?.profile_photo_url}
                studentName={user?.name}
              />

              <div className="bg-[#FAF9F5] rounded-lg p-3.5 text-left border border-[#E5E7E4] space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#5F6E68]">Student</span>
                  <span className="font-bold text-[#172B25]">
                    {user?.name} ({user?.student_id})
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#5F6E68]">Valid Slot</span>
                  <span className="font-semibold text-[#173D30]">{activeQR.timing_display}</span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs text-[#173D30] font-semibold">
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                Present this QR at the food counter — updates live on scan
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentDashboard;
