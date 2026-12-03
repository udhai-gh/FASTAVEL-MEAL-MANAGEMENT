import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import ServerExcelModal, { type ServerExcelMode } from '../../components/ServerExcelModal';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AdminServer } from '../../types';

const AdminServersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [excelOpen, setExcelOpen] = useState(false);
  const [excelMode, setExcelMode] = useState<ServerExcelMode>('import');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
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

  const openExcelModal = (mode: ServerExcelMode) => {
    setExcelMode(mode);
    setExcelOpen(true);
  };

  const handleDirectExportExcel = async () => {
    setExportingExcel(true);
    setActionBanner(null);
    try {
      await adminService.exportServersExcel();
      setActionBanner({
        type: 'success',
        message: 'Server list exported to fastavel_servers_export.xlsx (read-only).',
      });
    } catch {
      setActionBanner({
        type: 'error',
        message: 'Unable to export server list. Please try again.',
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const isBusy =
    excelOpen ||
    exportingExcel ||
    createMutation.isPending ||
    toggleMutation.isPending ||
    deleteMutation.isPending;

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Food Servers</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">Manage dining counter staff credentials & status</p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          disabled={isBusy}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-950/40 self-start sm:self-auto disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          Add Food Server
        </button>
      </div>

      {/* Servers — Excel Management */}
      <div className="bg-[#151D27] border border-[#263442] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#F9FAFB]">Excel Management</p>
            <p className="text-[11px] text-[#9CA3AF]">
              Import food servers, export the current server list, or delete servers using an Excel file
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openExcelModal('import')}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#34D399] text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Servers (Excel)
          </button>
          <button
            type="button"
            onClick={handleDirectExportExcel}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingExcel ? 'Exporting...' : 'Export Servers (Excel)'}
          </button>
          <button
            type="button"
            onClick={() => openExcelModal('delete')}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Servers (Excel)
          </button>
        </div>
      </div>

      {actionBanner && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-xs font-semibold animate-pop-in ${
            actionBanner.type === 'success'
              ? 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#34D399]'
              : 'bg-red-500/10 border-red-500/35 text-red-400'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{actionBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-[#9CA3AF] hover:text-[#F9FAFB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-[#9CA3AF]">Loading servers...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#111820] border-b border-[#263442]">
                  {['Server Code', 'Name', 'Email', 'Counter', 'Status', 'Actions'].map((h) => (
                    <th key={h} className="text-left px-5 py-3.5 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263442]">
                {data?.map((srv) => (
                  <tr key={srv.id} className="hover:bg-[#1B2633]/60 transition-colors">
                    <td className="px-5 py-3.5 font-mono font-bold text-[#34D399]">{srv.server_code}</td>
                    <td className="px-5 py-3.5 font-semibold text-[#F9FAFB]">{srv.name}</td>
                    <td className="px-5 py-3.5 text-xs text-[#9CA3AF]">{srv.email}</td>
                    <td className="px-5 py-3.5 text-[#F9FAFB]/85">{srv.counter_name}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                          srv.is_active
                            ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                            : 'bg-[#EF4444]/15 text-red-400 border-[#EF4444]/35'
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
                          <ToggleRight className="w-6 h-6 text-[#10B981]" />
                        ) : (
                          <ToggleLeft className="w-6 h-6 text-[#9CA3AF]/60" />
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setDeleteErr('');
                          setDeleteTarget(srv);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-xs font-bold transition-colors"
                        title="Delete Server"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Server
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
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">New Food Server</h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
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
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Server Login Code</label>
                <input
                  required
                  value={form.server_code}
                  onChange={(e) => setForm((f) => ({ ...f, server_code: e.target.value }))}
                  placeholder="server03"
                  className="fv-input font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Staff Name"
                  className="fv-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Email Address (for OTP)</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="server03@fastavel.edu"
                  className="fv-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Counter Name</label>
                <input
                  required
                  value={form.counter_name}
                  onChange={(e) => setForm((f) => ({ ...f, counter_name: e.target.value }))}
                  placeholder="Main Dining Hall"
                  className="fv-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Password</label>
                <input
                  required
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Minimum 6 characters"
                  className="fv-input"
                />
              </div>
              {errMsg && <p className="text-xs font-semibold text-red-400">{errMsg}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Creating...' : 'Create Server'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-[#F9FAFB]">Delete Food Server Permanently?</h2>
                <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-bold text-[#F9FAFB]">{deleteTarget.name}</span> (
                  <span className="font-mono font-bold text-[#34D399]">{deleteTarget.server_code}</span>)?
                  Their server account will be removed permanently while student meal history stays intact.
                </p>
              </div>
            </div>
            {deleteErr && <p className="text-xs font-semibold text-red-400">{deleteErr}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
                className="px-5 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-bold disabled:opacity-60"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ServerExcelModal
        open={excelOpen}
        initialMode={excelMode}
        onClose={() => setExcelOpen(false)}
        onCompleted={() => {
          queryClient.invalidateQueries({ queryKey: ['admin-servers'] });
        }}
      />
    </div>
  );
};

export default AdminServersPage;
