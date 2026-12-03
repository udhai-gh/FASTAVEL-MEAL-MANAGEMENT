import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UtensilsCrossed,
} from 'lucide-react';
import type { AuthTokens } from '../types';

const loginSchema = z.object({
  username: z.string().min(1, 'Please enter your ID or username'),
  password: z.string().min(1, 'Password is required'),
  portal: z.enum(['student', 'server', 'admin']),
});

const registerSchema = z.object({
  student_id: z.string().min(2, 'Student ID is required'),
  name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Enter a valid email address'),
  department: z.string().min(2, 'Department is required'),
  hostel_name: z.string().min(2, 'Hostel name is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

const portalMeta = {
  student: {
    label: 'Student',
    title: 'Student Portal',
    subtitle: 'Access your daily meal slots & QR passes',
    usernameLabel: 'Student ID',
    placeholder: 'e.g. 23IT101',
    icon: <GraduationCap className="w-4 h-4" />,
    accent: 'from-emerald-500 to-teal-600',
    ring: 'focus:ring-emerald-500',
    btn: 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20',
    demoUser: '23IT101',
    demoPass: 'Student@1234',
  },
  server: {
    label: 'Food Server',
    title: 'Food Server Portal',
    subtitle: 'Scan QR passes & track live meal counts',
    usernameLabel: 'Server Code',
    placeholder: 'e.g. server01',
    icon: <ChefHat className="w-4 h-4" />,
    accent: 'from-blue-600 to-indigo-600',
    ring: 'focus:ring-blue-500',
    btn: 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/20',
    demoUser: 'server01',
    demoPass: 'Server@1234',
  },
  admin: {
    label: 'Admin',
    title: 'Admin Console',
    subtitle: 'Manage timings, Veg/Non-Veg menus & students',
    usernameLabel: 'Admin Email / Username',
    placeholder: 'admin@fastavel.edu',
    icon: <ShieldCheck className="w-4 h-4" />,
    accent: 'from-violet-600 to-purple-700',
    ring: 'focus:ring-violet-500',
    btn: 'bg-violet-600 hover:bg-violet-700 shadow-violet-600/20',
    demoUser: 'admin@fastavel.edu',
    demoPass: 'Admin@1234',
  },
};

interface OtpChallengeState {
  challengeToken: string;
  studentId: string;
  maskedEmail: string;
  expiresLeft: number;
  cooldownLeft: number;
}

const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [showPass, setShowPass] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [studentMode, setStudentMode] = useState<'login' | 'register'>('login');
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpSubmitting, setOtpSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { portal: 'student', username: '', password: '' },
  });

  const {
    register: regField,
    handleSubmit: handleRegisterSubmit,
    reset: resetRegisterForm,
    formState: { errors: regErrors, isSubmitting: isRegistering },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      student_id: '',
      name: '',
      email: '',
      department: '',
      hostel_name: '',
      password: '',
    },
  });

  const portal = watch('portal');
  const meta = portalMeta[portal];

  // Live 1s countdown for OTP expiry (5 min) and resend cooldown (60s)
  useEffect(() => {
    if (!otpChallenge) return;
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
  }, [otpChallenge !== null]);

  const fillDemo = () => {
    setValue('username', meta.demoUser);
    setValue('password', meta.demoPass);
    setServerError('');
    setSuccessMsg('');
  };

  const completeAuthenticatedLogin = async (tokens: AuthTokens) => {
    await login(tokens);
    const redirects: Record<string, string> = {
      STUDENT: '/student/dashboard',
      FOOD_SERVER: '/server/dashboard',
      ADMIN: '/admin/dashboard',
    };
    navigate(redirects[tokens.role] || '/');
  };

  const onSubmit = async (data: LoginForm) => {
    setServerError('');
    setSuccessMsg('');
    try {
      const fn =
        data.portal === 'student'
          ? authService.studentLogin
          : data.portal === 'server'
          ? authService.serverLogin
          : authService.adminLogin;

      const res = await fn(data.username, data.password);
      const payload = res.data.data as AuthTokens;

      if (payload.otp_required && payload.challenge_token) {
        setOtpInput('');
        setOtpChallenge({
          challengeToken: payload.challenge_token,
          studentId: payload.student_id || data.username.toUpperCase(),
          maskedEmail: payload.masked_email || 'your registered email',
          expiresLeft: payload.expires_in_seconds ?? 300,
          cooldownLeft: payload.cooldown_seconds ?? 60,
        });
        setSuccessMsg(payload.message || 'OTP sent successfully.');
        return;
      }

      await completeAuthenticatedLogin(payload);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(e?.response?.data?.error?.message || 'Sign in failed. Please check your credentials.');
    }
  };

  const onVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setServerError('');
    setSuccessMsg('');
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setServerError('Please enter the 6-digit numeric OTP.');
      return;
    }

    setOtpSubmitting(true);
    try {
      const res = await authService.verifyStudentOtp(otpChallenge.challengeToken, otpInput.trim());
      const tokens = res.data.data as AuthTokens;
      await completeAuthenticatedLogin(tokens);
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(ex?.response?.data?.error?.message || 'OTP verification failed.');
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
      const res = await authService.resendStudentOtp(otpChallenge.challengeToken);
      const payload = res.data.data as AuthTokens;
      setOtpInput('');
      setOtpChallenge({
        challengeToken: payload.challenge_token || otpChallenge.challengeToken,
        studentId: payload.student_id || otpChallenge.studentId,
        maskedEmail: payload.masked_email || otpChallenge.maskedEmail,
        expiresLeft: payload.expires_in_seconds ?? 300,
        cooldownLeft: payload.cooldown_seconds ?? 60,
      });
      setSuccessMsg(payload.message || 'OTP sent successfully.');
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(ex?.response?.data?.error?.message || 'Unable to resend OTP.');
    } finally {
      setResending(false);
    }
  };

  const onRegisterSubmit = async (data: RegisterForm) => {
    setServerError('');
    setSuccessMsg('');
    try {
      await authService.studentRegister(data);
      resetRegisterForm();
      setStudentMode('login');
      setValue('username', data.student_id.trim().toUpperCase());
      setValue('password', '');
      setSuccessMsg('Account registered! Sign in now (first-time login skips OTP).');
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(e?.response?.data?.error?.message || 'Registration failed.');
    }
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-teal-50/50 flex items-center justify-center p-4">
      <div className="w-full max-w-md animate-pop-in">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br ${meta.accent} shadow-lg mb-4 transition-all duration-300`}>
            <UtensilsCrossed className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Fastavel Meal Management
          </h1>
          <p className="text-slate-500 text-sm mt-1">Smart Hostel Food Distribution & QR Verification</p>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/60 border border-slate-200/80 p-6 sm:p-8">
          {/* OTP Verification Screen (Second & Subsequent Student Logins) */}
          {otpChallenge ? (
            <div className="space-y-5 animate-pop-in">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Email OTP Verification</h2>
                  <p className="text-xs text-slate-500">
                    Student ID <span className="font-mono font-bold text-slate-700">{otpChallenge.studentId}</span>
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <Mail className="w-3.5 h-3.5 text-emerald-600" />
                  Sent to <span className="font-semibold text-slate-800">{otpChallenge.maskedEmail}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded-md ${
                    otpChallenge.expiresLeft === 0
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  {otpChallenge.expiresLeft === 0 ? 'Expired' : formatCountdown(otpChallenge.expiresLeft)}
                </span>
              </div>

              {successMsg && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={onVerifyOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Enter 6-Digit OTP
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-center font-mono text-xl font-extrabold tracking-[0.45em] text-slate-900 placeholder-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {serverError && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={otpSubmitting || otpChallenge.expiresLeft === 0}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50"
                >
                  {otpSubmitting ? 'Verifying OTP...' : 'Verify & Access Dashboard'}
                </button>
              </form>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setOtpChallenge(null);
                    setOtpInput('');
                    setServerError('');
                    setSuccessMsg('');
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-800"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Login
                </button>

                <button
                  type="button"
                  onClick={onResendOtp}
                  disabled={otpChallenge.cooldownLeft > 0 || resending}
                  className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:text-emerald-800 disabled:text-slate-400"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                  {otpChallenge.cooldownLeft > 0
                    ? `Resend OTP in ${otpChallenge.cooldownLeft}s`
                    : resending
                    ? 'Sending...'
                    : 'Resend OTP'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Role Switcher */}
              <div className="grid grid-cols-3 rounded-2xl bg-slate-100 p-1 mb-6 gap-1">
                {(['student', 'server', 'admin'] as const).map((key) => {
                  const active = portal === key;
                  return (
                    <label
                      key={key}
                      className="cursor-pointer"
                      onClick={() => {
                        setServerError('');
                        setSuccessMsg('');
                        if (key !== 'student') setStudentMode('login');
                      }}
                    >
                      <input {...register('portal')} type="radio" value={key} className="sr-only" />
                      <div
                        className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-bold transition-all ${
                          active
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {portalMeta[key].icon}
                        <span>{portalMeta[key].label}</span>
                      </div>
                    </label>
                  );
                })}
              </div>

              {portal === 'student' && studentMode === 'register' ? (
                <>
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Student Registration</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Unique Student ID & Email required</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentMode('login');
                        setServerError('');
                      }}
                      className="text-xs font-bold text-emerald-700 hover:underline"
                    >
                      Back to Sign In
                    </button>
                  </div>

                  <form onSubmit={handleRegisterSubmit(onRegisterSubmit)} className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Student ID</label>
                        <input
                          {...regField('student_id')}
                          placeholder="24IT101"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        {regErrors.student_id && <p className="text-rose-500 text-[11px] mt-0.5">{regErrors.student_id.message}</p>}
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Full Name</label>
                        <input
                          {...regField('name')}
                          placeholder="Full Name"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        {regErrors.name && <p className="text-rose-500 text-[11px] mt-0.5">{regErrors.name.message}</p>}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Email Address</label>
                      <input
                        {...regField('email')}
                        type="email"
                        placeholder="student@college.edu"
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      {regErrors.email && <p className="text-rose-500 text-[11px] mt-0.5">{regErrors.email.message}</p>}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Department</label>
                        <input
                          {...regField('department')}
                          placeholder="CSE / IT"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        {regErrors.department && <p className="text-rose-500 text-[11px] mt-0.5">{regErrors.department.message}</p>}
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Hostel Name</label>
                        <input
                          {...regField('hostel_name')}
                          placeholder="Emerald Hostel"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        {regErrors.hostel_name && <p className="text-rose-500 text-[11px] mt-0.5">{regErrors.hostel_name.message}</p>}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">Password</label>
                      <input
                        {...regField('password')}
                        type="password"
                        placeholder="Minimum 6 characters"
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      {regErrors.password && <p className="text-rose-500 text-[11px] mt-0.5">{regErrors.password.message}</p>}
                    </div>

                    {serverError && (
                      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{serverError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isRegistering}
                      className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 disabled:opacity-60"
                    >
                      {isRegistering ? 'Creating Account...' : 'Create Student Account'}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <div className="mb-5">
                    <h2 className="text-lg font-bold text-slate-900">{meta.title}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">{meta.subtitle}</p>
                  </div>

                  {successMsg && (
                    <div className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        {meta.usernameLabel}
                      </label>
                      <input
                        {...register('username')}
                        type="text"
                        placeholder={meta.placeholder}
                        autoComplete="username"
                        className={`w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 ${meta.ring} focus:border-transparent transition`}
                      />
                      {errors.username && <p className="text-rose-500 text-xs mt-1">{errors.username.message}</p>}
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          {...register('password')}
                          type={showPass ? 'text' : 'password'}
                          placeholder="Enter your password"
                          autoComplete="current-password"
                          className={`w-full px-4 py-3 pr-11 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 ${meta.ring} focus:border-transparent transition`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                          aria-label="Toggle password visibility"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {errors.password && <p className="text-rose-500 text-xs mt-1">{errors.password.message}</p>}
                    </div>

                    {serverError && (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{serverError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className={`w-full py-3.5 rounded-xl text-white font-bold text-sm shadow-lg transition-all disabled:opacity-60 flex items-center justify-center gap-2 ${meta.btn}`}
                    >
                      {isSubmitting ? (
                        <>
                          <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                          Signing in...
                        </>
                      ) : (
                        `Sign In as ${meta.label}`
                      )}
                    </button>
                  </form>

                  {/* Footer: Register link (for students) + Quick Demo Fill */}
                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                    {portal === 'student' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setStudentMode('register');
                          setServerError('');
                          setSuccessMsg('');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Register Student
                      </button>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        Demo: <span className="font-mono font-semibold text-slate-700">{meta.demoUser}</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={fillDemo}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      Fill Demo
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
