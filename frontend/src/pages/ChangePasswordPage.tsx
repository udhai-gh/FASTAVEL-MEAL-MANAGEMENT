import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Send,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { authService, serverService } from '../services';

interface ChangePasswordPageProps {
  role: 'STUDENT' | 'FOOD_SERVER';
}

const extractErrorMessage = (err: unknown, fallback: string): string => {
  const anyErr = err as {
    response?: {
      data?: {
        detail?: { message?: string } | string;
        message?: string;
      };
    };
    message?: string;
  };
  const detail = anyErr?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (detail && typeof detail === 'object' && detail.message) return detail.message;
  if (anyErr?.response?.data?.message) return anyErr.response.data.message;
  return anyErr?.message || fallback;
};

const ChangePasswordPage: React.FC<ChangePasswordPageProps> = ({ role }) => {
  const { user } = useAuth();
  const backPath = role === 'STUDENT' ? '/student/profile' : '/server/profile';

  const [identifier, setIdentifier] = useState('');
  const [displayEmail, setDisplayEmail] = useState('');
  const [profileLoading, setProfileLoading] = useState(role === 'FOOD_SERVER' && !user?.username);

  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (role === 'STUDENT' && user) {
      setIdentifier(user.student_id || user.username || user.email || '');
      setDisplayEmail(user.email || '');
      setProfileLoading(false);
      return;
    }

    if (role === 'FOOD_SERVER') {
      if (user?.role === 'FOOD_SERVER' && (user.server_code || user.username || user.email)) {
        setIdentifier(user.server_code || user.username || user.email || '');
        setDisplayEmail(user.email || '');
        setProfileLoading(false);
        return;
      }

      let active = true;
      setProfileLoading(true);
      serverService
        .getProfile()
        .then((res) => {
          if (!active) return;
          const srv = res.data?.data as { server_code?: string; email?: string } | undefined;
          setIdentifier(srv?.server_code || srv?.email || '');
          setDisplayEmail(srv?.email || '');
        })
        .catch(() => {
          // Allow manual entry if profile fetch fails
        })
        .finally(() => {
          if (active) setProfileLoading(false);
        });
      return () => {
        active = false;
      };
    }
  }, [role, user]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setSuccess(null);

    const target = identifier.trim();
    if (!target) {
      setError(
        role === 'FOOD_SERVER'
          ? 'Please enter your Server Code or registered email.'
          : 'Unable to determine your account ID. Please try again.'
      );
      return;
    }

    setSendingOtp(true);
    try {
      const res = await authService.forgotPassword(target);
      const data = res.data?.data as {
        challenge_token: string;
        masked_email?: string;
        cooldown_seconds?: number;
      };
      setChallengeToken(data.challenge_token);
      setMaskedEmail(data.masked_email || displayEmail || 'your registered email');
      setCooldown(data.cooldown_seconds ?? 60);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to send OTP to your email.'));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (!challengeToken || cooldown > 0) return;
    setError(null);
    setSendingOtp(true);
    try {
      const res = await authService.resendOtp(challengeToken);
      const data = res.data?.data as { cooldown_seconds?: number };
      setCooldown(data?.cooldown_seconds ?? 60);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to resend OTP.'));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!challengeToken) {
      setError('Please request an email OTP first.');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit OTP sent to your email.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await authService.resetPassword(challengeToken, otp.trim(), newPassword);
      setSuccess('Password updated successfully. You can now use your new password on your next login.');
      setChallengeToken(null);
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to verify OTP and update password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <Link
          to={backPath}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#75E0B0] hover:underline transition mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Profile
        </Link>
        <h1 className="text-xl font-semibold text-[#F2F6F3]">Change Password</h1>
        <p className="text-sm text-[#A1B0A7] mt-1">
          Verify your identity with a one-time passcode (OTP) sent to your registered email.
        </p>
      </div>

      <div className="fv-card overflow-hidden">
        <div className="px-6 py-4 border-b border-[#2B3B32] flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#173D30] text-[#75E0B0] flex items-center justify-center flex-shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#F2F6F3]">
              {challengeToken ? 'Enter Email OTP & New Password' : 'Email OTP Verification'}
            </h2>
            <p className="text-xs text-[#A1B0A7] mt-0.5">
              {challengeToken
                ? `Enter the 6-digit OTP sent to ${maskedEmail}`
                : 'We will send a 6-digit verification code to your email.'}
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2.5 rounded-lg bg-[#173D30]/70 border border-[#75E0B0]/35 px-3.5 py-2.5 text-xs text-[#75E0B0]">
              <CheckCircle2 className="w-4 h-4 text-[#75E0B0] flex-shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          {profileLoading ? (
            <div className="fv-skeleton h-20 rounded-lg" />
          ) : !challengeToken ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              {displayEmail ? (
                <div className="flex items-center gap-3 rounded-lg bg-[#101916] border border-[#2B3B32] px-4 py-3">
                  <Mail className="w-4 h-4 text-[#75E0B0] flex-shrink-0" />
                  <div>
                    <p className="text-[11px] font-medium text-[#A1B0A7]">Registered Email</p>
                    <p className="text-sm font-semibold text-[#F2F6F3]">{displayEmail}</p>
                  </div>
                </div>
              ) : (
                <div>
                  <label htmlFor="otp-identifier" className="fv-label">
                    {role === 'FOOD_SERVER' ? 'Server Code or Email' : 'Student ID or Email'}
                  </label>
                  <input
                    id="otp-identifier"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={role === 'FOOD_SERVER' ? 'e.g. server01' : 'e.g. 717825F201'}
                    className="fv-input"
                  />
                </div>
              )}

              <button type="submit" disabled={sendingOtp} className="fv-btn-primary w-full sm:w-auto">
                {sendingOtp ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending OTP...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send OTP to Email
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="email-otp" className="text-xs font-medium text-[#A1B0A7]">
                    6-Digit Email OTP
                  </label>
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={cooldown > 0 || sendingOtp}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#75E0B0] hover:underline disabled:text-[#A1B0A7] transition"
                  >
                    <RefreshCw className={`w-3 h-3 ${sendingOtp ? 'animate-spin' : ''}`} />
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                  </button>
                </div>
                <input
                  id="email-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit OTP"
                  className="fv-input font-mono tracking-widest"
                />
              </div>

              <div>
                <label htmlFor="otp-new-password" className="fv-label">
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="otp-new-password"
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete="new-password"
                    className="fv-input pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Hide New Password' : 'Show New Password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#A1B0A7] hover:text-[#F2F6F3] transition"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="otp-confirm-password" className="fv-label">
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    id="otp-confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    autoComplete="new-password"
                    className="fv-input pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide Confirm New Password' : 'Show Confirm New Password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#A1B0A7] hover:text-[#F2F6F3] transition"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button type="submit" disabled={submitting} className="fv-btn-primary w-full sm:w-auto">
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Updating Password...
                    </>
                  ) : (
                    'Verify OTP & Update Password'
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChallengeToken(null);
                    setOtp('');
                    setError(null);
                  }}
                  className="fv-btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default ChangePasswordPage;
