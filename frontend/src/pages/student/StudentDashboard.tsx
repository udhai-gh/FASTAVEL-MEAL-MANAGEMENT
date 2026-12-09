import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { MealIcon, mealThemes } from '../../components/MealIcon';
import {
  Building2,
  CalendarDays,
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
import type {
  GeneratedMealQR,
  MealType,
  StudentMealCard,
  StudentMealsDashboard,
  StudentSavedMenusResponse,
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
          ? 'bg-red-500/15 text-red-400 border-red-500/35'
          : 'bg-emerald-500/15 text-[#34D399] border-emerald-500/35'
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
  AVAILABLE: 'bg-emerald-500/15 text-[#34D399] border-emerald-500/40',
  RECEIVED: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40',
  NOT_AVAILABLE: 'bg-[#1B2633] text-[#9CA3AF] border-[#263442]',
  EXPIRED: 'bg-red-500/10 text-red-400 border-red-500/30',
  DISABLED: 'bg-amber-500/15 text-[#F59E0B] border-amber-500/35',
};

const StudentDashboard: React.FC = () => {
  const { user } = useAuth();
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

  const { data: myTokens = [], refetch: refetchTokens } = useQuery({
    queryKey: ['student-tokens', user?.user_id],
    queryFn: () => studentService.getMyTokens().then((r) => r.data.data as StudentTokenItem[]),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: activeQR ? 3500 : 15000,
  });

  const { data: savedMenusData, refetch: refetchMenus } = useQuery({
    queryKey: ['student-saved-menus', user?.user_id],
    queryFn: () => studentService.getSavedMenus().then((r) => r.data.data as StudentSavedMenusResponse),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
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
    }
  }, [data, activeQR, user?.student_id]);

  const openTokenModal = (tok: StudentTokenItem) => {
    setQrError('');
    if (!tok.qr_image || !tok.raw_token) {
      setQrError('QR image unavailable for this token.');
      return;
    }
    setActiveQR({
      token_id: tok.token_id,
      raw_token: tok.raw_token,
      qr_image: tok.qr_image,
      meal_type: tok.meal_type,
      meal_label: tok.meal_label,
      food_category: tok.food_category,
      session_date: tok.meal_date,
      timing_display: tok.timing_display,
      expires_at: tok.expires_at,
      generated_at: tok.generated_at,
    });
  };

  const handleOpenExistingToken = (card: StudentMealCard) => {
    setQrError('');
    const adminToken = myTokens.find(
      (t) => t.meal_date === card.session_date && t.meal_type === card.meal_type && t.status === 'ACTIVE'
    );
    if (adminToken) {
      openTokenModal(adminToken);
      return;
    }
    setQrError(`No Admin-generated token found for ${card.meal_label} yet.`);
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6 animate-fade-slide-up">
      {/* Student Profile Banner */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg shadow-black/25 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#34D399] text-slate-950 flex items-center justify-center text-xl font-extrabold shadow-lg shadow-emerald-950/50 flex-shrink-0">
              {user?.name?.[0] || 'S'}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#F9FAFB]">{user?.name}</h1>
                {user?.food_category && <FoodCategoryBadge category={user.food_category} size="md" />}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs sm:text-sm text-[#9CA3AF]">
                <span className="font-mono font-semibold text-[#F9FAFB]">ID: {user?.student_id}</span>
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5 text-[#10B981]" />
                  {user?.department}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-[#10B981]" />
                  {user?.hostel_name}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() => {
              refetch();
              refetchTokens();
              refetchMenus();
            }}
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#34D399]" />
            Refresh Status
          </button>
        </div>
      </div>

      {/* Sticky Quick-Jump Navigation */}
      <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 bg-[#111820]/95 backdrop-blur-md border border-[#263442] rounded-2xl p-2 shadow-lg">
        <button
          type="button"
          onClick={() => scrollToSection('student-today-section')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B2633] hover:bg-[#263442] text-xs font-bold text-[#F9FAFB] transition"
        >
          <Clock className="w-3.5 h-3.5 text-[#34D399]" />
          Today’s Schedule
        </button>
        <button
          type="button"
          onClick={() => scrollToSection('student-tokens-section')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B2633] hover:bg-[#263442] text-xs font-bold text-[#F9FAFB] transition"
        >
          <QrCode className="w-3.5 h-3.5 text-[#34D399]" />
          My Meal Tokens ({myTokens.length})
        </button>
        <button
          type="button"
          onClick={() => scrollToSection('student-menu-section')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/35 text-xs font-bold text-[#34D399] transition"
        >
          <Utensils className="w-3.5 h-3.5" />
          Saved Meal Menu ({savedMenusData?.menus?.length ?? 0})
        </button>
      </div>

      {/* Inline Error Banner */}
      {qrError && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-red-500/10 border border-red-500/35 text-red-400 text-sm font-medium animate-pop-in">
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
        <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#F9FAFB] shadow-lg animate-success-bounce">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#22C55E] text-slate-950 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-sm sm:text-base text-[#34D399]">
                {justReceivedMeal} Received Successfully!
              </p>
              <p className="text-xs text-[#9CA3AF]">Your meal collection has been verified and recorded.</p>
            </div>
          </div>
          <button onClick={() => setJustReceivedMeal(null)} className="p-1.5 rounded-lg hover:bg-white/10 text-[#9CA3AF]">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Section Title */}
      <div id="student-today-section" className="flex items-center justify-between scroll-mt-20">
        <div>
          <h2 className="text-lg font-extrabold text-[#F9FAFB]">Today’s Meal Schedule</h2>
          <p className="text-xs text-[#9CA3AF]">
            Admin-issued QR meal passes valid during assigned Asia/Kolkata timings
          </p>
        </div>
      </div>

      {/* 4 Meal Cards Grid */}
      {isLoading || !data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-60 rounded-3xl bg-[#151D27] border border-[#263442] animate-pulse" />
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
                className={`group relative rounded-3xl border transition-all duration-200 overflow-hidden flex flex-col justify-between ${
                  isAvailable
                    ? 'bg-[#151D27] border-[#10B981]/60 shadow-xl shadow-emerald-950/35 ring-2 ring-[#10B981]/20 hover:-translate-y-0.5'
                    : isReceived
                    ? 'bg-[#151D27] border-[#22C55E]/40 shadow-lg shadow-black/25'
                    : 'bg-[#111820] border-[#263442] opacity-85'
                }`}
              >
                {/* Top accent bar */}
                <div
                  className={`h-1.5 w-full ${
                    isAvailable
                      ? 'bg-gradient-to-r from-[#10B981] to-[#34D399]'
                      : isReceived
                      ? 'bg-[#22C55E]'
                      : `bg-gradient-to-r ${theme.gradient} opacity-45`
                  }`}
                />

                <div className="p-5 sm:p-6 space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-12 h-12 rounded-2xl ${
                          isAvailable ? 'bg-emerald-500/15 text-[#34D399]' : `${theme.softBg} ${theme.iconColor}`
                        } flex items-center justify-center flex-shrink-0`}
                      >
                        <MealIcon mealType={meal.meal_type} className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-lg font-extrabold text-[#F9FAFB]">{meal.meal_label}</h3>
                        <p className="text-xs font-semibold text-[#9CA3AF] flex items-center gap-1 mt-0.5">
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
                  <div className="p-3.5 rounded-2xl bg-[#1B2633]/80 border border-[#263442]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF] flex items-center gap-1">
                        <Utensils className="w-3 h-3 text-[#10B981]" />
                        {meal.meal_type === 'SNACKS'
                          ? 'Today’s Snacks'
                          : `Today’s ${user?.food_category === 'NON_VEG' ? 'Non-Veg' : 'Veg'} Menu`}
                      </span>
                    </div>
                    <p
                      className={`text-xs sm:text-sm leading-relaxed ${
                        meal.assigned_menu === 'Not scheduled'
                          ? 'italic text-[#9CA3AF]/75'
                          : 'font-medium text-[#F9FAFB]'
                      }`}
                    >
                      {meal.assigned_menu || 'Not scheduled'}
                    </p>
                  </div>

                  {/* Collection & Timing Status */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-[#9CA3AF] font-medium">{meal.next_available_text}</span>
                    <span className="font-semibold text-[#9CA3AF]">
                      Status:{' '}
                      <span
                        className={
                          isReceived
                            ? 'text-[#22C55E]'
                            : isAvailable
                            ? 'text-[#34D399]'
                            : isExpired
                            ? 'text-red-400'
                            : 'text-[#9CA3AF]'
                        }
                      >
                        {isReceived ? 'Received' : meal.active_token ? 'QR Active' : meal.status_label}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Action Button (view Admin-issued token only; students cannot generate tokens) */}
                <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                  {(() => {
                    const issuedToken = myTokens.find(
                      (t) => t.meal_date === meal.session_date && t.meal_type === meal.meal_type && t.status === 'ACTIVE'
                    );
                    if (isReceived) {
                      return (
                        <div className="w-full py-3 rounded-2xl bg-[#22C55E]/15 border border-[#22C55E]/35 text-[#22C55E] font-bold text-sm flex items-center justify-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          {meal.meal_label} Received
                        </div>
                      );
                    }
                    if (issuedToken) {
                      return (
                        <button
                          onClick={() => handleOpenExistingToken(meal)}
                          className="w-full py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 shadow-lg shadow-emerald-950/50 active:scale-[0.99]"
                        >
                          <QrCode className="w-4 h-4" />
                          View Token QR Code
                        </button>
                      );
                    }
                    return (
                      <div className="w-full py-3.5 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 bg-[#1B2633] border border-[#263442] text-[#9CA3AF]/75">
                        <QrCode className="w-4 h-4" />
                        {meal.availability === 'EXPIRED' ? 'Expired' : 'Token not generated by Admin yet'}
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Student's Admin-Generated Meal Tokens */}
      <div id="student-tokens-section" className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6 space-y-4 scroll-mt-20">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center flex-shrink-0">
              <QrCode className="w-5 h-5 text-[#34D399]" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">My Meal Tokens</h2>
              <p className="text-xs text-[#9CA3AF]">
                Tokens issued by Admin for your account — only generated dates &amp; meals appear here
              </p>
            </div>
          </div>
        </div>

        {myTokens.length === 0 ? (
          <div className="rounded-2xl bg-[#111820] border border-[#263442] p-5 text-center text-xs text-[#9CA3AF]">
            No meal tokens have been generated by Admin yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {myTokens.map((tok) => {
              const isUsed = tok.status === 'USED';
              return (
                <div
                  key={tok.token_id}
                  className="rounded-2xl bg-[#111820] border border-[#263442] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono text-[#9CA3AF]">{tok.meal_date}</p>
                      <p className="text-sm font-extrabold text-[#F9FAFB]">{tok.meal_label}</p>
                      <p className="text-[11px] text-[#9CA3AF] mt-0.5">{tok.timing_display}</p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        isUsed
                          ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                          : 'bg-emerald-500/15 text-[#34D399] border-emerald-500/35'
                      }`}
                    >
                      {isUsed ? 'USED' : 'ACTIVE'}
                    </span>
                  </div>

                  {!isUsed ? (
                    <button
                      type="button"
                      onClick={() => openTokenModal(tok)}
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Show QR Pass
                    </button>
                  ) : (
                    <div className="w-full py-2 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/30 text-[#22C55E] text-xs font-bold text-center">
                      Meal Received
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Admin Saved Meal Menu (Read-Only, Filtered to Student Preference) */}
      <div id="student-menu-section" className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg p-5 sm:p-6 space-y-4 scroll-mt-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center flex-shrink-0">
              <CalendarDays className="w-5 h-5 text-[#34D399]" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">Saved Meal Menu</h2>
              <p className="text-xs text-[#9CA3AF]">
                Showing only your {user?.food_category === 'NON_VEG' ? 'Non-Veg' : 'Veg'} dishes configured by Admin
              </p>
            </div>
          </div>
          {user?.food_category && <FoodCategoryBadge category={user.food_category} size="md" />}
        </div>

        {!savedMenusData?.menus?.length ? (
          <div className="rounded-2xl bg-[#111820] border border-[#263442] p-5 text-center text-xs text-[#9CA3AF]">
            No upcoming meal menus have been published by Admin yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#263442]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#1B2633] text-[#9CA3AF] uppercase text-[11px]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Meal Type</th>
                  <th className="px-4 py-3 font-semibold">
                    {user?.food_category === 'NON_VEG' ? 'Non-Veg Dish' : 'Veg Dish'}
                  </th>
                  <th className="px-4 py-3 font-semibold">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263442] bg-[#111820]">
                {savedMenusData.menus.map((m) => (
                  <tr key={m.id} className="hover:bg-[#151D27]/80 transition-colors">
                    <td className="px-4 py-3 font-mono font-semibold text-[#F9FAFB] whitespace-nowrap">{m.meal_date}</td>
                    <td className="px-4 py-3 font-bold text-[#34D399] whitespace-nowrap">{m.meal_label}</td>
                    <td className="px-4 py-3 font-medium text-[#F9FAFB]">{m.dish}</td>
                    <td className="px-4 py-3 text-[#9CA3AF]">{m.description || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Digital Meal Pass QR Modal */}
      {activeQR && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveQR(null)}
        >
          <div
            className="w-full max-w-sm bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl overflow-hidden animate-pop-in"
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

              <div className="p-4 rounded-3xl bg-white border-2 border-[#263442] shadow-lg inline-block">
                <img
                  src={activeQR.qr_image}
                  alt={`${activeQR.meal_label} QR Code`}
                  className="w-56 h-56 mx-auto rounded-xl"
                />
              </div>

              <div className="bg-[#1B2633] rounded-2xl p-3.5 text-left border border-[#263442] space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[#9CA3AF]">Student</span>
                  <span className="font-bold text-[#F9FAFB]">
                    {user?.name} ({user?.student_id})
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#9CA3AF]">Valid Slot</span>
                  <span className="font-semibold text-[#34D399]">{activeQR.timing_display}</span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs text-[#34D399] font-semibold">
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
