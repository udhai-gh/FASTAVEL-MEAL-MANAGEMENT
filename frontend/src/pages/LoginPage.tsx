import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  UtensilsCrossed,
  Activity,
} from 'lucide-react';
import type { AuthTokens, UserRole } from '../types';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof loginSchema>;

const ROLE_PORTAL_REDIRECTS: Record<UserRole, string> = {
  STUDENT: '/student/dashboard',
  FOOD_SERVER: '/server/dashboard',
  ADMIN: '/admin/dashboard',
};

const ROLE_LABELS: Record<UserRole, string> = {
  STUDENT: 'Student Portal',
  FOOD_SERVER: 'Food Server Portal',
  ADMIN: 'Admin Portal',
};

const FEATURE_HIGHLIGHTS = [
  {
    icon: QrCode,
    title: 'Smart QR Meal Verification',
    desc: 'Time-slotted single-use passes prevent duplicate meal collection.',
    delay: '80ms',
  },
  {
    icon: ShieldCheck,
    title: 'Secure Student Authentication',
    desc: 'Automatic role routing with email OTP protection on repeat sign-ins.',
    delay: '180ms',
  },
  {
    icon: Activity,
    title: 'Real-Time Meal Tracking',
    desc: 'Instant Veg & Non-Veg live dining counts across hostel counters.',
    delay: '280ms',
  },
];

interface OtpChallengeState {
  challengeToken: string;
  username: string;
  role?: UserRole;
  maskedEmail: string;
  expiresLeft: number;
  cooldownLeft: number;
}

interface SixDigitOtpBoxesProps {
  digits: string[];
  onChange: (next: string[]) => void;
  hasError?: boolean;
  disabled?: boolean;
}

const SixDigitOtpBoxes: React.FC<SixDigitOtpBoxesProps> = ({
  digits,
  onChange,
  hasError = false,
  disabled = false,
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[idx] = '';
      onChange(next);
      return;
    }

    // Handle multi-digit autofill/typing inside a single box
    if (clean.length > 1) {
      const pasted = clean.slice(0, 6).split('');
      const next = Array.from({ length: 6 }, (_, i) => pasted[i] ?? '');
      onChange(next);
      const focusIdx = Math.min(5, pasted.length - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[idx] = clean;
    onChange(next);
    if (idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[idx]) {
        const next = [...digits];
        next[idx] = '';
        onChange(next);
      } else if (idx > 0) {
        const next = [...digits];
        next[idx - 1] = '';
        onChange(next);
        inputRefs.current[idx - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length: 6 }, (_, i) => pasted[i] ?? '');
    onChange(next);
    const focusIdx = Math.min(5, Math.max(0, pasted.length - 1));
    inputRefs.current[focusIdx]?.focus();
  };

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          maxLength={6}
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          disabled={disabled}
          aria-label={`OTP digit ${idx + 1}`}
          value={digit}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={`h-12 sm:h-14 w-full rounded-xl border text-center font-mono text-lg sm:text-xl font-extrabold text-white transition-all duration-200 focus:outline-none ${
            hasError
              ? 'border-rose-400/80 bg-rose-500/10 ring-2 ring-rose-500/30'
              : digit
              ? 'border-emerald-400/80 bg-emerald-500/15 shadow-[0_0_16px_rgba(16,185,129,0.2)] focus:ring-2 focus:ring-lime-400/50'
              : 'border-white/15 bg-slate-950/60 focus:border-emerald-400 focus:bg-slate-900/90 focus:ring-2 focus:ring-emerald-400/35 focus:shadow-[0_0_18px_rgba(16,185,129,0.25)]'
          }`}
        />
      ))}
    </div>
  );
};

const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const redirectTimerRef = useRef<number | null>(null);

  const [showPass, setShowPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [cardShake, setCardShake] = useState(false);
  const [authSuccess, setAuthSuccess] = useState(false);

  // Active sub-screen state: login | otp | forgot_request | forgot_verify
  const [viewMode, setViewMode] = useState<'login' | 'otp' | 'forgot_request' | 'forgot_verify'>('login');
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpSubmitting, setOtpSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  // Forgot Password state
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  const hasOtpChallenge = otpChallenge !== null;

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  // Live 1s countdown for OTP expiry (5 min) and resend cooldown (60s)
  useEffect(() => {
    if (!hasOtpChallenge) return;
    const id = setInterval(() => {
      setOtpChallenge((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          expiresLeft: Math.max(0, prev.expiresLeft - 1),
          cooldownLeft: Math.max(0, prev.cooldownLeft - 1),
        };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [hasOtpChallenge]);

  // Subtle GPU-only mouse parallax on desktop without causing React re-renders
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!stageRef.current || window.innerWidth < 1024) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    stageRef.current.style.setProperty('--px', nx.toFixed(3));
    stageRef.current.style.setProperty('--py', ny.toFixed(3));
  };

  // Redirect already authenticated users unless showing post-login success transition
  if (user && viewMode === 'login' && !authSuccess) {
    return <Navigate to={ROLE_PORTAL_REDIRECTS[user.role] || '/'} replace />;
  }

  const triggerShake = () => {
    setCardShake(false);
    window.requestAnimationFrame(() => {
      setCardShake(true);
    });
  };

  const completeAuthenticatedLogin = async (tokens: AuthTokens) => {
    setAuthSuccess(true);
    await login(tokens);
    const target = tokens.redirect_to || ROLE_PORTAL_REDIRECTS[tokens.role] || '/';
    redirectTimerRef.current = window.setTimeout(() => {
      navigate(target, { replace: true });
    }, 450);
  };

  const onLoginSubmit = async (data: LoginForm) => {
    setServerError('');
    setSuccessMsg('');
    try {
      const res = await authService.login(data.username, data.password);
      const payload = res.data.data as AuthTokens;

      if (
        payload.role !== 'ADMIN' &&
        payload.role !== 'FOOD_SERVER' &&
        payload.otp_required &&
        payload.challenge_token
      ) {
        setOtpDigits(['', '', '', '', '', '']);
        setOtpChallenge({
          challengeToken: payload.challenge_token,
          username: payload.username || data.username,
          role: payload.role,
          maskedEmail: payload.masked_email || 'your registered email',
          expiresLeft: payload.expires_in_seconds ?? 300,
          cooldownLeft: payload.cooldown_seconds ?? 60,
        });
        setViewMode('otp');
        setSuccessMsg(payload.message || 'OTP sent successfully.');
        return;
      }

      await completeAuthenticatedLogin(payload);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(e?.response?.data?.error?.message || 'Invalid username or password.');
      triggerShake();
    }
  };

  const onVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setServerError('');
    setSuccessMsg('');
    const code = otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setServerError('Please enter all 6 digits of your verification OTP.');
      triggerShake();
      return;
    }

    setOtpSubmitting(true);
    try {
      const res = await authService.verifyOtp(otpChallenge.challengeToken, code);
      const tokens = res.data.data as AuthTokens;
      await completeAuthenticatedLogin(tokens);
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(ex?.response?.data?.error?.message || 'OTP verification failed.');
      triggerShake();
    } finally {
      setOtpSubmitting(false);
    }
  };

  const onResendOtp = async () => {
    if (!otpChallenge || otpChallenge.cooldownLeft > 0) return;
    setServerError('');
    setSuccessMsg('');
    setResending(true);
    try {
      const res = await authService.resendOtp(otpChallenge.challengeToken);
      const payload = res.data.data as AuthTokens;
      setOtpDigits(['', '', '', '', '', '']);
      setOtpChallenge({
        challengeToken: payload.challenge_token || otpChallenge.challengeToken,
        username: payload.username || otpChallenge.username,
        role: payload.role || otpChallenge.role,
        maskedEmail: payload.masked_email || otpChallenge.maskedEmail,
        expiresLeft: payload.expires_in_seconds ?? 300,
        cooldownLeft: payload.cooldown_seconds ?? 60,
      });
      setSuccessMsg(payload.message || 'OTP sent successfully.');
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(ex?.response?.data?.error?.message || 'Unable to resend OTP.');
      triggerShake();
    } finally {
      setResending(false);
    }
  };

  const onForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    setSuccessMsg('');
    if (!forgotIdentifier.trim()) {
      setServerError('Please enter your username or registered email address.');
      triggerShake();
      return;
    }

    setForgotLoading(true);
    try {
      const res = await authService.forgotPassword(forgotIdentifier.trim());
      const payload = res.data.data as AuthTokens;
      setOtpDigits(['', '', '', '', '', '']);
      setNewPassword('');
      setOtpChallenge({
        challengeToken: payload.challenge_token || '',
        username: payload.username || forgotIdentifier.trim(),
        maskedEmail: payload.masked_email || 'your registered email',
        expiresLeft: payload.expires_in_seconds ?? 300,
        cooldownLeft: payload.cooldown_seconds ?? 60,
      });
      setViewMode('forgot_verify');
      setSuccessMsg(payload.message || 'Password reset OTP sent to your registered email.');
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(ex?.response?.data?.error?.message || 'Unable to process password reset request.');
      triggerShake();
    } finally {
      setForgotLoading(false);
    }
  };

  const onResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setServerError('');
    setSuccessMsg('');
    const code = otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setServerError('Please enter all 6 digits of your verification OTP.');
      triggerShake();
      return;
    }
    if (newPassword.length < 6) {
      setServerError('New password must be at least 6 characters.');
      triggerShake();
      return;
    }

    setResetSubmitting(true);
    try {
      const res = await authService.resetPassword(otpChallenge.challengeToken, code, newPassword);
      const resetUsername = res.data.data?.username || otpChallenge.username;
      setOtpChallenge(null);
      setOtpDigits(['', '', '', '', '', '']);
      setNewPassword('');
      setViewMode('login');
      setValue('username', resetUsername);
      setValue('password', '');
      setSuccessMsg('Password updated successfully. You can now sign in.');
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(ex?.response?.data?.error?.message || 'Unable to reset password.');
      triggerShake();
    } finally {
      setResetSubmitting(false);
    }
  };

  const resetToLogin = () => {
    setViewMode('login');
    setOtpChallenge(null);
    setOtpDigits(['', '', '', '', '', '']);
    setNewPassword('');
    setServerError('');
    setSuccessMsg('');
    setAuthSuccess(false);
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      ref={stageRef}
      onMouseMove={handleMouseMove}
      style={{ '--px': '0', '--py': '0' } as React.CSSProperties}
      className="relative min-h-screen w-full overflow-x-hidden bg-[#0B0F14] text-[#F9FAFB] flex items-center justify-center p-4 sm:p-6 lg:p-10"
    >
      {/* ── ANIMATED BACKGROUND LAYERS ─────────────────────────────────────────────── */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {/* Base SaaS ambient mesh gradient */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(16,185,129,0.16),_transparent_52%),radial-gradient(ellipse_at_bottom_right,_rgba(52,211,153,0.11),_transparent_48%),linear-gradient(165deg,_#0B0F14_0%,_#111820_55%,_#0B0F14_100%)]" />

        {/* Subtle technical grid pattern */}
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148, 163, 184, 0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.35) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(circle at center, black 45%, transparent 90%)',
          }}
        />

        {/* Slowly drifting gradient blobs (desktop rich, simplified on mobile) */}
        <div
          className="absolute -top-28 -left-24 w-[24rem] h-[24rem] lg:w-[36rem] lg:h-[36rem] rounded-full bg-emerald-500/18 blur-[110px] animate-blob-drift"
          style={{ transform: 'translate3d(calc(var(--px) * 18px), calc(var(--py) * 18px), 0)' }}
        />
        <div
          className="hidden sm:block absolute -bottom-32 -right-24 w-[32rem] h-[32rem] rounded-full bg-lime-400/12 blur-[120px] animate-blob-drift-slow"
          style={{ transform: 'translate3d(calc(var(--px) * -22px), calc(var(--py) * -18px), 0)' }}
        />

        {/* Decorative floating food illustrations + particles (desktop/tablet only for mobile clarity) */}
        <div
          className="hidden lg:block absolute inset-0 transition-transform duration-300 ease-out"
          style={{ transform: 'translate3d(calc(var(--px) * -14px), calc(var(--py) * -12px), 0)' }}
        >
          {/* Floating Stylized Plate SVG (top-left) */}
          <svg
            viewBox="0 0 96 96"
            className="absolute top-[11%] left-[6%] w-20 h-20 text-emerald-400/15 animate-float-food"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <circle cx="48" cy="48" r="36" />
            <circle cx="48" cy="48" r="24" strokeDasharray="4 4" />
            <path d="M36 48c0-6.6 5.4-12 12-12s12 5.4 12 12" />
            <path d="M40 52h16" strokeLinecap="round" />
          </svg>

          {/* Floating Leaf Motif SVG (bottom-left) */}
          <svg
            viewBox="0 0 80 80"
            className="absolute bottom-[13%] left-[38%] w-16 h-16 text-lime-400/15 animate-float-food-delayed"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          >
            <path
              d="M64 16C40 16 20 30 20 56c16 0 38-8 44-40Z"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M18 60c10-12 22-22 38-32" strokeLinecap="round" />
          </svg>

          {/* Floating Utensils SVG (top-right) */}
          <svg
            viewBox="0 0 80 80"
            className="absolute top-[12%] right-[8%] w-16 h-16 text-emerald-300/14 animate-float-food-delayed"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M24 14v20c0 4.4 3.6 8 8 8v24" />
            <path d="M18 14v14a6 6 0 0 0 12 0V14" />
            <path d="M52 14c6 0 10 6 10 14s-4 12-10 12v26" />
          </svg>

          {/* Floating Particles */}
          <span className="absolute top-[24%] left-[44%] w-2 h-2 rounded-full bg-emerald-400/50 blur-[1px] animate-particle" />
          <span className="absolute top-[68%] left-[12%] w-1.5 h-1.5 rounded-full bg-lime-300/50 blur-[0.5px] animate-particle" />
          <span className="absolute top-[30%] right-[16%] w-2 h-2 rounded-full bg-teal-300/45 blur-[1px] animate-particle" />
          <span className="absolute bottom-[16%] right-[12%] w-2.5 h-2.5 rounded-full bg-emerald-400/35 blur-[1px] animate-particle" />
        </div>
      </div>

      {/* ── MAIN SPLIT-SCREEN CONTAINER ────────────────────────────────────────────── */}
      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* ── LEFT SECTION: BRANDING, VISUAL & FEATURE HIGHLIGHTS (DESKTOP/LAPTOP) ── */}
        <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-center space-y-8 pr-4">
          {/* App Logo & Name */}
          <div className="inline-flex items-center gap-3.5 animate-fade-slide-up">
            <div className="relative flex items-center justify-center w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-lime-500 shadow-lg shadow-emerald-500/30">
              <UtensilsCrossed className="w-6 h-6 text-slate-950" strokeWidth={2.3} />
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-white block leading-none">
                Fastavel Meal Management
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400/90 mt-1 block">
                College Hostel Dining Platform
              </span>
            </div>
          </div>

          {/* Hero Headline & Description */}
          <div className="space-y-4 animate-fade-slide-up" style={{ animationDelay: '60ms' }}>
            <h1 className="text-4xl xl:text-5xl font-extrabold tracking-tight leading-[1.1] text-white">
              Smart Meals.{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-lime-300 bg-clip-text text-transparent">
                Seamless Management.
              </span>
            </h1>
            <p className="text-slate-300/90 text-base leading-relaxed max-w-xl">
              Eliminate hostel food scarcity, duplicate collections, and wastage with timezone-locked QR meal
              slots, instant server validation, and real-time dining insights.
            </p>
          </div>

          {/* Custom Visual Card: Stylized Meal + QR Dining Status Illustration */}
          <div
            className="animate-fade-slide-up rounded-3xl border border-white/10 bg-slate-900/55 backdrop-blur-xl p-5 max-w-xl shadow-2xl shadow-black/40"
            style={{ animationDelay: '120ms' }}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-lime-500/15 border border-emerald-400/30 flex items-center justify-center flex-shrink-0">
                  <svg viewBox="0 0 48 48" className="w-9 h-9 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M8 25c0 8.8 7.2 15 16 15s16-6.2 16-15H8Z" strokeLinejoin="round" />
                    <path d="M14 19c1.5-2.5 3-2.5 4.5-5M24 18c1.5-2.5 3-2.5 4.5-5M34 19c1.5-2.5 3-2.5 4.5-5" strokeLinecap="round" />
                    <path d="M17 25c1.5-2.2 4.1-3.5 7-3.5s5.5 1.3 7 3.5" strokeLinecap="round" />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-bold text-emerald-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-lime-400 animate-pulse" />
                      Asia/Kolkata Live Slots
                    </span>
                  </div>
                  <p className="text-sm font-bold text-white mt-1.5">
                    Breakfast • Lunch • Snacks • Dinner
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    One-time encrypted QR passes & Veg / Non-Veg tracking
                  </p>
                </div>
              </div>
              <div className="hidden xl:flex flex-col items-center justify-center px-3.5 py-2.5 rounded-2xl bg-white/[0.04] border border-white/10">
                <QrCode className="w-7 h-7 text-lime-300" />
                <span className="text-[10px] font-mono font-bold text-slate-300 mt-1">1x / Meal</span>
              </div>
            </div>
          </div>

          {/* Animated Feature Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 max-w-xl">
            {FEATURE_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  style={{ animationDelay: item.delay }}
                  className="animate-fade-slide-up group rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-emerald-400/30 p-4 transition-all duration-300"
                >
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center mb-3 group-hover:scale-105 group-hover:bg-emerald-500/25 transition-all">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-xs font-bold text-white leading-snug">{item.title}</h3>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── RIGHT SECTION: GLASSMORPHIC UNIFIED LOGIN CARD ─────────────────────────── */}
        <div className="lg:col-span-6 xl:col-span-5 w-full max-w-md mx-auto">
          {/* Mobile Brand Header (hidden on desktop where split-screen left is visible) */}
          <div className="lg:hidden text-center mb-6 animate-fade-slide-up">
            <div className="inline-flex items-center justify-center w-13 h-13 p-3 rounded-2xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-lime-500 shadow-lg shadow-emerald-500/25 mb-3">
              <UtensilsCrossed className="w-6 h-6 text-slate-950" strokeWidth={2.3} />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">Fastavel Meal Management</h1>
            <p className="text-xs text-slate-400 mt-1">Smart Meals. Seamless Management.</p>
          </div>

          {/* Subtle Gradient Border Wrapper */}
          <div
            onAnimationEnd={() => setCardShake(false)}
            className={`p-[1px] rounded-[28px] bg-gradient-to-br from-emerald-400/45 via-white/15 to-lime-400/35 shadow-[0_24px_70px_-15px_rgba(0,0,0,0.75)] transition-transform ${
              cardShake ? 'animate-card-shake' : ''
            }`}
          >
            <div className="rounded-[27px] bg-slate-900/85 backdrop-blur-2xl p-6 sm:p-8">
              {viewMode === 'otp' && otpChallenge ? (
                /* ── EMAIL OTP VERIFICATION (ALL ROLES, 2ND+ LOGIN) ────────────────────── */
                <div className="space-y-5 animate-pop-in">
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center flex-shrink-0">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-xl font-extrabold text-white tracking-tight">Verify Your Identity</h2>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        <span className="font-mono font-bold text-slate-200">{otpChallenge.username}</span>
                        {otpChallenge.role && (
                          <span className="ml-1.5 text-emerald-400 font-semibold">
                            • {ROLE_LABELS[otpChallenge.role]}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-white/10 flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-300 truncate">
                      <Mail className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                      <span className="truncate">
                        Sent to <span className="font-semibold text-white">{otpChallenge.maskedEmail}</span>
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono font-bold px-2.5 py-1 rounded-lg flex-shrink-0 ${
                        otpChallenge.expiresLeft === 0
                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {otpChallenge.expiresLeft === 0 ? 'Expired' : formatCountdown(otpChallenge.expiresLeft)}
                    </span>
                  </div>

                  {successMsg && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 text-xs font-medium animate-pop-in">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <form onSubmit={onVerifyOtp} className="space-y-4">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                        Enter 6-Digit Verification Code
                      </label>
                      <SixDigitOtpBoxes
                        digits={otpDigits}
                        onChange={setOtpDigits}
                        hasError={Boolean(serverError)}
                        disabled={otpSubmitting || authSuccess}
                      />
                    </div>

                    {serverError && (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-400/30 text-rose-300 text-xs font-medium animate-pop-in">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{serverError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={otpSubmitting || authSuccess || otpChallenge.expiresLeft === 0}
                      className={`group w-full py-3.5 rounded-2xl font-bold text-sm transition-all duration-300 flex items-center justify-center gap-2 ${
                        authSuccess
                          ? 'bg-gradient-to-r from-emerald-500 to-lime-500 text-slate-950 shadow-lg shadow-emerald-500/30 animate-success-bounce'
                          : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-lime-400 text-slate-950 shadow-lg shadow-emerald-500/25 hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0'
                      }`}
                    >
                      {authSuccess ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Verified! Redirecting...
                        </>
                      ) : otpSubmitting ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                          Verifying Code...
                        </>
                      ) : (
                        <>
                          Verify & Continue
                          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                        </>
                      )}
                    </button>
                  </form>

                  <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-400 hover:text-white transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Sign In
                    </button>

                    <button
                      type="button"
                      onClick={onResendOtp}
                      disabled={otpChallenge.cooldownLeft > 0 || resending}
                      className="inline-flex items-center gap-1.5 font-bold text-emerald-400 hover:text-lime-300 disabled:text-slate-500 transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                      {otpChallenge.cooldownLeft > 0
                        ? `Resend in ${otpChallenge.cooldownLeft}s`
                        : resending
                        ? 'Sending...'
                        : 'Resend OTP'}
                    </button>
                  </div>
                </div>
              ) : viewMode === 'forgot_request' ? (
                /* ── FORGOT PASSWORD STEP 1 ────────────────────────────────────────────── */
                <div className="space-y-5 animate-pop-in">
                  <div>
                    <h2 className="text-xl font-extrabold text-white tracking-tight">Reset Password</h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Enter your username or registered email to receive a 6-digit verification code.
                    </p>
                  </div>

                  <form onSubmit={onForgotRequest} className="space-y-4">
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
                      <input
                        id="forgot-identifier"
                        type="text"
                        placeholder=" "
                        value={forgotIdentifier}
                        onChange={(e) => setForgotIdentifier(e.target.value)}
                        autoFocus
                        className="peer w-full h-14 pl-11 pr-4 pt-5 pb-1.5 rounded-2xl border border-white/15 bg-slate-950/60 text-white placeholder-transparent text-base sm:text-sm font-medium transition-all duration-200 focus:bg-slate-950/85 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/25 focus:shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                      />
                      <label
                        htmlFor="forgot-identifier"
                        className="pointer-events-none absolute left-11 top-1/2 -translate-y-1/2 text-sm text-slate-400 transition-all duration-200 peer-focus:top-3 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-emerald-400 peer-[:not(:placeholder-shown)]:top-3 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px] peer-[:not(:placeholder-shown)]:font-semibold peer-[:not(:placeholder-shown)]:text-slate-300"
                      >
                        Username or Email
                      </label>
                    </div>

                    {serverError && (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-400/30 text-rose-300 text-xs font-medium animate-pop-in">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{serverError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="group w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-lime-400 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/25 hover:-translate-y-0.5 transition-all duration-300 disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      {forgotLoading ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                          Sending OTP...
                        </>
                      ) : (
                        <>
                          Send Reset Code
                          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                        </>
                      )}
                    </button>
                  </form>

                  <div className="pt-3 border-t border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-400 hover:text-white transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Sign In
                    </button>
                  </div>
                </div>
              ) : viewMode === 'forgot_verify' && otpChallenge ? (
                /* ── FORGOT PASSWORD STEP 2 ────────────────────────────────────────────── */
                <div className="space-y-5 animate-pop-in">
                  <div>
                    <h2 className="text-xl font-extrabold text-white tracking-tight">Create New Password</h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Enter the 6-digit code sent to{' '}
                      <span className="font-semibold text-slate-200">{otpChallenge.maskedEmail}</span>
                    </p>
                  </div>

                  {successMsg && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 text-xs font-medium animate-pop-in">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <form onSubmit={onResetPassword} className="space-y-4">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                        6-Digit Verification OTP
                      </label>
                      <SixDigitOtpBoxes
                        digits={otpDigits}
                        onChange={setOtpDigits}
                        hasError={Boolean(serverError)}
                        disabled={resetSubmitting}
                      />
                    </div>

                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="reset-new-password"
                        type={showNewPass ? 'text' : 'password'}
                        placeholder=" "
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="peer w-full h-14 pl-11 pr-12 pt-5 pb-1.5 rounded-2xl border border-white/15 bg-slate-950/60 text-white placeholder-transparent text-base sm:text-sm font-medium transition-all duration-200 focus:bg-slate-950/85 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/25 focus:shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                      />
                      <label
                        htmlFor="reset-new-password"
                        className="pointer-events-none absolute left-11 top-1/2 -translate-y-1/2 text-sm text-slate-400 transition-all duration-200 peer-focus:top-3 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-emerald-400 peer-[:not(:placeholder-shown)]:top-3 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px] peer-[:not(:placeholder-shown)]:font-semibold peer-[:not(:placeholder-shown)]:text-slate-300"
                      >
                        New Password (min 6 chars)
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowNewPass((v) => !v)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-all"
                        aria-label="Toggle new password visibility"
                      >
                        {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {serverError && (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-400/30 text-rose-300 text-xs font-medium animate-pop-in">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{serverError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={resetSubmitting || otpChallenge.expiresLeft === 0}
                      className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-lime-400 text-slate-950 font-bold text-sm shadow-lg shadow-emerald-500/25 transition-all duration-300 disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      {resetSubmitting ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                          Updating Password...
                        </>
                      ) : (
                        'Update Password'
                      )}
                    </button>
                  </form>

                  <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
                    <button
                      type="button"
                      onClick={resetToLogin}
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-400 hover:text-white transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Sign In
                    </button>
                    <button
                      type="button"
                      onClick={onResendOtp}
                      disabled={otpChallenge.cooldownLeft > 0 || resending}
                      className="inline-flex items-center gap-1.5 font-bold text-emerald-400 hover:text-lime-300 disabled:text-slate-500 transition-colors"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                      {otpChallenge.cooldownLeft > 0
                        ? `Resend in ${otpChallenge.cooldownLeft}s`
                        : resending
                        ? 'Sending...'
                        : 'Resend OTP'}
                    </button>
                  </div>
                </div>
              ) : (
                /* ── MAIN LOGIN CARD ───────────────────────────────────────────────────── */
                <div className="space-y-6 animate-pop-in">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-[11px] font-semibold text-emerald-300 mb-3">
                      <Sparkles className="w-3 h-3 text-lime-300" />
                      Unified Portal Access
                    </div>
                    <h2 className="text-2xl font-extrabold text-white tracking-tight">Welcome Back</h2>
                    <p className="text-sm text-slate-400 mt-1">Sign in to continue to Fastavel</p>
                  </div>

                  {successMsg && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-300 text-xs font-medium animate-pop-in">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <form onSubmit={handleSubmit(onLoginSubmit)} className="space-y-4">
                    {/* Floating Label: Username */}
                    <div>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
                        <input
                          id="login-username"
                          {...register('username')}
                          type="text"
                          placeholder=" "
                          autoComplete="username"
                          disabled={isSubmitting || authSuccess}
                          className={`peer w-full h-14 pl-11 pr-4 pt-5 pb-1.5 rounded-2xl border bg-slate-950/60 text-white placeholder-transparent text-base sm:text-sm font-medium transition-all duration-200 focus:bg-slate-950/85 focus:outline-none ${
                            errors.username
                              ? 'border-rose-400/70 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/25'
                              : 'border-white/15 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/25 focus:shadow-[0_0_22px_rgba(16,185,129,0.22)]'
                          }`}
                        />
                        <label
                          htmlFor="login-username"
                          className="pointer-events-none absolute left-11 top-1/2 -translate-y-1/2 text-sm text-slate-400 transition-all duration-200 peer-focus:top-3 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-emerald-400 peer-[:not(:placeholder-shown)]:top-3 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px] peer-[:not(:placeholder-shown)]:font-semibold peer-[:not(:placeholder-shown)]:text-slate-300"
                        >
                          Username
                        </label>
                      </div>
                      {errors.username && (
                        <p className="text-rose-400 text-xs mt-1.5 pl-1 font-medium animate-pop-in">
                          {errors.username.message}
                        </p>
                      )}
                    </div>

                    {/* Floating Label: Password */}
                    <div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
                        <input
                          id="login-password"
                          {...register('password')}
                          type={showPass ? 'text' : 'password'}
                          placeholder=" "
                          autoComplete="current-password"
                          disabled={isSubmitting || authSuccess}
                          className={`peer w-full h-14 pl-11 pr-12 pt-5 pb-1.5 rounded-2xl border bg-slate-950/60 text-white placeholder-transparent text-base sm:text-sm font-medium transition-all duration-200 focus:bg-slate-950/85 focus:outline-none ${
                            errors.password
                              ? 'border-rose-400/70 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/25'
                              : 'border-white/15 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/25 focus:shadow-[0_0_22px_rgba(16,185,129,0.22)]'
                          }`}
                        />
                        <label
                          htmlFor="login-password"
                          className="pointer-events-none absolute left-11 top-1/2 -translate-y-1/2 text-sm text-slate-400 transition-all duration-200 peer-focus:top-3 peer-focus:translate-y-0 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-emerald-400 peer-[:not(:placeholder-shown)]:top-3 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-[11px] peer-[:not(:placeholder-shown)]:font-semibold peer-[:not(:placeholder-shown)]:text-slate-300"
                        >
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-all duration-200 active:scale-90"
                          aria-label={showPass ? 'Hide password' : 'Show password'}
                        >
                          <span className="block transition-transform duration-200">
                            {showPass ? <EyeOff className="w-4 h-4 text-emerald-400" /> : <Eye className="w-4 h-4" />}
                          </span>
                        </button>
                      </div>
                      {errors.password && (
                        <p className="text-rose-400 text-xs mt-1.5 pl-1 font-medium animate-pop-in">
                          {errors.password.message}
                        </p>
                      )}
                    </div>

                    {/* Forgot Password Link */}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setServerError('');
                          setSuccessMsg('');
                          setForgotIdentifier('');
                          setViewMode('forgot_request');
                        }}
                        className="text-xs font-semibold text-emerald-400 hover:text-lime-300 hover:underline transition-colors"
                      >
                        Forgot Password?
                      </button>
                    </div>

                    {serverError && (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-400/30 text-rose-300 text-xs font-medium animate-pop-in">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{serverError}</span>
                      </div>
                    )}

                    {/* Animated Sign In Button */}
                    <button
                      type="submit"
                      disabled={isSubmitting || authSuccess}
                      className={`group w-full py-3.5 rounded-2xl font-bold text-sm transition-all duration-300 flex items-center justify-center gap-2 ${
                        authSuccess
                          ? 'bg-gradient-to-r from-emerald-500 to-lime-500 text-slate-950 shadow-lg shadow-emerald-500/35 animate-success-bounce'
                          : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-lime-400 text-slate-950 shadow-lg shadow-emerald-500/25 hover:shadow-emerald-400/35 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-65 disabled:hover:translate-y-0'
                      }`}
                    >
                      {authSuccess ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Authenticated! Redirecting...
                        </>
                      ) : isSubmitting ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                          Authenticating...
                        </>
                      ) : (
                        <>
                          Sign In
                          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                        </>
                      )}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
