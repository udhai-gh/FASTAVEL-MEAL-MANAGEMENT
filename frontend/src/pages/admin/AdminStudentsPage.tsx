import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import BulkImportStudentsModal from '../../components/BulkImportStudentsModal';
import { AlertTriangle, Edit2, FileSpreadsheet, Plus, Search, ToggleLeft, ToggleRight, Trash2, X } from 'lucide-react';
import type { AdminStudent, FoodCategory } from '../../types';

const AdminStudentsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editing, setEditing] = useState<AdminStudent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminStudent | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const [form, setForm] = useState({
    student_id: '',
    name: '',
    email: '',
    department: '',
    hostel_name: '',
    food_category: 'VEG' as FoodCategory,
    password: '',
  });
  const [formError, setFormError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-students', search, catFilter],
    queryFn: () =>
      adminService
        .listStudents({ search: search || undefined, food_category: catFilter || undefined })
        .then((r) => r.data.data as AdminStudent[]),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        const payload: Record<string, unknown> = {
          name: form.name,
          email: form.email,
          department: form.department,
          hostel_name: form.hostel_name,
          food_category: form.food_category,
        };
        if (form.password.trim()) payload.password = form.password.trim();
        return adminService.updateStudent(editing.id, payload);
      }
      return adminService.createStudent(form);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      setModalOpen(false);
      setEditing(null);
      setFormError('');
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setFormError(e?.response?.data?.error?.message || 'Failed to save student.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => adminService.toggleStudentStatus(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminService.deleteStudent(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-collections'] });
      queryClient.invalidateQueries({ queryKey: ['server-dashboard'] });
      setDeleteTarget(null);
      setDeleteError('');
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setDeleteError(e?.response?.data?.error?.message || 'Failed to delete student.');
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      student_id: '',
      name: '',
      email: '',
      department: '',
      hostel_name: '',
      food_category: 'VEG',
      password: '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (s: AdminStudent) => {
    setEditing(s);
    setForm({
      student_id: s.student_id,
      name: s.name,
      email: s.email || '',
      department: s.department,
      hostel_name: s.hostel_name,
      food_category: s.food_category,
      password: '',
    });
    setFormError('');
    setModalOpen(true);
  };

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Student Management</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Add/edit students, assign Veg or Non-Veg category, and manage credentials
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            onClick={() => setBulkOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#34D399] text-xs font-bold transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Bulk Import Students
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-950/40"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Student ID, name, email, department or hostel..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#263442] bg-[#151D27] text-sm text-[#F9FAFB] placeholder-[#9CA3AF]/60 focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#151D27] text-sm font-semibold text-[#F9FAFB] focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
        >
          <option value="">All Categories</option>
          <option value="VEG">Veg Only</option>
          <option value="NON_VEG">Non-Veg Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">Loading students...</div>
        ) : !data || data.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">No students match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#111820] border-b border-[#263442]">
                  {['Student ID', 'Name', 'Email', 'Department', 'Hostel', 'Food Category', 'Auth / Status', 'Actions'].map((h) => (
                    <th key={h} className="text-left px-5 py-3.5 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263442]">
                {data.map((s) => (
                  <tr key={s.id} className="hover:bg-[#1B2633]/60 transition-colors">
                    <td className="px-5 py-3.5 font-mono font-bold text-[#34D399]">{s.student_id}</td>
                    <td className="px-5 py-3.5 font-semibold text-[#F9FAFB]">{s.name}</td>
                    <td className="px-5 py-3.5 text-xs text-[#9CA3AF]">{s.email}</td>
                    <td className="px-5 py-3.5 text-[#F9FAFB]/85">{s.department}</td>
                    <td className="px-5 py-3.5 text-[#F9FAFB]/85">{s.hostel_name}</td>
                    <td className="px-5 py-3.5">
                      <FoodCategoryBadge category={s.food_category} size="sm" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-col gap-1 items-start">
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                            s.is_active
                              ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                              : 'bg-[#EF4444]/15 text-red-400 border-[#EF4444]/35'
                          }`}
                        >
                          {s.is_active ? 'Active' : 'Inactive'}
                        </span>
                        <span className="text-[10px] font-semibold text-[#9CA3AF]">
                          {s.first_login_completed ? 'Email OTP Active' : 'First Login Pending'}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 flex items-center gap-3">
                      <button
                        onClick={() => openEdit(s)}
                        className="p-1.5 rounded-lg bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB]"
                        title="Edit Student"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => toggleMutation.mutate(s.id)}
                        className="text-[#9CA3AF] hover:text-[#F9FAFB]"
                        title={s.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {s.is_active ? (
                          <ToggleRight className="w-6 h-6 text-[#10B981]" />
                        ) : (
                          <ToggleLeft className="w-6 h-6 text-[#9CA3AF]/60" />
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setDeleteError('');
                          setDeleteTarget(s);
                        }}
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 transition-colors"
                        title="Delete Student"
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">
                {editing ? `Edit ${editing.student_id}` : 'Add New Student'}
              </h2>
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
                saveMutation.mutate();
              }}
              className="space-y-3.5"
            >
              {!editing && (
                <div>
                  <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Student ID</label>
                  <input
                    required
                    value={form.student_id}
                    onChange={(e) => {
                      const val = e.target.value;
                      const formattedSid = val.trim().toUpperCase();
                      setForm((f) => ({
                        ...f,
                        student_id: val,
                        email: formattedSid ? `${formattedSid}@kce.ac.in` : '',
                      }));
                    }}
                    placeholder="e.g. 717825F253"
                    className="fv-input font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Student Name"
                  className="fv-input"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Email Address</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="717825F253@kce.ac.in"
                  className="fv-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Department</label>
                  <input
                    required
                    value={form.department}
                    onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                    placeholder="Computer Science"
                    className="fv-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Hostel Name</label>
                  <input
                    required
                    value={form.hostel_name}
                    onChange={(e) => setForm((f) => ({ ...f, hostel_name: e.target.value }))}
                    placeholder="Emerald Hostel"
                    className="fv-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1.5">Food Category (Admin Assigned)</label>
                <div className="grid grid-cols-2 gap-3">
                  {(['VEG', 'NON_VEG'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, food_category: cat }))}
                      className={`py-2.5 rounded-xl border-2 text-xs font-bold transition-all ${
                        form.food_category === cat
                          ? cat === 'VEG'
                            ? 'border-[#10B981] bg-emerald-500/15 text-[#34D399]'
                            : 'border-rose-500 bg-rose-500/15 text-rose-400'
                          : 'border-[#263442] bg-[#1B2633] text-[#9CA3AF]'
                      }`}
                    >
                      {cat === 'VEG' ? 'VEG' : 'NON-VEG'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">
                  {editing ? 'Reset Password (optional)' : 'Initial Password'}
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

              {formError && <p className="text-xs font-semibold text-red-400">{formError}</p>}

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
                  disabled={saveMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold disabled:opacity-60"
                >
                  {saveMutation.isPending ? 'Saving...' : editing ? 'Update Student' : 'Create Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-[#F9FAFB]">Delete Student Permanently?</h2>
                <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-bold text-[#F9FAFB]">{deleteTarget.name}</span> (
                  <span className="font-mono font-bold text-[#34D399]">{deleteTarget.student_id}</span>)?
                  This will permanently remove their account, QR tokens, and meal records.
                </p>
              </div>
            </div>

            {deleteError && <p className="text-xs font-semibold text-red-400">{deleteError}</p>}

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

      <BulkImportStudentsModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        onImported={() => {
          queryClient.invalidateQueries({ queryKey: ['admin-students'] });
          queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
        }}
      />
    </div>
  );
};

export default AdminStudentsPage;
