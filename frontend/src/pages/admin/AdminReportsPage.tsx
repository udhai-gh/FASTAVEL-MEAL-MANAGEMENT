import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { Download, ShieldAlert, ClipboardList } from 'lucide-react';

const AdminCollectionsPage: React.FC = () => {
  const [mealFilter, setMealFilter] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['admin-collections', mealFilter],
    queryFn: () =>
      adminService
        .listCollections({ meal_type: mealFilter || undefined })
        .then((r) => r.data.data as Array<Record<string, string>>),
    refetchInterval: 15000,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Meal Collections</h1>
          <p className="text-xs text-slate-500 mt-0.5">All verified meal distributions across Breakfast, Lunch, Snacks & Dinner</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={mealFilter}
            onChange={(e) => setMealFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
          >
            <option value="">All Meals</option>
            <option value="BREAKFAST">Breakfast</option>
            <option value="LUNCH">Lunch</option>
            <option value="SNACKS">Snacks</option>
            <option value="DINNER">Dinner</option>
          </select>
          <button
            onClick={() => adminService.exportCollectionsCsv({ meal_type: mealFilter || undefined })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading collections...</div>
        ) : !data || data.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">No meal collections recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  {['Date', 'Meal', 'Student ID', 'Name', 'Category', 'Served By', 'Time (IST)'].map((h) => (
                    <th key={h} className="text-left px-4 py-3.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{row.session_date}</td>
                    <td className="px-4 py-3 font-bold text-slate-800">{row.meal_label}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">{row.student_id}</td>
                    <td className="px-4 py-3 text-slate-700">{row.student_name}</td>
                    <td className="px-4 py-3">
                      <FoodCategoryBadge category={row.food_category} size="sm" />
                    </td>
                    <td className="px-4 py-3 text-slate-600">{row.server_name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {new Date(row.collected_at).toLocaleTimeString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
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

const AdminRejectedAuditPage: React.FC = () => {
  const [tab, setTab] = useState<'rejected' | 'audit'>('rejected');
  const { data: rejected } = useQuery({
    queryKey: ['admin-rejected'],
    queryFn: () => adminService.listRejectedAttempts().then((r) => r.data.data as Array<Record<string, string>>),
    refetchInterval: 10000,
  });
  const { data: audits } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () => adminService.listAuditLogs().then((r) => r.data.data as Array<Record<string, string>>),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Security & Rejected Report</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Rejected QR attempts with Student ID, exact IST timestamp & audit trail
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'rejected' && (
            <button
              onClick={() => adminService.exportRejectedCsv()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Rejected CSV
            </button>
          )}
          <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
            <button
              onClick={() => setTab('rejected')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold ${
                tab === 'rejected' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
              Rejected Scans ({rejected?.length || 0})
            </button>
            <button
              onClick={() => setTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold ${
                tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 text-slate-500" />
              Audit Logs ({audits?.length || 0})
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        {tab === 'rejected' ? (
          !rejected || rejected.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No rejected scan attempts recorded.</div>
          ) : (
            <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-100">
                  <tr>
                    {['Time (IST)', 'Student ID', 'Student Name', 'Meal', 'Reason', 'Server', 'Detail'].map((h) => (
                      <th key={h} className="text-left px-4 py-3.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rejected.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {r.rejected_time_ist ||
                          new Date(r.created_at).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {r.student_id || 'Unknown'}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        {r.student_name || 'Unknown Student'}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{r.meal_label || r.meal_type || '—'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-mono text-[11px] font-bold">
                          {r.reason}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{r.server_name || 'N/A'}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{r.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !audits || audits.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">No audit entries yet.</div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
            {audits.map((a) => (
              <div key={a.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono text-[11px] font-bold">
                    {a.action}
                  </span>
                  <p className="text-xs text-slate-500 mt-1">
                    User #{a.user_id || 'anon'} {a.entity_type ? `• ${a.entity_type} #${a.entity_id}` : ''}
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-400 flex-shrink-0">
                  {new Date(a.created_at).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export { AdminCollectionsPage, AdminRejectedAuditPage };
