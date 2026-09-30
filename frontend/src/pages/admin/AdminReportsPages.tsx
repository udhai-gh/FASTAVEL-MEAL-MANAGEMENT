import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../../services';
import { ClipboardList, XCircle } from 'lucide-react';

const AdminServingsPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-servings'],
    queryFn: () => adminService.listServings().then(r => r.data.data as Array<Record<string, string>>),
    refetchInterval: 15000,
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Serving Records</h1>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {isLoading ? <div className="p-8 text-center text-slate-400">Loading...</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-50 border-b border-slate-100">
                {['Student', 'ID', 'Session', 'Meal', 'Server', 'Served At'].map(h => <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data?.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-800">{s.student_name}</td>
                    <td className="px-4 py-3 text-slate-500">{s.student_id}</td>
                    <td className="px-4 py-3 text-slate-500">{s.session_date}</td>
                    <td className="px-4 py-3"><span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700">{s.meal_type}</span></td>
                    <td className="px-4 py-3 text-slate-500">{s.server_name}</td>
                    <td className="px-4 py-3 text-slate-500">{new Date(s.served_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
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

const AdminRejectedPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-rejected'],
    queryFn: () => adminService.listRejected().then(r => r.data.data as Array<Record<string, string>>),
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Rejected Attempts</h1>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center gap-2">
          <XCircle className="w-4 h-4 text-red-400" />
          <span className="font-semibold text-slate-700 text-sm">{data?.length || 0} Rejected Attempts</span>
        </div>
        {isLoading ? <div className="p-8 text-center text-slate-400">Loading...</div> : (
          <div className="divide-y divide-slate-100">
            {data?.map(a => (
              <div key={a.id} className="px-5 py-3 flex items-center gap-4">
                <XCircle className="w-4 h-4 text-red-400 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-slate-800">{a.reason}</p>
                  <p className="text-xs text-slate-500">{a.student_id ? `Student: ${a.student_id}` : 'Unknown student'} · Server: {a.server_id || 'N/A'} · IP: {a.ip_address}</p>
                </div>
                <span className="text-xs text-slate-400">{new Date(a.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            ))}
            {data?.length === 0 && <div className="p-8 text-center text-slate-400">No rejected attempts</div>}
          </div>
        )}
      </div>
    </div>
  );
};

const AdminAuditLogsPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-audit'],
    queryFn: () => adminService.listAuditLogs().then(r => r.data.data as Array<Record<string, string>>),
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Audit Logs</h1>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-slate-400" />
          <span className="font-semibold text-slate-700 text-sm">{data?.length || 0} Log Entries</span>
        </div>
        {isLoading ? <div className="p-8 text-center text-slate-400">Loading...</div> : (
          <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
            {data?.map(log => (
              <div key={log.id} className="px-5 py-3 flex items-start gap-4">
                <span className={`text-xs px-2 py-0.5 rounded-full font-mono font-medium flex-shrink-0 mt-0.5 ${
                  log.action?.includes('SUCCESS') || log.action === 'DINNER_APPROVED' ? 'bg-green-100 text-green-700' :
                  log.action?.includes('FAILED') || log.action?.includes('USED') ? 'bg-red-100 text-red-700' :
                  'bg-slate-100 text-slate-600'
                }`}>{log.action}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-slate-500">User #{log.user_id} · {log.entity_type ? `${log.entity_type} #${log.entity_id}` : ''} · IP: {log.ip_address}</p>
                </div>
                <span className="text-xs text-slate-400 flex-shrink-0">{new Date(log.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export { AdminServingsPage, AdminRejectedPage, AdminAuditLogsPage };
