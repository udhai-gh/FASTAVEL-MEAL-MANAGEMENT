import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { Calendar, Plus } from 'lucide-react';

interface SessionRow { id: number; session_date: string; meal_type: string; start_time: string; end_time: string; is_active: boolean; total_servings: number; }

const AdminSessionsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ session_date: '', meal_type: 'DINNER', start_time: '18:30', end_time: '21:00' });
  const [formError, setFormError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-sessions'],
    queryFn: () => adminService.listSessions().then((r) => r.data.data as SessionRow[]),
  });

  const createMutation = useMutation({
    mutationFn: (d: Record<string, string>) => adminService.createSession(d),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-sessions'] }); setShowForm(false); setFormError(''); },
    onError: (e: { response?: { data?: { error?: { message?: string } } } }) => setFormError(e?.response?.data?.error?.message || 'Error'),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Dinner Sessions</h1>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white font-medium text-sm">
          <Plus className="w-4 h-4" /> New Session
        </button>
      </div>

      {showForm && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="font-semibold text-slate-800 mb-4">Create Dinner Session</h2>
          <form onSubmit={(e) => { e.preventDefault(); createMutation.mutate(form); }} className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
              <input type="date" value={form.session_date} onChange={e => setForm(f => ({ ...f, session_date: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Meal Type</label>
              <select value={form.meal_type} onChange={e => setForm(f => ({ ...f, meal_type: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-green-500">
                <option value="DINNER">DINNER</option>
                <option value="LUNCH">LUNCH</option>
                <option value="BREAKFAST">BREAKFAST</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Start Time</label>
              <input type="time" value={form.start_time} onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">End Time</label>
              <input type="time" value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
            </div>
            {formError && <p className="col-span-2 text-red-500 text-sm">{formError}</p>}
            <div className="col-span-2 flex justify-end gap-3">
              <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm">Cancel</button>
              <button type="submit" disabled={createMutation.isPending} className="px-4 py-2 rounded-xl bg-green-600 text-white text-sm font-medium hover:bg-green-700 disabled:bg-green-300">{createMutation.isPending ? 'Creating...' : 'Create Session'}</button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-slate-400" />
          <span className="font-semibold text-slate-700 text-sm">{data?.length || 0} Sessions</span>
        </div>
        {isLoading ? <div className="p-8 text-center text-slate-400">Loading...</div> : (
          <div className="divide-y divide-slate-100">
            {data?.map(s => (
              <div key={s.id} className="px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-slate-800 text-sm">{s.meal_type} — {s.session_date}</p>
                  <p className="text-slate-500 text-xs">{s.start_time} – {s.end_time} · {s.total_servings} served</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                  {s.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminSessionsPage;
