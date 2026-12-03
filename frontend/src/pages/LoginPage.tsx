import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  User as UserIcon,
  UtensilsCrossed,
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

interface OtpChallengeState {
  challengeToken: string;
  username: string;
  role?: UserRole;
  maskedEmail: string;
  expiresLeft: number;
  cooldownLeft: number;
}

const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [showPass, setShowPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Active sub-screen state: login | otp | forgot_request | forgot_verify
  const [viewMode, setViewMode] = useState<'login' | 'otp' | 'forgot_request' | 'forgot_verify'>('login');
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [otpInput, setOtpInput] = useState('');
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

  // Redirect authenticated users directly to their assigned portal
  if (user && viewMode === 'login') {
    return <Navigate to={ROLE_PORTAL_REDIRECTS[user.role] || '/'} replace />;
  }

  const completeAuthenticatedLogin = async (tokens: AuthTokens) => {
    await login(tokens);
    const target = tokens.redirect_to || ROLE_PORTAL_REDIRECTS[tokens.role] || '/';
    navigate(target, { replace: true });
  };

  const onLoginSubmit = async (data: LoginForm) => {
    setServerError('');
    setSuccessMsg('');
    try {
      const res = await authService.login(data.username, data.password);
      const payload = res.data.data as AuthTokens;

      if (payload.otp_required && payload.challenge_token) {
        setOtpInput('');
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
      const res = await authService.verifyOtp(otpChallenge.challengeToken, otpInput.trim());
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
      const res = await authService.resendOtp(otpChallenge.challengeToken);
      const payload = res.data.data as AuthTokens;
      setOtpInput('');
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
      return;
    }

    setForgotLoading(true);
    try {
      const res = await authService.forgotPassword(forgotIdentifier.trim());
      const payload = res.data.data as AuthTokens;
      setOtpInput('');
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
    } finally {
      setForgotLoading(false);
    }
  };

  const onResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setServerError('');
    setSuccessMsg('');
    if (!/^\d{6}$/.test(otpInput.trim())) {
      setServerError('Please enter the 6-digit numeric OTP.');
      return;
    }
    if (newPassword.length < 6) {
      setServerError('New password must be at least 6 characters.');
      return;
    }

    setResetSubmitting(true);
    try {
      const res = await authService.resetPassword(
        otpChallenge.challengeToken,
        otpInput.trim(),
        newPassword
      );
      const resetUsername = res.data.data?.username || otpChallenge.username;
      setOtpChallenge(null);
      setOtpInput('');
      setNewPassword('');
      setViewMode('login');
      setValue('username', resetUsername);
      setValue('password', '');
      setSuccessMsg('Password updated successfully. You can now log in.');
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { error?: { message?: string } } } };
      setServerError(ex?.response?.data?.error?.message || 'Unable to reset password.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const resetToLogin = () => {
    setViewMode('login');
    setOtpChallenge(null);
    setOtpInput('');
    setNewPassword('');
    setServerError('');
    setSuccessMsg('');
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-teal-50/50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md animate-pop-in">
        {/* Application Header */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-600/20 mb-4">
            <UtensilsCrossed className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Fastavel Meal Management
          </h1>
          <p className="text-slate-500 text-sm mt-1">Sign in to access your hostel meal portal</p>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/60 border border-slate-200/80 p-6 sm:p-8 transition-all duration-300">
          {viewMode === 'otp' && otpChallenge ? (
            /* ── EMAIL OTP VERIFICATION (ALL ROLES, 2ND+ LOGIN) ────────────────────── */
            <div className="space-y-5 animate-pop-in">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Email OTP Verification</h2>
                  <p className="text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-700">{otpChallenge.username}</span>
                    {otpChallenge.role && (
                      <span className="ml-1.5 text-emerald-700 font-semibold">
                        ({ROLE_LABELS[otpChallenge.role]})
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600 truncate">
                  <Mail className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span className="truncate">
                    Sent to <span className="font-semibold text-slate-800">{otpChallenge.maskedEmail}</span>
                  </span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded-md flex-shrink-0 ${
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
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {otpSubmitting ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      Verifying OTP...
                    </>
                  ) : (
                    'Verify & Continue'
                  )}
                </button>
              </form>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={resetToLogin}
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
          ) : viewMode === 'forgot_request' ? (
            /* ── FORGOT PASSWORD STEP 1 ────────────────────────────────────────────── */
            <div className="space-y-5 animate-pop-in">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Forgot Password</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter your username or registered email to receive a 6-digit verification code.
                </p>
              </div>

              <form onSubmit={onForgotRequest} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Username or Email
                  </label>
                  <input
                    type="text"
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    placeholder="Enter username or email"
                    autoFocus
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition"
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
                  disabled={forgotLoading}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {forgotLoading ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      Sending OTP...
                    </>
                  ) : (
                    'Send Verification OTP'
                  )}
                </button>
              </form>

              <div className="pt-2 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={resetToLogin}
                  className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-800"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Login
                </button>
              </div>
            </div>
          ) : viewMode === 'forgot_verify' && otpChallenge ? (
            /* ── FORGOT PASSWORD STEP 2: OTP + NEW PASSWORD ────────────────────────── */
            <div className="space-y-5 animate-pop-in">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Reset Password</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter the OTP sent to <span className="font-semibold text-slate-700">{otpChallenge.maskedEmail}</span>
                </p>
              </div>

              {successMsg && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={onResetPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    6-Digit OTP
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-center font-mono text-lg font-extrabold tracking-[0.4em] text-slate-900 placeholder-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full px-4 py-3 pr-11 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      aria-label="Toggle new password visibility"
                    >
                      {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {serverError && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={resetSubmitting || otpChallenge.expiresLeft === 0}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {resetSubmitting ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      Resetting Password...
                    </>
                  ) : (
                    'Reset Password'
                  )}
                </button>
              </form>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={resetToLogin}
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
            /* ── UNIFIED LOGIN VIEW (USERNAME, PASSWORD, FORGOT PASSWORD, LOGIN) ──── */
            <>
              {successMsg && (
                <div className="mb-4 flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit(onLoginSubmit)} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      {...register('username')}
                      type="text"
                      placeholder="Enter your username"
                      autoComplete="username"
                      className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition"
                    />
                  </div>
                  {errors.username && <p className="text-rose-500 text-xs mt-1">{errors.username.message}</p>}
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      {...register('password')}
                      type={showPass ? 'text' : 'password'}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full pl-10 pr-11 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && <p className="text-rose-500 text-xs mt-1">{errors.password.message}</p>}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setServerError('');
                      setSuccessMsg('');
                      setForgotIdentifier('');
                      setViewMode('forgot_request');
                    }}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline transition-colors"
                  >
                    Forgot Password?
                  </button>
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
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    'Login'
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
