import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, AlertCircle, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import type { AuthTokens } from '../types';

interface ChangePasswordPageProps {
  role: 'STUDENT' | 'FOOD_SERVER';
}

const ChangePasswordPage: React.FC<ChangePasswordPageProps> = ({ role }) => {
  const { user, login } = useAuth();
  const isAuthenticatedForRole = !!user && user.role === role;
  const backPath = role === 'STUDENT' ? '/student/profile' : '/server/profile';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!username.trim() || !password) {
      setAuthError('Please enter your username/code and password.');
      return;
    }

    setAuthLoading(true);
    try {
      const res =
        role === 'FOOD_SERVER'
          ? await authService.serverLogin(username.trim(), password)
          : await authService.studentLogin(username.trim(), password);
      const data = res.data?.data as AuthTokens | undefined;
      if (!data?.access_token) {
        setAuthError('Authentication failed. Please check your credentials.');
        return;
      }
      await login(data);
      setPassword('');
    } catch (err: unknown) {
      const anyErr = err as {
        response?: { data?: { detail?: { message?: string } | string; message?: string } };
      };
      const detail = anyErr?.response?.data?.detail;
      const msg =
        (typeof detail === 'string' ? detail : detail?.message) ||
        anyErr?.response?.data?.message ||
        'Invalid credentials.';
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="max-w-xl space-y-6 animate-fade-slide-up">
      <div className="flex items-center justify-between gap-4">
        <div>
          <Link
            to={backPath}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#34D399] hover:text-[#10B981] transition mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Profile
          </Link>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Change Password</h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            {isAuthenticatedForRole
              ? 'Verify your current password to set a new password.'
              : 'Authentication is required before changing your password.'}
          </p>
        </div>
      </div>

      {!isAuthenticatedForRole ? (
        <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg shadow-black/25 overflow-hidden">
          <div className="px-6 py-5 border-b border-[#263442] flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#34D399]" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#F9FAFB]">Authenticate Account</h2>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                {role === 'FOOD_SERVER'
                  ? 'Sign in with your Food Server code or email to continue.'
                  : 'Sign in with your Student ID to continue.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAuthenticate} className="p-6 space-y-4">
            {authError && (
              <div className="flex items-start gap-2.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                <AlertCircle className="w-4 h-4 text-[#EF4444] flex-shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <div>
              <label htmlFor="auth-username" className="block text-xs font-semibold text-[#9CA3AF] mb-1.5">
                {role === 'FOOD_SERVER' ? 'Server Code or Email' : 'Student ID or Email'}
              </label>
              <input
                id="auth-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={role === 'FOOD_SERVER' ? 'e.g. server01' : 'e.g. 717825F201'}
                autoComplete="username"
                className="w-full rounded-xl bg-[#111820] border border-[#263442] px-3.5 py-2.5 text-sm text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981] transition"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-[#9CA3AF] mb-1.5">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                className="w-full rounded-xl bg-[#111820] border border-[#263442] px-3.5 py-2.5 text-sm text-[#F9FAFB] placeholder-[#6B7280] focus:outline-none focus:border-[#10B981] transition"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={authLoading}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 text-sm font-bold shadow-lg shadow-emerald-950/40 hover:brightness-110 transition disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {authLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    Authenticate & Continue
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <ChangePasswordCard
          onSubmit={async (currentPassword, newPassword) => {
            await authService.changePassword(currentPassword, newPassword);
          }}
        />
      )}
    </div>
  );
};

export default ChangePasswordPage;
