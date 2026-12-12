import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Edit3, PauseCircle, PlayCircle, Plus, UserPlus, X } from 'lucide-react';
import { superAdminService } from '../../services';
import type { CateringAdminItem, CateringItem } from '../../types';

const SuperAdminCateringsPage: React.FC = () => {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showCreateCat, setShowCreateCat] = useState(false);
  const [catForm, setCatForm] = useState({ code: '', name: '', contact_email: '', contact_phone: '', address: '' });

  const [editCat, setEditCat] = useState<CateringItem | null>(null);
  const [editForm, setEditForm] = useState({ code: '', name: '', contact_email: '', contact_phone: '', address: '' });

  const [showCreateAdmin, setShowCreateAdmin] = useState(false);
  const [adminForm, setAdminForm] = useState({ catering_id: 0, username: '', email: '', name: '', password: '' });

  const { data: caterings = [], isLoading } = useQuery<CateringItem[]>({
    queryKey: ['super-admin-caterings'],
    queryFn: async () => (await superAdminService.listCaterings()).data.data,
  });

  const { data: admins = [] } = useQuery<CateringAdminItem[]>({
    queryKey: ['super-admin-catering-admins'],
    queryFn: async () => (await superAdminService.listCateringAdmins()).data.data,
  });

  const createCatMut = useMutation({
    mutationFn: () => superAdminService.createCatering(catForm),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering created.' });
      setShowCreateCat(false);
      setCatForm({ code: '', name: '', contact_email: '', contact_phone: '', address: '' });
      qc.invalidateQueries({ queryKey: ['super-admin-caterings'] });
      qc.invalidateQueries({ queryKey: ['super-admin-dashboard'] });
    },
    onError: (err: any) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to create catering.' });
    },
  });

  const updateCatMut = useMutation({
    mutationFn: () => superAdminService.updateCatering(editCat!.id, editForm),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering updated.' });
      setEditCat(null);
      qc.invalidateQueries({ queryKey: ['super-admin-caterings'] });
    },
    onError: (err: any) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update catering.' });
    },
  });

  const toggleCatMut = useMutation({
    mutationFn: (id: number) => superAdminService.toggleCateringStatus(id),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering status updated.' });
      qc.invalidateQueries({ queryKey: ['super-admin-caterings'] });
      qc.invalidateQueries({ queryKey: ['super-admin-dashboard'] });
    },
    onError: (err: any) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update status.' });
    },
  });

  const createAdminMut = useMutation({
    mutationFn: () => superAdminService.createCateringAdmin(adminForm),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering Admin assigned.' });
      setShowCreateAdmin(false);
      setAdminForm({ catering_id: 0, username: '', email: '', name: '', password: '' });
      qc.invalidateQueries({ queryKey: ['super-admin-catering-admins'] });
      qc.invalidateQueries({ queryKey: ['super-admin-caterings'] });
    },
    onError: (err: any) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to assign Catering Admin.' });
    },
  });

  const toggleAdminMut = useMutation({
    mutationFn: (id: number) => superAdminService.toggleCateringAdminStatus(id),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering Admin status updated.' });
      qc.invalidateQueries({ queryKey: ['super-admin-catering-admins'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB] tracking-tight">Catering Companies</h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Create and manage catering companies, suspend/activate tenants, and assign Catering Admins.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setAdminForm((f) => ({ ...f, catering_id: caterings[0]?.id || 1 }));
              setShowCreateAdmin(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B2633] border border-[#263442] text-[#F9FAFB] font-semibold text-sm hover:bg-[#223041] transition"
          >
            <UserPlus className="w-4 h-4 text-[#34D399]" />
            Assign Admin
          </button>
          <button
            onClick={() => setShowCreateCat(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 font-bold text-sm hover:opacity-95 transition"
          >
            <Plus className="w-4 h-4" />
            New Catering
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm flex items-center justify-between ${
            msg.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="text-xs opacity-75 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Caterings Table */}
      <div className="rounded-2xl bg-[#151D27] border border-[#263442] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#263442] flex items-center gap-2">
          <Building2 className="w-4 h-4 text-[#34D399]" />
          <h2 className="text-base font-bold text-[#F9FAFB]">Registered Caterings</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#111820] text-[#9CA3AF] text-xs uppercase">
              <tr>
                <th className="px-6 py-3">Code</th>
                <th className="px-6 py-3">Company</th>
                <th className="px-6 py-3">Contact</th>
                <th className="px-6 py-3">Counts</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263442]">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-[#9CA3AF]">
                    Loading caterings...
                  </td>
                </tr>
              ) : (
                caterings.map((c) => (
                  <tr key={c.id} className="hover:bg-[#1B2633]/40">
                    <td className="px-6 py-4 font-mono text-xs text-[#34D399] font-bold">{c.code}</td>
                    <td className="px-6 py-4">
                      <p className="font-semibold text-[#F9FAFB]">{c.name}</p>
                      {c.address && <p className="text-xs text-[#9CA3AF] mt-0.5">{c.address}</p>}
                    </td>
                    <td className="px-6 py-4 text-xs text-[#9CA3AF]">
                      <div>{c.contact_email || '—'}</div>
                      <div>{c.contact_phone || ''}</div>
                    </td>
                    <td className="px-6 py-4 text-xs text-[#F9FAFB]">
                      {c.student_count ?? 0} students • {c.server_count ?? 0} servers • {c.admin_count ?? 0} admins
                    </td>
                    <td className="px-6 py-4">
                      {c.is_active && c.status === 'ACTIVE' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3.5 h-3.5" /> ACTIVE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-500/15 text-red-300 border border-red-500/30">
                          <PauseCircle className="w-3.5 h-3.5" /> SUSPENDED
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right space-x-2">
                      <button
                        onClick={() => {
                          setEditCat(c);
                          setEditForm({
                            code: c.code,
                            name: c.name,
                            contact_email: c.contact_email || '',
                            contact_phone: c.contact_phone || '',
                            address: c.address || '',
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-xs font-semibold text-[#F9FAFB] hover:bg-[#263442]"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        onClick={() => toggleCatMut.mutate(c.id)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          c.is_active && c.status === 'ACTIVE'
                            ? 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/20'
                            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                        }`}
                      >
                        {c.is_active && c.status === 'ACTIVE' ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" /> Suspend
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" /> Activate
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Catering Admins Table */}
      <div className="rounded-2xl bg-[#151D27] border border-[#263442] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#263442] flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#34D399]" />
          <h2 className="text-base font-bold text-[#F9FAFB]">Assigned Catering Admins</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#111820] text-[#9CA3AF] text-xs uppercase">
              <tr>
                <th className="px-6 py-3">Admin Name</th>
                <th className="px-6 py-3">Username</th>
                <th className="px-6 py-3">Email</th>
                <th className="px-6 py-3">Assigned Catering</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263442]">
              {admins.map((a) => (
                <tr key={a.id} className="hover:bg-[#1B2633]/40">
                  <td className="px-6 py-3.5 font-semibold text-[#F9FAFB]">{a.name}</td>
                  <td className="px-6 py-3.5 font-mono text-xs text-[#34D399]">{a.username}</td>
                  <td className="px-6 py-3.5 text-xs text-[#9CA3AF]">{a.email}</td>
                  <td className="px-6 py-3.5 text-xs text-[#F9FAFB]">
                    {a.catering_name} <span className="text-[#9CA3AF]">({a.catering_code})</span>
                  </td>
                  <td className="px-6 py-3.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        a.is_active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
                      }`}
                    >
                      {a.is_active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <button
                      onClick={() => toggleAdminMut.mutate(a.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-xs font-semibold text-[#F9FAFB] hover:bg-[#263442]"
                    >
                      {a.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Catering Modal */}
      {showCreateCat && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#151D27] border border-[#263442] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F9FAFB]">Create Catering Company</h3>
              <button onClick={() => setShowCreateCat(false)} className="text-[#9CA3AF] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                placeholder="Catering Code (e.g. KCE_NORTH)"
                value={catForm.code}
                onChange={(e) => setCatForm({ ...catForm, code: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Company Name"
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Contact Email"
                value={catForm.contact_email}
                onChange={(e) => setCatForm({ ...catForm, contact_email: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Contact Phone"
                value={catForm.contact_phone}
                onChange={(e) => setCatForm({ ...catForm, contact_phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Address"
                value={catForm.address}
                onChange={(e) => setCatForm({ ...catForm, address: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowCreateCat(false)}
                className="px-4 py-2 rounded-xl bg-[#1B2633] text-sm text-[#9CA3AF]"
              >
                Cancel
              </button>
              <button
                onClick={() => createCatMut.mutate()}
                disabled={createCatMut.isPending}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 font-bold text-sm"
              >
                {createCatMut.isPending ? 'Creating...' : 'Create Catering'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Catering Modal */}
      {editCat && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#151D27] border border-[#263442] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F9FAFB]">Edit {editCat.code}</h3>
              <button onClick={() => setEditCat(null)} className="text-[#9CA3AF] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-[#9CA3AF]">Catering Code</label>
                <input
                  placeholder="Catering Code (e.g. KCE_NORTH)"
                  value={editForm.code}
                  onChange={(e) => setEditForm({ ...editForm, code: e.target.value })}
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm font-mono text-[#34D399]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#9CA3AF]">Company Name</label>
                <input
                  placeholder="Company Name"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
                />
              </div>
              <input
                placeholder="Contact Email"
                value={editForm.contact_email}
                onChange={(e) => setEditForm({ ...editForm, contact_email: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Contact Phone"
                value={editForm.contact_phone}
                onChange={(e) => setEditForm({ ...editForm, contact_phone: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Address"
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setEditCat(null)} className="px-4 py-2 rounded-xl bg-[#1B2633] text-sm text-[#9CA3AF]">
                Cancel
              </button>
              <button
                onClick={() => updateCatMut.mutate()}
                disabled={updateCatMut.isPending}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 font-bold text-sm"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Catering Admin Modal */}
      {showCreateAdmin && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#151D27] border border-[#263442] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F9FAFB]">Assign Catering Admin</h3>
              <button onClick={() => setShowCreateAdmin(false)} className="text-[#9CA3AF] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <select
                value={adminForm.catering_id}
                onChange={(e) => setAdminForm({ ...adminForm, catering_id: Number(e.target.value) })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              >
                {caterings.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
              <input
                placeholder="Admin Full Name"
                value={adminForm.name}
                onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Username"
                value={adminForm.username}
                onChange={(e) => setAdminForm({ ...adminForm, username: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Email"
                type="email"
                value={adminForm.email}
                onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
              <input
                placeholder="Initial Password (min 6 chars)"
                type="password"
                value={adminForm.password}
                onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowCreateAdmin(false)}
                className="px-4 py-2 rounded-xl bg-[#1B2633] text-sm text-[#9CA3AF]"
              >
                Cancel
              </button>
              <button
                onClick={() => createAdminMut.mutate()}
                disabled={createAdminMut.isPending}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 font-bold text-sm"
              >
                {createAdminMut.isPending ? 'Assigning...' : 'Assign Admin'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminCateringsPage;
