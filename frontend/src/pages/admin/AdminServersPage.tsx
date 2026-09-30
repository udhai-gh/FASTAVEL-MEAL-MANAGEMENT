import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { Plus, ToggleLeft, ToggleRight } from 'lucide-react';

interface ServerRow { id: number; employee_id: string; name: string; username: string; is_active: boolean; }

const AdminServersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ username: '', employee_id: '', name: '', password: '' });
  const [formError, setFormError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-servers'],
    queryFn: () => adminService.listServers().then((r) => r.data.data as ServerRow[]),
  });

  const createMutation = useMutation({
    mutationFn: (d: Record<string, string>) => adminService.createServer(d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-servers'] }); setShowForm(false); setForm({ username: '', employee_id: '', name: '', password: '' }); },
    onError: (e: { response?: { data?: { error?: { message?: string } } } }) => setFormError(e?.response?.data?.error?.message || 'Error'),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => adminService.toggleServerStatus(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-servers'] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Mess Servers</h1>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm transition-colors">
          <Plus className="w-4 h-4" /> Add Server
        </button>
      </div>

      {showForm && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="font-semibold text-slate-800 mb-4">New Mess Server</h2>
          <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="grid grid-cols-2 gap-4">
            {[
              { name: 'username', label: 'Login Username', placeholder: 'server01' },
              { name: 'employee_id', label: 'Employee ID', placeholder: 'SRV01' },
              { name: 'name', label: 'Full Name', placeholder: 'Ramesh Kumar' },
              { name: 'password', label: 'Password', placeholder: 'Server@1234' },
            ].map(({ name, label, placeholder }) => (
              <div key={name}>
                <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
                <input type={name === 'password' ? 'password' : 'text'} value={form[name as keyof typeof form]}
                  onChange={(e) => setForm(f => ({ ...f, [name]: e.target.value }))} placeholder={placeholder}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            ))}
            {formError && <p className="col-span-2 text-red-500 text-sm">{formError}</p>}
            <div className="col-span-2 flex justify-end gap-3">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm">Cancel</button>
              <button type="submit" disabled={createMutation.isPending} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:bg-blue-300">{createMutation.isPending ? 'Creating...' : 'Create Server'}</button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {isLoading ? <div className="p-8 text-center text-slate-400">Loading...</div> : (
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-50 border-b border-slate-100">
              {['Employee ID', 'Name', 'Username', 'Status', ''].map(h => <th key={h} className="text-left px-5 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data?.map(s => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-800">{s.employee_id}</td>
                  <td className="px-5 py-3 text-slate-700">{s.name}</td>
                  <td className="px-5 py-3 text-slate-500">{s.username}</td>
                  <td className="px-5 py-3"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>{s.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td className="px-5 py-3">
                    <button onClick={() => toggleMutation.mutate(s.id)} className="text-slate-400 hover:text-slate-700">
                      {s.is_active ? <ToggleRight className="w-5 h-5 text-blue-500" /> : <ToggleLeft className="w-5 h-5" />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default AdminServersPage;
