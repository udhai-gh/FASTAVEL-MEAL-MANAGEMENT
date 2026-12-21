import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Save } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { adminService } from '../../services';
import { PageHeader } from '../../components/ui';
import type { CateringItem } from '../../types';

const AdminCateringProfilePage: React.FC = () => {
  const qc = useQueryClient();
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({
    name: '',
    contact_email: '',
    contact_phone: '',
    address: '',
    staff_otp_enabled: false,
  });
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: profile, isLoading } = useQuery<CateringItem>({
    queryKey: ['admin-catering-profile'],
    queryFn: async () => (await adminService.getCateringProfile()).data.data,
  });

  useEffect(() => {
    if (profile) {
      setForm({
        name: profile.name || '',
        contact_email: profile.contact_email || '',
        contact_phone: profile.contact_phone || '',
        address: profile.address || '',
        staff_otp_enabled: Boolean(profile.staff_otp_enabled),
      });
    }
  }, [profile]);

  const saveMut = useMutation({
    mutationFn: () => adminService.updateCateringProfile(form),
    onSuccess: async (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering profile updated.' });
      qc.invalidateQueries({ queryKey: ['admin-catering-profile'] });
      await refreshUser();
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update catering profile.' });
    },
  });

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Catering Profile & Settings"
        description="Manage your catering company details and contact information."
      />

      {isLoading ? (
        <div className="fv-card p-6 space-y-4">
          <div className="fv-skeleton h-10 w-48" />
          <div className="fv-skeleton h-10 w-full" />
          <div className="fv-skeleton h-10 w-full" />
        </div>
      ) : (
        <div className="fv-card p-6 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-[#2B3B32]">
            <div className="w-10 h-10 rounded-lg bg-[#173D30] text-[#75E0B0] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <p className="font-mono text-xs text-[#75E0B0] font-semibold">{profile?.code}</p>
              <p className="text-xs text-[#A1B0A7]">Status: {profile?.status}</p>
            </div>
          </div>

          {msg && (
            <div
              className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                msg.type === 'ok'
                  ? 'bg-[#173D30]/70 border-[#75E0B0]/35 text-[#75E0B0]'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {msg.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{msg.text}</span>
            </div>
          )}

          <div className="space-y-3.5">
            <div>
              <label className="fv-label">Catering Name</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="fv-input"
              />
            </div>
            <div>
              <label className="fv-label">Contact Email</label>
              <input
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                className="fv-input"
              />
            </div>
            <div>
              <label className="fv-label">Contact Phone</label>
              <input
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                className="fv-input"
              />
            </div>
            <div>
              <label className="fv-label">Address</label>
              <textarea
                rows={3}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="fv-input"
              />
            </div>

            <div className="rounded-lg border border-[#2B3B32] bg-[#101916]/60 p-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#F2F6F3]">Admin &amp; Server Email OTP Verification</p>
                <p className="text-xs text-[#A1B0A7] mt-0.5">
                  When enabled, Catering Admin and Food Server logins require email OTP if an email address is available.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={form.staff_otp_enabled}
                  onChange={(e) => setForm({ ...form, staff_otp_enabled: e.target.checked })}
                  className="w-4 h-4 accent-[#75E0B0]"
                />
                <span className="text-xs font-semibold text-[#F2F6F3]">
                  {form.staff_otp_enabled ? 'Enabled' : 'Disabled'}
                </span>
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-[#2B3B32] flex justify-end">
            <button
              type="button"
              onClick={() => saveMut.mutate()}
              disabled={saveMut.isPending}
              className="fv-btn-primary"
            >
              <Save className="w-4 h-4" />
              {saveMut.isPending ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminCateringProfilePage;
