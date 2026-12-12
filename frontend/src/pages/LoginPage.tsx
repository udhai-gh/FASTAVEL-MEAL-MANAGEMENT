import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services';
import {
  Activity,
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

const FEATURE_HIGHLIGHTS = [
  {
    icon: QrCode,
    title: 'Time-Slotted QR Verification',
    desc: 'Single-use encrypted meal passes prevent duplicate counter collection.',
  },
  {
    icon: ShieldCheck,
    title: 'Multi-Catering Role Isolation',
    desc: 'Automatic routing for Super Admins, Catering Admins, Students, and Servers.',
  },
  {
    icon: Activity,
    title: 'Live Dining & Preference Tracking',
    desc: 'Real-time Veg & Non-Veg counts synchronized across hostel dining halls.',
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
          className={`h-12 w-full rounded-lg border text-center font-mono text-lg font-semibold text-[#1A1D1B] transition-colors focus:outline-none ${
            hasError
              ? 'border-red-400 bg-red-50 focus:ring-2 focus:ring-red-200'
              : digit
              ? 'border-[#172B25] bg-[#DCE8DF]/30 focus:ring-2 focus:ring-[#172B25]/15'
              : 'border-[#D2CFC7] bg-white focus:border-[#172B25] focus:ring-2 focus:ring-[#172B25]/15'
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
    <div className="min-h-screen w-full bg-[#F6F5F0] text-[#1A1D1B] flex flex-col lg:flex-row">
      {/* Left Brand Panel — Deep Forest Green */}
      <div className="lg:w-[46%] xl:w-[44%] bg-[#172B25] text-white px-6 py-8 sm:px-10 lg:px-14 lg:py-12 flex flex-col justify-between relative overflow-hidden">
        {/* Subtle culinary watermark */}
        <div className="pointer-events-none absolute -bottom-16 -right-16 opacity-[0.06]">
          <UtensilsCrossed className="w-72 h-72 text-white" strokeWidth={1.1} />
        </div>

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#DCE8DF] text-[#172B25] flex items-center justify-center">
              <UtensilsCrossed className="w-5 h-5" strokeWidth={2.2} />
            </div>
            <div>
              <span className="font-semibold text-base tracking-tight text-white block leading-tight">
                Fastavel
              </span>
              <span className="text-xs text-[#A9BEB5] block">Meal Management Platform</span>
            </div>
          </div>

          <div className="mt-10 lg:mt-14 max-w-md">
            <p className="text-xs font-medium uppercase tracking-wider text-[#C47A52] mb-2">
              Enterprise Dining Operations
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-snug">
              Structured meal distribution for campus hostels and caterers.
            </h1>
            <p className="text-sm text-[#C3D2CB] mt-3 leading-relaxed">
              Manage daily menus, student preferences, server counters, and single-use QR meal passes from one unified workspace.
            </p>
          </div>

          <div className="mt-8 lg:mt-10 space-y-4 max-w-md">
            {FEATURE_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 p-3.5 rounded-lg bg-white/[0.05] border border-white/10"
                >
                  <div className="w-8 h-8 rounded-md bg-[#DCE8DF] text-[#172B25] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-medium text-white">{item.title}</h2>
                    <p className="text-xs text-[#B6C7C0] mt-0.5 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 mt-10 pt-6 border-t border-white/10 flex items-center justify-between text-xs text-[#A9BEB5]">
          <span>Multi-Catering SaaS</span>
          <span>Asia/Kolkata (IST)</span>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md bg-white border border-[#E4E2DC] rounded-xl shadow-[0_2px_8px_rgba(23,43,37,0.06)] p-6 sm:p-8">
          {viewMode === 'login' && (
            <>
              <div className="mb-6">
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#DCE8DF] text-[#172B25] text-[11px] font-semibold uppercase tracking-wide mb-2">
                  Unified Sign In
                </span>
                <h2 className="text-xl font-semibold text-[#1A1D1B] tracking-tight">
                  Sign in to Fastavel
                </h2>
                <p className="text-sm text-[#5A625D] mt-1">
                  Enter your credentials. You will be routed to your assigned portal automatically.
                </p>
              </div>

              <form onSubmit={handleSubmit(onLoginSubmit)} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-username" className="fv-label">
                    Username or Student ID
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#7B837E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      {...register('username')}
                      type="text"
                      autoComplete="username"
                      placeholder="e.g. 717825F255 or admin"
                      className="fv-input pl-9"
                    />
                  </div>
                  {errors.username && (
                    <p className="text-xs text-red-600 mt-1">{errors.username.message}</p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="text-xs font-medium text-[#5A625D]">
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
                      className="text-xs font-medium text-[#C47A52] hover:text-[#9A5533] transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#7B837E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      {...register('password')}
                      type={showPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="fv-input pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7B837E] hover:text-[#1A1D1B]"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-xs text-red-600 mt-1">{errors.password.message}</p>
                  )}
                </div>

                {successMsg && (
                  <div className="flex items-start gap-2 rounded-lg bg-[#DCE8DF]/60 border border-[#C1D5C6] px-3 py-2.5 text-xs text-[#172B25]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {serverError && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{serverError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || authSuccess}
                  className="fv-btn-primary w-full py-2.5"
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
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A625D] hover:text-[#1A1D1B] mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to sign in
                </button>
                <h2 className="text-xl font-semibold text-[#1A1D1B]">Verify Your Identity</h2>
                <p className="text-sm text-[#5A625D] mt-1">
                  {otpChallenge.username}
                  {otpChallenge.role ? ` • ${ROLE_LABELS[otpChallenge.role]}` : ''}
                </p>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-[#FAFAF7] border border-[#E4E2DC] px-3.5 py-2.5 mb-5 text-xs">
                <span className="flex items-center gap-1.5 text-[#5A625D] truncate">
                  <Mail className="w-3.5 h-3.5 text-[#172B25] shrink-0" />
                  Sent to <strong className="text-[#1A1D1B]">{otpChallenge.maskedEmail}</strong>
                </span>
                <span className="flex items-center gap-1 font-mono font-medium text-[#172B25] shrink-0 ml-2">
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
                  <div className="flex items-start gap-2 rounded-lg bg-[#DCE8DF]/60 border border-[#C1D5C6] px-3 py-2 text-xs text-[#172B25]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {serverError && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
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
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#172B25] hover:underline disabled:text-[#7B837E]"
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
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A625D] hover:text-[#1A1D1B] mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to sign in
                </button>
                <h2 className="text-xl font-semibold text-[#1A1D1B]">Reset Password</h2>
                <p className="text-sm text-[#5A625D] mt-1">
                  Enter your username or registered email to receive a 6-digit verification code.
                </p>
              </div>

              <form onSubmit={onForgotRequest} className="space-y-4">
                <div>
                  <label htmlFor="forgot-identifier" className="fv-label">
                    Username or Email Address
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#7B837E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="forgot-identifier"
                      type="text"
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      placeholder="e.g. 717825F255 or email@college.edu"
                      className="fv-input pl-9"
                    />
                  </div>
                </div>

                {serverError && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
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
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5A625D] hover:text-[#1A1D1B] mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to sign in
                </button>
                <h2 className="text-xl font-semibold text-[#1A1D1B]">Set New Password</h2>
                <p className="text-sm text-[#5A625D] mt-1">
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
                    <Lock className="w-4 h-4 text-[#7B837E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reset-new-password"
                      type={showNewPass ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="fv-input pl-9 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      aria-label={showNewPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7B837E] hover:text-[#1A1D1B]"
                    >
                      {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {successMsg && (
                  <div className="flex items-start gap-2 rounded-lg bg-[#DCE8DF]/60 border border-[#C1D5C6] px-3 py-2 text-xs text-[#172B25]">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {serverError && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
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
