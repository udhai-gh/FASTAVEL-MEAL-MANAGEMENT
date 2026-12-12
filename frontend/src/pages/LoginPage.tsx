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
  SUPER_ADMIN: '/super-admin/dashboard',
  STUDENT: '/student/dashboard',
  FOOD_SERVER: '/server/dashboard',
  ADMIN: '/admin/dashboard',
};

const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin Portal',
  STUDENT: 'Student Portal',
  FOOD_SERVER: 'Food Server Portal',
  ADMIN: 'Catering Admin Portal',
};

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
    <div className="grid grid-cols-6 gap-2">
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
          className={`h-12 w-full rounded-[10px] border text-center font-mono text-lg font-semibold text-[#F2F6F3] transition-all focus:outline-none ${
            hasError
              ? 'border-red-400 bg-red-500/10 focus:ring-2 focus:ring-red-500/25'
              : digit
              ? 'border-[#75E0B0] bg-[#173D30] focus:ring-2 focus:ring-[#75E0B0]/20'
              : 'border-[#2B3B32] bg-[#101916] focus:border-[#75E0B0] focus:ring-2 focus:ring-[#75E0B0]/15'
          }`}
        />
      ))}
    </div>
  );
};

const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [showPass, setShowPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [authSuccess, setAuthSuccess] = useState(false);

  const [viewMode, setViewMode] = useState<'login' | 'otp' | 'forgot_request' | 'forgot_verify'>('login');
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpSubmitting, setOtpSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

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

  if (user && viewMode === 'login' && !authSuccess) {
    return <Navigate to={ROLE_PORTAL_REDIRECTS[user.role] || '/'} replace />;
  }

  const completeAuthenticatedLogin = async (tokens: AuthTokens) => {
    setAuthSuccess(true);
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
      return;
    }
    if (newPassword.length < 6) {
      setServerError('New password must be at least 6 characters.');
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
    <div className="min-h-screen w-full bg-[#101916] text-[#F2F6F3] flex flex-col lg:flex-row">
      {/* Left Editorial Photography Panel */}
      <div className="relative h-56 sm:h-64 lg:h-auto lg:w-[52%] bg-[#0B120F] overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-12 border-b lg:border-b-0 lg:border-r border-[#2B3B32]">
        <img
          src="/images/login-editorial.jpg"
          alt="Curated campus dining bowls on dark walnut table"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B120F] via-[#101916]/55 to-[#0B120F]/70" />

        {/* Top Brand Mark */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-[10px] bg-[#173D30] border border-[#75E0B0]/35 text-[#75E0B0] flex items-center justify-center shadow-lg">
            <UtensilsCrossed className="w-4 h-4" strokeWidth={2.2} />
          </div>
          <div>
            <span className="font-semibold text-base tracking-tight text-[#F2F6F3] block leading-tight">
              Fastavel
            </span>
            <span className="text-[11px] text-[#A9C7B8] block">Midnight Emerald SaaS</span>
          </div>
        </div>

        {/* Bottom Editorial Copy */}
        <div className="relative z-10 max-w-lg hidden lg:block">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#E6AD62] mb-2.5">
            Hospitality &amp; Dining Operations
          </p>
          <h1 className="text-3xl xl:text-4xl font-semibold text-[#F2F6F3] tracking-tight leading-[1.18]">
            Precision meal distribution for modern campuses and caterers.
          </h1>
          <p className="text-sm text-[#A9C7B8] mt-3 leading-relaxed max-w-md">
            Unifying weekly menu planning, dietary preferences, counter verification, and multi-tenant analytics.
          </p>
          <div className="mt-6 pt-5 border-t border-white/10 flex items-center gap-5 text-xs text-[#A1B0A7]">
            <span>4 Role Portals</span>
            <span>•</span>
            <span>Single-Use QR Passes</span>
            <span>•</span>
            <span>Asia/Kolkata (IST)</span>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel with Subtle Ambient Drift */}
      <div className="relative flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 overflow-hidden">
        {/* Subtle restrained ambient backdrop */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-[#173D30]/40 blur-3xl fv-animate-drift" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#75E0B0]/[0.06] blur-3xl fv-animate-drift" />

        <div className="relative z-10 w-full max-w-[420px] bg-[#17231E] border border-[#2B3B32] rounded-xl shadow-[0_12px_36px_rgba(0,0,0,0.4)] p-7 sm:p-9">
          {viewMode === 'login' && (
            <>
              <div className="mb-7">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#173D30] border border-[#75E0B0]/30 text-[#75E0B0] text-[11px] font-semibold uppercase tracking-wide mb-3">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E6AD62]" />
                  Unified Workspace
                </span>
                <h2 className="text-2xl font-semibold text-[#F2F6F3] tracking-tight">
                  Sign in to Fastavel
                </h2>
                <p className="text-sm text-[#A1B0A7] mt-1">
                  Enter your credentials to access your assigned portal.
                </p>
              </div>

              <form onSubmit={handleSubmit(onLoginSubmit)} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-username" className="fv-label">
                    Username or Student ID
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#A1B0A7] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      {...register('username')}
                      type="text"
                      autoComplete="username"
                      placeholder="e.g. 717825F255 or admin"
                      className="fv-input pl-10"
                    />
                  </div>
                  {errors.username && (
                    <p className="text-xs text-red-400 mt-1">{errors.username.message}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="text-xs font-medium text-[#A1B0A7]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setServerError('');
                        setSuccessMsg('');
                        setForgotIdentifier('');
                        setViewMode('forgot_request');
                      }}
                      className="text-xs font-medium text-[#E6AD62] hover:text-[#EDBA76] transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#A1B0A7] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      {...register('password')}
                      type={showPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="fv-input pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#A1B0A7] hover:text-[#F2F6F3]"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-xs text-red-400 mt-1">{errors.password.message}</p>
                  )}
                </div>

                {successMsg && (
                  <div className="flex items-start gap-2 rounded-[10px] bg-[#173D30] border border-[#75E0B0]/35 px-3 py-2.5 text-xs text-[#75E0B0]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {serverError && (
                  <div className="flex items-start gap-2 rounded-[10px] bg-red-500/10 border border-red-500/30 px-3 py-2.5 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || authSuccess}
                  className="fv-btn-primary w-full py-2.5 mt-1"
                >
                  {isSubmitting || authSuccess ? (
                    'Signing in...'
                  ) : (
                    <>
                      Sign In
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </>
          )}

          {viewMode === 'otp' && otpChallenge && (
            <>
              <div className="mb-5">
                <button
                  type="button"
                  onClick={resetToLogin}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1B0A7] hover:text-[#F2F6F3] mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to sign in
                </button>
                <h2 className="text-xl font-semibold text-[#F2F6F3]">Verify Your Identity</h2>
                <p className="text-sm text-[#A1B0A7] mt-1">
                  {otpChallenge.username}
                  {otpChallenge.role ? ` • ${ROLE_LABELS[otpChallenge.role]}` : ''}
                </p>
              </div>

              <div className="flex items-center justify-between rounded-[10px] bg-[#101916] border border-[#2B3B32] px-3.5 py-2.5 mb-5 text-xs">
                <span className="flex items-center gap-1.5 text-[#A1B0A7] truncate">
                  <Mail className="w-3.5 h-3.5 text-[#75E0B0] shrink-0" />
                  Sent to <strong className="text-[#F2F6F3]">{otpChallenge.maskedEmail}</strong>
                </span>
                <span className="flex items-center gap-1 font-mono font-medium text-[#75E0B0] shrink-0 ml-2">
                  <Clock className="w-3.5 h-3.5" />
                  {formatCountdown(otpChallenge.expiresLeft)}
                </span>
              </div>

              <form onSubmit={onVerifyOtp} className="space-y-4">
                <div>
                  <label className="fv-label">6-Digit Verification Code</label>
                  <SixDigitOtpBoxes
                    digits={otpDigits}
                    onChange={setOtpDigits}
                    hasError={!!serverError}
                    disabled={otpSubmitting}
                  />
                </div>

                {successMsg && (
                  <div className="flex items-start gap-2 rounded-[10px] bg-[#173D30] border border-[#75E0B0]/35 px-3 py-2 text-xs text-[#75E0B0]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {serverError && (
                  <div className="flex items-start gap-2 rounded-[10px] bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button type="submit" disabled={otpSubmitting} className="fv-btn-primary w-full py-2.5">
                  {otpSubmitting ? 'Verifying...' : 'Verify & Continue'}
                </button>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={onResendOtp}
                    disabled={otpChallenge.cooldownLeft > 0 || resending}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#75E0B0] hover:underline disabled:text-[#A1B0A7]/50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                    {otpChallenge.cooldownLeft > 0
                      ? `Resend OTP in ${otpChallenge.cooldownLeft}s`
                      : 'Resend OTP'}
                  </button>
                </div>
              </form>
            </>
          )}

          {viewMode === 'forgot_request' && (
            <>
              <div className="mb-5">
                <button
                  type="button"
                  onClick={resetToLogin}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1B0A7] hover:text-[#F2F6F3] mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to sign in
                </button>
                <h2 className="text-xl font-semibold text-[#F2F6F3]">Reset Password</h2>
                <p className="text-sm text-[#A1B0A7] mt-1">
                  Enter your username or registered email to receive a 6-digit verification code.
                </p>
              </div>

              <form onSubmit={onForgotRequest} className="space-y-4">
                <div>
                  <label htmlFor="forgot-identifier" className="fv-label">
                    Username or Email Address
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#A1B0A7] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="forgot-identifier"
                      type="text"
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      placeholder="e.g. 717825F255 or email@college.edu"
                      className="fv-input pl-10"
                    />
                  </div>
                </div>

                {serverError && (
                  <div className="flex items-start gap-2 rounded-[10px] bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button type="submit" disabled={forgotLoading} className="fv-btn-primary w-full py-2.5">
                  {forgotLoading ? 'Sending Code...' : 'Send Reset OTP'}
                </button>
              </form>
            </>
          )}

          {viewMode === 'forgot_verify' && otpChallenge && (
            <>
              <div className="mb-5">
                <button
                  type="button"
                  onClick={resetToLogin}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1B0A7] hover:text-[#F2F6F3] mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to sign in
                </button>
                <h2 className="text-xl font-semibold text-[#F2F6F3]">Set New Password</h2>
                <p className="text-sm text-[#A1B0A7] mt-1">
                  Enter the 6-digit OTP sent to {otpChallenge.maskedEmail}.
                </p>
              </div>

              <form onSubmit={onResetPassword} className="space-y-4">
                <div>
                  <label className="fv-label">6-Digit OTP</label>
                  <SixDigitOtpBoxes
                    digits={otpDigits}
                    onChange={setOtpDigits}
                    hasError={!!serverError}
                    disabled={resetSubmitting}
                  />
                </div>

                <div>
                  <label htmlFor="reset-new-password" className="fv-label">
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#A1B0A7] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reset-new-password"
                      type={showNewPass ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="fv-input pl-10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      aria-label={showNewPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#A1B0A7] hover:text-[#F2F6F3]"
                    >
                      {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {successMsg && (
                  <div className="flex items-start gap-2 rounded-[10px] bg-[#173D30] border border-[#75E0B0]/35 px-3 py-2 text-xs text-[#75E0B0]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {serverError && (
                  <div className="flex items-start gap-2 rounded-[10px] bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button type="submit" disabled={resetSubmitting} className="fv-btn-primary w-full py-2.5">
                  {resetSubmitting ? 'Updating...' : 'Reset Password'}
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
