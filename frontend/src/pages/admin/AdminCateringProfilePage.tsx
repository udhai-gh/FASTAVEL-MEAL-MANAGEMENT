import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Save } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { adminService } from '../../services';
import type { CateringItem } from '../../types';

const AdminCateringProfilePage: React.FC = () => {
  const qc = useQueryClient();
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({ name: '', contact_email: '', contact_phone: '', address: '' });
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
    onError: (err: any) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update catering profile.' });
    },
  });

  if (isLoading) {
    return <div className="h-48 rounded-2xl bg-[#151D27] border border-[#263442] animate-pulse" />;
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#F9FAFB] tracking-tight">Catering Profile & Settings</h1>
        <p className="text-sm text-[#9CA3AF] mt-1">Manage your catering company details and contact information.</p>
      </div>

      <div className="rounded-2xl bg-[#151D27] border border-[#263442] p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#263442] pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#1B2633] border border-[#263442]">
              <Building2 className="w-5 h-5 text-[#34D399]" />
            </div>
            <div>
              <p className="font-mono text-xs text-[#34D399] font-bold">{profile?.code}</p>
              <p className="text-sm text-[#9CA3AF]">Status: {profile?.status}</p>
            </div>
          </div>
        </div>

        {msg && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs ${
              msg.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            {msg.text}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-[#9CA3AF]">Catering Name</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#9CA3AF]">Contact Email</label>
            <input
              value={form.contact_email}
              onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#9CA3AF]">Contact Phone</label>
            <input
              value={form.contact_phone}
              onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#9CA3AF]">Address</label>
            <textarea
              rows={3}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 font-bold text-sm"
          >
            <Save className="w-4 h-4" />
            {saveMut.isPending ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminCateringProfilePage;
