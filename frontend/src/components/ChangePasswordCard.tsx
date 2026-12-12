import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, AlertCircle } from 'lucide-react';

interface ChangePasswordCardProps {
  onSubmit: (currentPassword: string, newPassword: string) => Promise<void>;
  subtitle?: string;
}

const extractErrorMessage = (err: unknown): string => {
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
  return anyErr?.message || 'Failed to update password.';
};

export const ChangePasswordCard: React.FC<ChangePasswordCardProps> = ({
  onSubmit,
  subtitle = 'Update your account password. Minimum 6 characters.',
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Please fill in all password fields.');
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
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Password updated successfully.');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fv-card overflow-hidden">
      <div className="px-6 py-4 border-b border-[#2B3B32] flex items-center gap-3">
        <div className="w-9 h-9 rounded-[10px] bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/25 flex items-center justify-center flex-shrink-0">
          <KeyRound className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#F2F6F3]">Change Password</h3>
          <p className="text-xs text-[#A1B0A7] mt-0.5">{subtitle}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 rounded-[10px] bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="flex items-start gap-2.5 rounded-[10px] bg-[#173D30] border border-[#75E0B0]/35 px-3.5 py-2.5 text-xs text-[#75E0B0]">
            <CheckCircle2 className="w-4 h-4 text-[#75E0B0] flex-shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        <PasswordInput
          id="current-password"
          label="Current Password"
          value={currentPassword}
          onChange={setCurrentPassword}
          visible={showCurrent}
          onToggleVisible={() => setShowCurrent((v) => !v)}
          placeholder="Enter current password"
          autoComplete="current-password"
        />

        <PasswordInput
          id="new-password"
          label="New Password"
          value={newPassword}
          onChange={setNewPassword}
          visible={showNew}
          onToggleVisible={() => setShowNew((v) => !v)}
          placeholder="At least 6 characters"
          autoComplete="new-password"
        />

        <PasswordInput
          id="confirm-password"
          label="Confirm New Password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          visible={showConfirm}
          onToggleVisible={() => setShowConfirm((v) => !v)}
          placeholder="Re-enter new password"
          autoComplete="new-password"
        />

        <div className="pt-2">
          <button type="submit" disabled={submitting} className="fv-btn-primary w-full sm:w-auto">
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Updating...
              </>
            ) : (
              'Update Password'
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

interface PasswordInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggleVisible: () => void;
  placeholder: string;
  autoComplete?: string;
}

const PasswordInput: React.FC<PasswordInputProps> = ({
  id,
  label,
  value,
  onChange,
  visible,
  onToggleVisible,
  placeholder,
  autoComplete,
}) => (
  <div>
    <label htmlFor={id} className="fv-label">
      {label}
    </label>
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="fv-input pr-10"
      />
      <button
        type="button"
        onClick={onToggleVisible}
        aria-label={visible ? `Hide ${label}` : `Show ${label}`}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#A1B0A7] hover:text-[#F2F6F3] transition-colors"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  </div>
);
