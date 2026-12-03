import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { AlertTriangle, Edit2, Plus, Search, ToggleLeft, ToggleRight, Trash2, X } from 'lucide-react';
import type { AdminStudent, FoodCategory } from '../../types';

const AdminStudentsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Student Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Add/edit students, assign Veg or Non-Veg category, and manage credentials
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Student
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Student ID, name, email, department or hostel..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        >
          <option value="">All Categories</option>
          <option value="VEG">Veg Only</option>
          <option value="NON_VEG">Non-Veg Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading students...</div>
        ) : !data || data.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">No students match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Student ID', 'Name', 'Email', 'Department', 'Hostel', 'Food Category', 'Auth / Status', 'Actions'].map((h) => (
                    <th key={h} className="text-left px-5 py-3.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3.5 font-mono font-bold text-slate-900">{s.student_id}</td>
                    <td className="px-5 py-3.5 font-semibold text-slate-800">{s.name}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{s.email}</td>
                    <td className="px-5 py-3.5 text-slate-600">{s.department}</td>
                    <td className="px-5 py-3.5 text-slate-600">{s.hostel_name}</td>
                    <td className="px-5 py-3.5">
                      <FoodCategoryBadge category={s.food_category} size="sm" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-col gap-1 items-start">
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                            s.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {s.is_active ? 'Active' : 'Inactive'}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-400">
                          {s.first_login_completed ? 'Email OTP Active' : 'First Login Pending'}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 flex items-center gap-3">
                      <button
                        onClick={() => openEdit(s)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                        title="Edit Student"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => toggleMutation.mutate(s.id)}
                        className="text-slate-400 hover:text-slate-700"
                        title={s.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {s.is_active ? (
                          <ToggleRight className="w-6 h-6 text-emerald-600" />
                        ) : (
                          <ToggleLeft className="w-6 h-6 text-slate-400" />
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setDeleteError('');
                          setDeleteTarget(s);
                        }}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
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
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-slate-900">
                {editing ? `Edit ${editing.student_id}` : 'Add New Student'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg bg-slate-100">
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
                  <label className="block text-xs font-bold text-slate-600 mb-1">Student ID</label>
                  <input
                    required
                    value={form.student_id}
                    onChange={(e) => setForm((f) => ({ ...f, student_id: e.target.value }))}
                    placeholder="e.g. 24CS108"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Student Name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Email Address</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="student@college.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Department</label>
                  <input
                    required
                    value={form.department}
                    onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                    placeholder="Computer Science"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Hostel Name</label>
                  <input
                    required
                    value={form.hostel_name}
                    onChange={(e) => setForm((f) => ({ ...f, hostel_name: e.target.value }))}
                    placeholder="Emerald Hostel"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">Food Category (Admin Assigned)</label>
                <div className="grid grid-cols-2 gap-3">
                  {(['VEG', 'NON_VEG'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, food_category: cat }))}
                      className={`py-2.5 rounded-xl border-2 text-xs font-bold transition-all ${
                        form.food_category === cat
                          ? cat === 'VEG'
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                            : 'border-rose-500 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {cat === 'VEG' ? 'VEG' : 'NON-VEG'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {editing ? 'Reset Password (optional)' : 'Initial Password'}
                </label>
                <input
                  required={!editing}
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder={editing ? 'Leave blank to keep unchanged' : 'Minimum 6 characters'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
              </div>

              {formError && <p className="text-xs font-semibold text-rose-600">{formError}</p>}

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
                  disabled={saveMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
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
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-slate-900">Delete Student Permanently?</h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-bold text-slate-900">{deleteTarget.name}</span> (
                  <span className="font-mono font-bold text-slate-900">{deleteTarget.student_id}</span>)?
                  This will permanently remove their account, QR tokens, and meal records.
                </p>
              </div>
            </div>

            {deleteError && <p className="text-xs font-semibold text-rose-600">{deleteError}</p>}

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

export default AdminStudentsPage;
