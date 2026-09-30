import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { Plus, ToggleLeft, ToggleRight, Users } from 'lucide-react';

interface StudentRow {
  id: number;
  student_id: string;
  name: string;
  email: string;
  hostel: string;
  block: string;
  room_number: string;
  is_active: boolean;
  created_at: string;
}

const AdminStudentsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    student_id: '', name: '', email: '', hostel: '', block: '', room_number: '', password: '',
  });
  const [formError, setFormError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-students'],
    queryFn: () => adminService.listStudents().then((r) => r.data.data as StudentRow[]),
  });

  const createMutation = useMutation({
    mutationFn: (d: Record<string, string>) => adminService.createStudent(d),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      setShowForm(false);
      setForm({ student_id: '', name: '', email: '', hostel: '', block: '', room_number: '', password: '' });
      setFormError('');
    },
    onError: (e: { response?: { data?: { error?: { message?: string } } } }) => {
      setFormError(e?.response?.data?.error?.message || 'Failed to create student');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => adminService.toggleStudentStatus(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-students'] }),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.student_id || !form.name || !form.password) {
      setFormError('Student ID, Name, and Password are required.');
      return;
    }
    createMutation.mutate(form);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Students</h1>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white font-medium text-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Student
        </button>
      </div>

      {/* Add form */}
      {showForm && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <h2 className="font-semibold text-slate-800 mb-4">New Student</h2>
          <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4">
            {[
              { name: 'student_id', label: 'Student ID', placeholder: '23IT101' },
              { name: 'name', label: 'Full Name', placeholder: 'Udhaya Kumar' },
              { name: 'email', label: 'Email', placeholder: 'student@hostel.edu' },
              { name: 'hostel', label: 'Hostel', placeholder: 'A Block' },
              { name: 'block', label: 'Block', placeholder: 'First Floor' },
              { name: 'room_number', label: 'Room Number', placeholder: '204' },
              { name: 'password', label: 'Initial Password', placeholder: 'Student@1234' },
            ].map(({ name, label, placeholder }) => (
              <div key={name}>
                <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
                <input
                  type={name === 'password' ? 'password' : 'text'}
                  value={form[name as keyof typeof form]}
                  onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
                  placeholder={placeholder}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              </div>
            ))}
            {formError && <p className="col-span-2 text-red-500 text-sm">{formError}</p>}
            <div className="col-span-2 flex justify-end gap-3 mt-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm hover:bg-slate-50">
                Cancel
              </button>
              <button type="submit" disabled={createMutation.isPending} className="px-4 py-2 rounded-xl bg-green-600 text-white text-sm font-medium hover:bg-green-700 disabled:bg-green-300 transition-colors">
                {createMutation.isPending ? 'Creating...' : 'Create Student'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center gap-2">
          <Users className="w-4 h-4 text-slate-400" />
          <span className="font-semibold text-slate-700 text-sm">{data?.length || 0} Students</span>
        </div>
        {isLoading ? (
          <div className="p-8 text-center text-slate-400">Loading...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Student ID', 'Name', 'Hostel', 'Room', 'Status', ''].map((h) => (
                    <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-5 py-3 font-medium text-slate-800">{s.student_id}</td>
                    <td className="px-5 py-3 text-slate-700">{s.name}</td>
                    <td className="px-5 py-3 text-slate-500">{s.hostel}</td>
                    <td className="px-5 py-3 text-slate-500">{s.room_number}</td>
                    <td className="px-5 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                        {s.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <button
                        onClick={() => toggleMutation.mutate(s.id)}
                        className="text-slate-400 hover:text-slate-700 transition-colors"
                        title={s.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {s.is_active ? <ToggleRight className="w-5 h-5 text-green-500" /> : <ToggleLeft className="w-5 h-5" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminStudentsPage;
