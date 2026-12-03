import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { AlertTriangle, Plus, ToggleLeft, ToggleRight, Trash2, X } from 'lucide-react';
import type { AdminServer } from '../../types';

const AdminServersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ server_code: '', email: '', name: '', counter_name: 'Main Counter', password: '' });
  const [errMsg, setErrMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminServer | null>(null);
  const [deleteErr, setDeleteErr] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-servers'],
    queryFn: () => adminService.listServers().then((r) => r.data.data as AdminServer[]),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      adminService.createServer({
        ...form,
        email: form.email.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-servers'] });
      setModalOpen(false);
      setForm({ server_code: '', email: '', name: '', counter_name: 'Main Counter', password: '' });
      setErrMsg('');
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrMsg(e?.response?.data?.error?.message || 'Unable to create server.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => adminService.toggleServerStatus(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-servers'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminService.deleteServer(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-servers'] });
      setDeleteTarget(null);
      setDeleteErr('');
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setDeleteErr(e?.response?.data?.error?.message || 'Unable to delete food server.');
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Food Servers</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage dining counter staff credentials & status</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          Add Food Server
        </button>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading servers...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Server Code', 'Name', 'Email', 'Counter', 'Status', 'Actions'].map((h) => (
                    <th key={h} className="text-left px-5 py-3.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.map((srv) => (
                  <tr key={srv.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono font-bold text-slate-900">{srv.server_code}</td>
                    <td className="px-5 py-3.5 font-semibold text-slate-800">{srv.name}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{srv.email}</td>
                    <td className="px-5 py-3.5 text-slate-600">{srv.counter_name}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          srv.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {srv.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 flex items-center gap-3">
                      <button
                        onClick={() => toggleMutation.mutate(srv.id)}
                        title={srv.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {srv.is_active ? (
                          <ToggleRight className="w-6 h-6 text-blue-600" />
                        ) : (
                          <ToggleLeft className="w-6 h-6 text-slate-400" />
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setDeleteErr('');
                          setDeleteTarget(srv);
                        }}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
                        title="Delete Food Server"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">New Food Server</h2>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Server Login Code</label>
                <input
                  required
                  value={form.server_code}
                  onChange={(e) => setForm((f) => ({ ...f, server_code: e.target.value }))}
                  placeholder="server03"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Staff Name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Email Address (for OTP)</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="server03@fastavel.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Counter Name</label>
                <input
                  required
                  value={form.counter_name}
                  onChange={(e) => setForm((f) => ({ ...f, counter_name: e.target.value }))}
                  placeholder="Main Dining Hall"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Password</label>
                <input
                  required
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
              </div>
              {errMsg && <p className="text-xs font-semibold text-rose-600">{errMsg}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  {createMutation.isPending ? 'Creating...' : 'Create Server'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-slate-900">Delete Food Server Permanently?</h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-bold text-slate-900">{deleteTarget.name}</span> (
                  <span className="font-mono font-bold text-slate-900">{deleteTarget.server_code}</span>)?
                  Their server account will be removed permanently while student meal history stays intact.
                </p>
              </div>
            </div>
            {deleteErr && <p className="text-xs font-semibold text-rose-600">{deleteErr}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminServersPage;
