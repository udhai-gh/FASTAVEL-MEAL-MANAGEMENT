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
    <div className="space-y-6 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Meal Collections</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            All verified meal distributions across Breakfast, Lunch, Snacks & Dinner
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={mealFilter}
            onChange={(e) => setMealFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#263442] bg-[#151D27] text-xs font-bold text-[#F9FAFB] focus:outline-none focus:border-[#10B981]"
          >
            <option value="">All Meals</option>
            <option value="BREAKFAST">Breakfast</option>
            <option value="LUNCH">Lunch</option>
            <option value="SNACKS">Snacks</option>
            <option value="DINNER">Dinner</option>
          </select>
          <button
            onClick={() => adminService.exportCollectionsCsv({ meal_type: mealFilter || undefined })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-[#9CA3AF]">Loading collections...</div>
        ) : !data || data.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">No meal collections recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#111820] border-b border-[#263442]">
                  {['Date', 'Meal', 'Student ID', 'Name', 'Category', 'Served By', 'Time (IST)'].map((h) => (
                    <th key={h} className="text-left px-4 py-3.5 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263442]">
                {data.map((row) => (
                  <tr key={row.id} className="hover:bg-[#1B2633]/60 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-[#9CA3AF]">{row.session_date}</td>
                    <td className="px-4 py-3 font-bold text-[#F9FAFB]">{row.meal_label}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#34D399]">{row.student_id}</td>
                    <td className="px-4 py-3 text-[#F9FAFB]">{row.student_name}</td>
                    <td className="px-4 py-3">
                      <FoodCategoryBadge category={row.food_category} size="sm" />
                    </td>
                    <td className="px-4 py-3 text-[#9CA3AF]">{row.server_name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[#9CA3AF]">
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
    <div className="space-y-6 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Security & Rejected Report</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Rejected QR attempts with Student ID, exact IST timestamp & audit trail
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'rejected' && (
            <button
              onClick={() => adminService.exportRejectedCsv()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Rejected CSV
            </button>
          )}
          <div className="inline-flex rounded-xl bg-[#111820] border border-[#263442] p-1">
            <button
              onClick={() => setTab('rejected')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                tab === 'rejected' ? 'bg-[#1B2633] text-[#F9FAFB] shadow-sm' : 'text-[#9CA3AF] hover:text-[#F9FAFB]'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[#EF4444]" />
              Rejected Scans ({rejected?.length || 0})
            </button>
            <button
              onClick={() => setTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                tab === 'audit' ? 'bg-[#1B2633] text-[#F9FAFB] shadow-sm' : 'text-[#9CA3AF] hover:text-[#F9FAFB]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#34D399]" />
              Audit Logs ({audits?.length || 0})
            </button>
          </div>
        </div>
      </div>

      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        {tab === 'rejected' ? (
          !rejected || rejected.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#9CA3AF]">No rejected scan attempts recorded.</div>
          ) : (
            <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-[#111820] border-b border-[#263442]">
                  <tr>
                    {['Time (IST)', 'Student ID', 'Student Name', 'Meal', 'Reason', 'Server', 'Detail'].map((h) => (
                      <th key={h} className="text-left px-4 py-3.5 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263442]">
                  {rejected.map((r) => (
                    <tr key={r.id} className="hover:bg-[#1B2633]/60 transition-colors">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#F9FAFB]/85 whitespace-nowrap">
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
                      <td className="px-4 py-3 font-mono font-bold text-[#34D399] whitespace-nowrap">
                        {r.student_id || 'Unknown'}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#F9FAFB] whitespace-nowrap">
                        {r.student_name || 'Unknown Student'}
                      </td>
                      <td className="px-4 py-3 text-[#F9FAFB]/85 whitespace-nowrap">
                        {r.meal_label || r.meal_type || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-red-500/15 border border-red-500/35 text-red-400 font-mono text-[11px] font-bold">
                          {r.reason}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#9CA3AF] whitespace-nowrap">{r.server_name || 'N/A'}</td>
                      <td className="px-4 py-3 text-xs text-[#9CA3AF]">{r.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !audits || audits.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">No audit entries yet.</div>
        ) : (
          <div className="divide-y divide-[#263442] max-h-[65vh] overflow-y-auto">
            {audits.map((a) => (
              <div key={a.id} className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-[#1B2633]/50 transition-colors">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#1B2633] border border-[#263442] text-[#34D399] font-mono text-[11px] font-bold">
                    {a.action}
                  </span>
                  <p className="text-xs text-[#9CA3AF] mt-1">
                    User #{a.user_id || 'anon'} {a.entity_type ? `• ${a.entity_type} #${a.entity_id}` : ''}
                  </p>
                </div>
                <span className="text-xs font-mono text-[#9CA3AF] flex-shrink-0">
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
