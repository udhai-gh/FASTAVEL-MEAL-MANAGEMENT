import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import ServerExcelModal, { type ServerExcelMode } from '../../components/ServerExcelModal';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit2,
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
  const [editing, setEditing] = useState<AdminServer | null>(null);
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

  const openCreate = () => {
    setEditing(null);
    setForm({ server_code: '', email: '', name: '', counter_name: 'Main Counter', password: '' });
    setErrMsg('');
    setModalOpen(true);
  };

  const openEdit = (srv: AdminServer) => {
    setEditing(srv);
    setForm({
      server_code: srv.server_code,
      email: srv.email,
      name: srv.name,
      counter_name: srv.counter_name,
      password: '',
    });
    setErrMsg('');
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        return adminService.updateServer(editing.id, {
          server_code: form.server_code.trim(),
          name: form.name.trim(),
          email: form.email.trim(),
          counter_name: form.counter_name.trim(),
          ...(form.password.trim() ? { password: form.password.trim() } : {}),
        });
      }
      return adminService.createServer({
        ...form,
        email: form.email.trim() || undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-servers'] });
      setActionBanner({
        type: 'success',
        message: editing ? `Food server ${editing.server_code} updated.` : 'Food server created successfully.',
      });
      setModalOpen(false);
      setEditing(null);
      setForm({ server_code: '', email: '', name: '', counter_name: 'Main Counter', password: '' });
      setErrMsg('');
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrMsg(
        e?.response?.data?.error?.message ||
          (editing ? 'Unable to update server.' : 'Unable to create server.')
      );
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => adminService.toggleServerStatus(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-servers'] });
      setActionBanner({
        type: 'success',
        message: res.data?.message || 'Food server status updated.',
      });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setActionBanner({
        type: 'error',
        message: e?.response?.data?.error?.message || 'Unable to update food server status.',
      });
    },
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
    saveMutation.isPending ||
    toggleMutation.isPending ||
    deleteMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7E4]">
        <div>
          <h1 className="text-xl font-semibold text-[#172B25] tracking-tight">Food Servers</h1>
          <p className="text-sm text-[#5F6E68] mt-0.5">Manage dining counter staff credentials &amp; status</p>
        </div>
        <button
          onClick={openCreate}
          disabled={isBusy}
          className="fv-btn-primary self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Food Server
        </button>
      </div>

      {/* Servers — Excel Management */}
      <div className="fv-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#E8F3EE] text-[#173D30] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#172B25]">Excel Management</p>
            <p className="text-xs text-[#5F6E68]">
              Import food servers, export the current server list, or delete servers using an Excel file
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openExcelModal('import')}
            disabled={isBusy}
            className="fv-btn-secondary py-1.5 px-3 text-xs"
          >
            <Upload className="w-3.5 h-3.5 text-[#173D30]" />
            Import Servers (Excel)
          </button>
          <button
            type="button"
            onClick={handleDirectExportExcel}
            disabled={isBusy}
            className="fv-btn-secondary py-1.5 px-3 text-xs"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingExcel ? 'Exporting...' : 'Export Servers (Excel)'}
          </button>
          <button
            type="button"
            onClick={() => openExcelModal('delete')}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-medium transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Servers (Excel)
          </button>
        </div>
      </div>

      {actionBanner && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-lg border text-xs font-medium ${
            actionBanner.type === 'success'
              ? 'bg-[#E8F3EE] border-[#C5DFD3] text-[#173D30]'
              : 'bg-red-50 border-red-200 text-red-700'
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
            className="text-[#5F6E68] hover:text-[#172B25]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="fv-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-[#5F6E68]">Loading servers...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="fv-table-head">
                <tr>
                  {['Server Code', 'Name', 'Email', 'Counter', 'Status', 'Actions'].map((h) => (
                    <th key={h} className="text-left px-5 py-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7E4]">
                {data?.map((srv) => (
                  <tr key={srv.id} className="hover:bg-[#FAF9F5] transition-colors">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-[#173D30]">{srv.server_code}</td>
                    <td className="px-5 py-3.5 font-medium text-[#172B25]">{srv.name}</td>
                    <td className="px-5 py-3.5 text-xs text-[#5F6E68]">{srv.email || '—'}</td>
                    <td className="px-5 py-3.5 text-xs text-[#172B25]">{srv.counter_name}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                          srv.is_active
                            ? 'bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3]'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {srv.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => openEdit(srv)}
                        disabled={isBusy}
                        className="p-1.5 rounded-md bg-[#FAF9F5] hover:bg-[#F6F5F0] border border-[#E5E7E4] text-[#172B25] disabled:opacity-50"
                        title="Edit Server"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMutation.mutate(srv.id)}
                        disabled={isBusy}
                        title={srv.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {srv.is_active ? (
                          <ToggleRight className="w-6 h-6 text-[#173D30]" />
                        ) : (
                          <ToggleLeft className="w-6 h-6 text-[#5F6E68]/70" />
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setDeleteErr('');
                          setDeleteTarget(srv);
                        }}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-medium transition-colors disabled:opacity-50"
                        title="Delete Server"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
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
        <div className="fixed inset-0 z-50 bg-[#172B25]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E5E7E4] rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#172B25]">
                {editing ? `Edit ${editing.server_code}` : 'New Food Server'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-md text-[#5F6E68]/70 hover:text-[#172B25]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="fv-label">Server Login Code</label>
                <input
                  required
                  value={form.server_code}
                  onChange={(e) => setForm((f) => ({ ...f, server_code: e.target.value }))}
                  placeholder="server03"
                  className="fv-input font-mono"
                />
              </div>
              <div>
                <label className="fv-label">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Staff Name"
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Email Address (Optional)</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="Optional (leave blank if not needed)"
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">Counter Name</label>
                <input
                  required
                  value={form.counter_name}
                  onChange={(e) => setForm((f) => ({ ...f, counter_name: e.target.value }))}
                  placeholder="Main Dining Hall"
                  className="fv-input"
                />
              </div>
              <div>
                <label className="fv-label">
                  {editing ? 'Reset Password (optional)' : 'Password'}
                </label>
                <input
                  required={!editing}
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder={editing ? 'Leave blank to keep unchanged' : 'Minimum 6 characters'}
                  className="fv-input"
                />
              </div>
              {errMsg && <p className="text-xs font-medium text-red-600">{errMsg}</p>}
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7E4]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="fv-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="fv-btn-primary"
                >
                  {saveMutation.isPending
                    ? 'Saving...'
                    : editing
                      ? 'Update Server'
                      : 'Create Server'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#172B25]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#E5E7E4] rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 text-red-700 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-[#172B25]">Delete Food Server Permanently?</h2>
                <p className="text-xs text-[#5F6E68] mt-1 leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-semibold text-[#172B25]">{deleteTarget.name}</span> (
                  <span className="font-mono font-semibold text-[#173D30]">{deleteTarget.server_code}</span>)?
                  Their server account will be removed permanently while student meal history stays intact.
                </p>
              </div>
            </div>
            {deleteErr && <p className="text-xs font-medium text-red-600">{deleteErr}</p>}
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7E4]">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteMutation.isPending}
                className="fv-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
                className="fv-btn-danger"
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
