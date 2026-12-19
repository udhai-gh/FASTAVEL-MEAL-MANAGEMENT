import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { superAdminService } from '../../services';
import { ConfirmDialog, EmptyState, PageHeader, TableSkeleton } from '../../components/ui';
import type { CateringAdminItem, CateringItem } from '../../types';

const SuperAdminCateringsPage: React.FC = () => {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [search, setSearch] = useState('');

  const [showCreateCat, setShowCreateCat] = useState(false);
  const [catForm, setCatForm] = useState({
    code: '',
    name: '',
    contact_email: '',
    contact_phone: '',
    address: '',
  });

  const [editCat, setEditCat] = useState<CateringItem | null>(null);
  const [editForm, setEditForm] = useState({
    code: '',
    name: '',
    contact_email: '',
    contact_phone: '',
    address: '',
  });

  const [showCreateAdmin, setShowCreateAdmin] = useState(false);
  const [adminForm, setAdminForm] = useState({
    catering_id: 0,
    username: '',
    email: '',
    name: '',
    password: '',
  });

  const [editAdmin, setEditAdmin] = useState<CateringAdminItem | null>(null);
  const [editAdminForm, setEditAdminForm] = useState({
    catering_id: 0,
    username: '',
    email: '',
    name: '',
    password: '',
  });

  const [confirmToggleCat, setConfirmToggleCat] = useState<CateringItem | null>(null);

  const { data: caterings = [], isLoading } = useQuery<CateringItem[]>({
    queryKey: ['super-admin-caterings'],
    queryFn: async () => (await superAdminService.listCaterings()).data.data,
  });

  const { data: admins = [], isLoading: adminsLoading } = useQuery<CateringAdminItem[]>({
    queryKey: ['super-admin-catering-admins'],
    queryFn: async () => (await superAdminService.listCateringAdmins()).data.data,
  });

  const filteredCaterings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return caterings;
    return caterings.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.contact_email || '').toLowerCase().includes(q)
    );
  }, [caterings, search]);

  const createCatMut = useMutation({
    mutationFn: () => superAdminService.createCatering(catForm),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering created.' });
      setShowCreateCat(false);
      setCatForm({ code: '', name: '', contact_email: '', contact_phone: '', address: '' });
      qc.invalidateQueries({ queryKey: ['super-admin-caterings'] });
      qc.invalidateQueries({ queryKey: ['super-admin-dashboard'] });
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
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
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update catering.' });
    },
  });

  const toggleCatMut = useMutation({
    mutationFn: (id: number) => superAdminService.toggleCateringStatus(id),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering status updated.' });
      setConfirmToggleCat(null);
      qc.invalidateQueries({ queryKey: ['super-admin-caterings'] });
      qc.invalidateQueries({ queryKey: ['super-admin-dashboard'] });
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update status.' });
      setConfirmToggleCat(null);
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
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to assign Catering Admin.' });
    },
  });

  const toggleAdminMut = useMutation({
    mutationFn: (id: number) => superAdminService.toggleCateringAdminStatus(id),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering Admin status updated.' });
      qc.invalidateQueries({ queryKey: ['super-admin-catering-admins'] });
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update Catering Admin status.' });
    },
  });

  const updateAdminMut = useMutation({
    mutationFn: () =>
      superAdminService.updateCateringAdmin(editAdmin!.id, {
        catering_id: editAdminForm.catering_id,
        username: editAdminForm.username,
        email: editAdminForm.email,
        name: editAdminForm.name,
        ...(editAdminForm.password.trim() ? { password: editAdminForm.password.trim() } : {}),
      }),
    onSuccess: (res) => {
      setMsg({ type: 'ok', text: res.data.message || 'Catering Admin updated.' });
      setEditAdmin(null);
      qc.invalidateQueries({ queryKey: ['super-admin-catering-admins'] });
      qc.invalidateQueries({ queryKey: ['super-admin-caterings'] });
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setMsg({ type: 'err', text: err?.response?.data?.error?.message || 'Failed to update Catering Admin.' });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catering Companies"
        description="Create and manage catering tenants, suspend or activate accounts, and assign Catering Admins."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setAdminForm((f) => ({ ...f, catering_id: caterings[0]?.id || 1 }));
                setShowCreateAdmin(true);
              }}
              className="fv-btn-secondary"
            >
              <UserPlus className="w-4 h-4 text-[#75E0B0]" />
              Assign Admin
            </button>
            <button type="button" onClick={() => setShowCreateCat(true)} className="fv-btn-primary">
              <Plus className="w-4 h-4" />
              New Catering
            </button>
          </>
        }
      />

      {msg && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
            msg.type === 'ok'
              ? 'bg-[#173D30]/70 border-[#75E0B0]/35 text-[#75E0B0]'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} className="p-1 opacity-75 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Caterings Table */}
      {isLoading ? (
        <TableSkeleton rows={3} cols={6} />
      ) : (
        <div className="fv-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2B3B32] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#75E0B0]" />
              <h2 className="text-sm font-semibold text-[#F2F6F3]">Registered Caterings</h2>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#A1B0A7]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code or name..."
                className="fv-input pl-9 py-1.5 text-xs"
              />
            </div>
          </div>

          {filteredCaterings.length === 0 ? (
            <EmptyState
              icon={<Building2 className="w-5 h-5" />}
              title="No matching catering companies"
              description="Try clearing your search filter or create a new catering company."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="fv-table-head">
                  <tr>
                    <th className="px-5 py-3">Code</th>
                    <th className="px-5 py-3">Company</th>
                    <th className="px-5 py-3">Contact</th>
                    <th className="px-5 py-3">Capacity</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2B3B32]">
                  {filteredCaterings.map((c) => {
                    const active = c.is_active && c.status === 'ACTIVE';
                    return (
                      <tr key={c.id} className="hover:bg-[#1D2D25]/60 transition-colors">
                        <td className="px-5 py-3.5 font-mono text-xs text-[#75E0B0] font-semibold">
                          {c.code}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#F2F6F3]">{c.name}</p>
                          {c.address && <p className="text-xs text-[#A1B0A7] mt-0.5">{c.address}</p>}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[#A1B0A7]">
                          <div>{c.contact_email || '—'}</div>
                          <div>{c.contact_phone || ''}</div>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[#F2F6F3] tabular-nums">
                          {c.student_count ?? 0} students • {c.server_count ?? 0} servers •{' '}
                          {c.admin_count ?? 0} admins
                        </td>
                        <td className="px-5 py-3.5">
                          {active ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/30">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-red-500/10 text-red-300 border border-red-500/30">
                              <PauseCircle className="w-3.5 h-3.5" /> Suspended
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#2B3B32] bg-[#17231E] text-xs font-medium text-[#F2F6F3] hover:bg-[#1D2D25]"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmToggleCat(c)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border ${
                              active
                                ? 'bg-red-500/10 border-red-500/30 text-red-300 hover:bg-red-500/20'
                                : 'bg-[#173D30] border-[#75E0B0]/35 text-[#75E0B0] hover:bg-[#1E4D3D]'
                            }`}
                          >
                            {active ? (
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Assigned Catering Admins Table */}
      {adminsLoading ? (
        <TableSkeleton rows={3} cols={6} />
      ) : (
        <div className="fv-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2B3B32] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#75E0B0]" />
              <h2 className="text-sm font-semibold text-[#F2F6F3]">Assigned Catering Admins</h2>
            </div>
            <span className="text-xs text-[#A1B0A7] tabular-nums">{admins.length} admins</span>
          </div>
          {admins.length === 0 ? (
            <EmptyState
              icon={<UserPlus className="w-5 h-5" />}
              title="No catering admins assigned"
              description="Use Assign Admin to create a tenant administrator account."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="fv-table-head">
                  <tr>
                    <th className="px-5 py-3">Admin Name</th>
                    <th className="px-5 py-3">Username</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Assigned Catering</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2B3B32]">
                  {admins.map((a) => (
                    <tr key={a.id} className="hover:bg-[#1D2D25]/60 transition-colors">
                      <td className="px-5 py-3.5 font-medium text-[#F2F6F3]">{a.name}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-[#75E0B0] font-semibold">
                        {a.username}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#A1B0A7]">{a.email}</td>
                      <td className="px-5 py-3.5 text-xs text-[#F2F6F3]">
                        {a.catering_name}{' '}
                        <span className="text-[#A1B0A7] font-mono">({a.catering_code})</span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-medium ${
                            a.is_active
                              ? 'bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/30'
                              : 'bg-red-500/10 text-red-300 border border-red-500/30'
                          }`}
                        >
                          {a.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditAdmin(a);
                            setEditAdminForm({
                              catering_id: a.catering_id,
                              username: a.username,
                              email: a.email,
                              name: a.name,
                              password: '',
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#2B3B32] bg-[#17231E] text-xs font-medium text-[#F2F6F3] hover:bg-[#1D2D25]"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleAdminMut.mutate(a.id)}
                          className="px-2.5 py-1.5 rounded-md border border-[#2B3B32] bg-[#17231E] text-xs font-medium text-[#F2F6F3] hover:bg-[#1D2D25]"
                        >
                          {a.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Catering Modal */}
      {showCreateCat && (
        <div className="fixed inset-0 z-50 bg-[#0B120F]/80 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#17231E] border border-[#2B3B32] shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F2F6F3]">Create Catering Company</h3>
              <button
                type="button"
                onClick={() => setShowCreateCat(false)}
                className="text-[#A1B0A7]/70 hover:text-[#F2F6F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="fv-label">Catering Code</label>
                <input
                  placeholder="e.g. KCE_NORTH"
                  value={catForm.code}
                  onChange={(e) => setCatForm({ ...catForm, code: e.target.value })}
                  className="fv-input font-mono"
                />
              </div>
              <div>
                <label className="fv-label">Company Name</label>
                <input
                  placeholder="Company Name"
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Contact Email</label>
                <input
                  placeholder="Contact Email"
                  value={catForm.contact_email}
                  onChange={(e) => setCatForm({ ...catForm, contact_email: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Contact Phone</label>
                <input
                  placeholder="Contact Phone"
                  value={catForm.contact_phone}
                  onChange={(e) => setCatForm({ ...catForm, contact_phone: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Address</label>
                <input
                  placeholder="Address"
                  value={catForm.address}
                  onChange={(e) => setCatForm({ ...catForm, address: e.target.value })}
                  className="fv-input"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#2B3B32]">
              <button type="button" onClick={() => setShowCreateCat(false)} className="fv-btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => createCatMut.mutate()}
                disabled={createCatMut.isPending}
                className="fv-btn-primary"
              >
                {createCatMut.isPending ? 'Creating...' : 'Create Catering'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Catering Modal */}
      {editCat && (
        <div className="fixed inset-0 z-50 bg-[#0B120F]/80 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#17231E] border border-[#2B3B32] shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F2F6F3]">Edit {editCat.code}</h3>
              <button
                type="button"
                onClick={() => setEditCat(null)}
                className="text-[#A1B0A7]/70 hover:text-[#F2F6F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="fv-label">Catering Code</label>
                <input
                  placeholder="Catering Code (e.g. KCE_NORTH)"
                  value={editForm.code}
                  onChange={(e) => setEditForm({ ...editForm, code: e.target.value })}
                  className="fv-input font-mono"
                />
              </div>
              <div>
                <label className="fv-label">Company Name</label>
                <input
                  placeholder="Company Name"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Contact Email</label>
                <input
                  placeholder="Contact Email"
                  value={editForm.contact_email}
                  onChange={(e) => setEditForm({ ...editForm, contact_email: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Contact Phone</label>
                <input
                  placeholder="Contact Phone"
                  value={editForm.contact_phone}
                  onChange={(e) => setEditForm({ ...editForm, contact_phone: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Address</label>
                <input
                  placeholder="Address"
                  value={editForm.address}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  className="fv-input"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#2B3B32]">
              <button type="button" onClick={() => setEditCat(null)} className="fv-btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => updateCatMut.mutate()}
                disabled={updateCatMut.isPending}
                className="fv-btn-primary"
              >
                {updateCatMut.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Catering Admin Modal */}
      {showCreateAdmin && (
        <div className="fixed inset-0 z-50 bg-[#0B120F]/80 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#17231E] border border-[#2B3B32] shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F2F6F3]">Assign Catering Admin</h3>
              <button
                type="button"
                onClick={() => setShowCreateAdmin(false)}
                className="text-[#A1B0A7]/70 hover:text-[#F2F6F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="fv-label">Catering Company</label>
                <select
                  value={adminForm.catering_id}
                  onChange={(e) => setAdminForm({ ...adminForm, catering_id: Number(e.target.value) })}
                  className="fv-input"
                >
                  {caterings.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="fv-label">Admin Full Name</label>
                <input
                  placeholder="Admin Full Name"
                  value={adminForm.name}
                  onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Username</label>
                <input
                  placeholder="Username"
                  value={adminForm.username}
                  onChange={(e) => setAdminForm({ ...adminForm, username: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Email</label>
                <input
                  placeholder="Email"
                  type="email"
                  value={adminForm.email}
                  onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Initial Password (min 6 chars)</label>
                <input
                  placeholder="Initial Password"
                  type="password"
                  value={adminForm.password}
                  onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
                  className="fv-input"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#2B3B32]">
              <button
                type="button"
                onClick={() => setShowCreateAdmin(false)}
                className="fv-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => createAdminMut.mutate()}
                disabled={createAdminMut.isPending}
                className="fv-btn-primary"
              >
                {createAdminMut.isPending ? 'Assigning...' : 'Assign Admin'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Catering Admin Modal */}
      {editAdmin && (
        <div className="fixed inset-0 z-50 bg-[#0B120F]/80 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#17231E] border border-[#2B3B32] shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F2F6F3]">Edit Catering Admin</h3>
              <button
                type="button"
                onClick={() => setEditAdmin(null)}
                className="text-[#A1B0A7]/70 hover:text-[#F2F6F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="fv-label">Assigned Catering</label>
                <select
                  value={editAdminForm.catering_id}
                  onChange={(e) =>
                    setEditAdminForm({ ...editAdminForm, catering_id: Number(e.target.value) })
                  }
                  className="fv-input"
                >
                  {caterings.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="fv-label">Admin Full Name</label>
                <input
                  placeholder="Admin Full Name"
                  value={editAdminForm.name}
                  onChange={(e) => setEditAdminForm({ ...editAdminForm, name: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Username</label>
                <input
                  placeholder="Username"
                  value={editAdminForm.username}
                  onChange={(e) => setEditAdminForm({ ...editAdminForm, username: e.target.value })}
                  className="fv-input font-mono"
                />
              </div>
              <div>
                <label className="fv-label">Email</label>
                <input
                  placeholder="Email"
                  type="email"
                  value={editAdminForm.email}
                  onChange={(e) => setEditAdminForm({ ...editAdminForm, email: e.target.value })}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Reset Password (optional)</label>
                <input
                  placeholder="Leave blank to keep unchanged"
                  type="password"
                  value={editAdminForm.password}
                  onChange={(e) => setEditAdminForm({ ...editAdminForm, password: e.target.value })}
                  className="fv-input"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#2B3B32]">
              <button
                type="button"
                onClick={() => setEditAdmin(null)}
                className="fv-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => updateAdminMut.mutate()}
                disabled={updateAdminMut.isPending}
                className="fv-btn-primary"
              >
                {updateAdminMut.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmToggleCat}
        title={
          confirmToggleCat?.is_active && confirmToggleCat?.status === 'ACTIVE'
            ? `Suspend ${confirmToggleCat.name}?`
            : `Activate ${confirmToggleCat?.name}?`
        }
        description={
          confirmToggleCat?.is_active && confirmToggleCat?.status === 'ACTIVE'
            ? 'Suspending this catering company will temporarily block logins for its students, servers, and admins.'
            : 'Activating this catering company will restore portal access for its users.'
        }
        confirmLabel={
          confirmToggleCat?.is_active && confirmToggleCat?.status === 'ACTIVE'
            ? 'Suspend Catering'
            : 'Activate Catering'
        }
        variant={
          confirmToggleCat?.is_active && confirmToggleCat?.status === 'ACTIVE' ? 'danger' : 'primary'
        }
        loading={toggleCatMut.isPending}
        onConfirm={() => confirmToggleCat && toggleCatMut.mutate(confirmToggleCat.id)}
        onCancel={() => setConfirmToggleCat(null)}
      />
    </div>
  );
};

export default SuperAdminCateringsPage;
