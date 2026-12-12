import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { EmptyState, PageHeader, Pagination, TableSkeleton } from '../../components/ui';
import { ClipboardList, Download, Search, ShieldAlert } from 'lucide-react';

const PAGE_SIZE = 20;

const AdminCollectionsPage: React.FC = () => {
  const [mealFilter, setMealFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data = [], isLoading } = useQuery({
    queryKey: ['admin-collections', mealFilter],
    queryFn: () =>
      adminService
        .listCollections({ meal_type: mealFilter || undefined })
        .then((r) => r.data.data as Array<Record<string, string>>),
    refetchInterval: 15000,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data;
    return data.filter(
      (r) =>
        String(r.student_id || '').toLowerCase().includes(q) ||
        String(r.student_name || '').toLowerCase().includes(q) ||
        String(r.server_name || '').toLowerCase().includes(q)
    );
  }, [data, search]);

  const paged = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meal Collections"
        description="All verified meal distributions across Breakfast, Lunch, Snacks & Dinner."
        actions={
          <>
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-[#A1B0A7]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search student or server..."
                className="fv-input pl-9 py-1.5 text-xs"
              />
            </div>
            <select
              value={mealFilter}
              onChange={(e) => {
                setMealFilter(e.target.value);
                setPage(1);
              }}
              className="fv-input w-auto py-1.5 text-xs font-medium"
            >
              <option value="">All Meals</option>
              <option value="BREAKFAST">Breakfast</option>
              <option value="LUNCH">Lunch</option>
              <option value="SNACKS">Snacks</option>
              <option value="DINNER">Dinner</option>
            </select>
            <button
              type="button"
              onClick={() => adminService.exportCollectionsCsv({ meal_type: mealFilter || undefined })}
              className="fv-btn-primary py-1.5 text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </>
        }
      />

      {isLoading ? (
        <TableSkeleton rows={6} cols={7} />
      ) : (
        <div className="fv-card overflow-hidden">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="w-5 h-5" />}
              title="No meal collections recorded"
              description="Verified QR meal scans will appear here in real time."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="fv-table-head">
                    <tr>
                      {['Date', 'Meal', 'Student ID', 'Name', 'Category', 'Served By', 'Time (IST)'].map((h) => (
                        <th key={h} className="text-left px-4 py-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2B3B32]">
                    {paged.map((row) => (
                      <tr key={row.id} className="hover:bg-[#1D2D25]/60 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-[#A1B0A7]">{row.session_date}</td>
                        <td className="px-4 py-3 font-medium text-[#F2F6F3]">{row.meal_label}</td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#75E0B0]">
                          {row.student_id}
                        </td>
                        <td className="px-4 py-3 text-[#F2F6F3]">{row.student_name}</td>
                        <td className="px-4 py-3">
                          <FoodCategoryBadge category={row.food_category} size="sm" />
                        </td>
                        <td className="px-4 py-3 text-xs text-[#A1B0A7]">{row.server_name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-[#A1B0A7]">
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
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={filtered.length}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};

const AdminRejectedAuditPage: React.FC = () => {
  const [tab, setTab] = useState<'rejected' | 'audit'>('rejected');
  const [page, setPage] = useState(1);

  const { data: rejected = [] } = useQuery({
    queryKey: ['admin-rejected'],
    queryFn: () => adminService.listRejectedAttempts().then((r) => r.data.data as Array<Record<string, string>>),
    refetchInterval: 10000,
  });
  const { data: audits = [] } = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () => adminService.listAuditLogs().then((r) => r.data.data as Array<Record<string, string>>),
  });

  const currentList = tab === 'rejected' ? rejected : audits;
  const pagedList = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return currentList.slice(start, start + PAGE_SIZE);
  }, [currentList, page]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & Rejected Report"
        description="Rejected QR attempts with Student ID, exact IST timestamp & audit trail."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'rejected' && (
              <button
                type="button"
                onClick={() => adminService.exportRejectedCsv()}
                className="fv-btn-danger py-1.5 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Export Rejected CSV
              </button>
            )}
            <div className="inline-flex rounded-lg bg-[#101916] p-1 border border-[#2B3B32]">
              <button
                type="button"
                onClick={() => {
                  setTab('rejected');
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  tab === 'rejected'
                    ? 'bg-[#1D2D25] text-[#F2F6F3] shadow-sm'
                    : 'text-[#A1B0A7] hover:text-[#F2F6F3]'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                Rejected Scans ({rejected.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('audit');
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  tab === 'audit'
                    ? 'bg-[#1D2D25] text-[#F2F6F3] shadow-sm'
                    : 'text-[#A1B0A7] hover:text-[#F2F6F3]'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5 text-[#75E0B0]" />
                Audit Logs ({audits.length})
              </button>
            </div>
          </div>
        }
      />

      <div className="fv-card overflow-hidden">
        {tab === 'rejected' ? (
          rejected.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="w-5 h-5" />}
              title="No rejected scan attempts"
              description="Blocked duplicate or expired QR scan attempts will appear here."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="fv-table-head">
                    <tr>
                      {['Time (IST)', 'Student ID', 'Student Name', 'Meal', 'Reason', 'Server', 'Detail'].map((h) => (
                        <th key={h} className="text-left px-4 py-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2B3B32]">
                    {pagedList.map((r) => (
                      <tr key={r.id} className="hover:bg-[#1D2D25]/60 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-[#A1B0A7] whitespace-nowrap">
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
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-[#75E0B0] whitespace-nowrap">
                          {r.student_id || 'Unknown'}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#F2F6F3] whitespace-nowrap">
                          {r.student_name || 'Unknown Student'}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#F2F6F3] whitespace-nowrap">
                          {r.meal_label || r.meal_type || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded bg-red-500/10 border border-red-500/30 text-red-300 font-mono text-[11px] font-medium">
                            {r.reason}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#A1B0A7] whitespace-nowrap">
                          {r.server_name || 'N/A'}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#A1B0A7]">{r.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={rejected.length}
                onPageChange={setPage}
              />
            </>
          )
        ) : audits.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="w-5 h-5" />}
            title="No audit entries yet"
            description="Administrative actions for this catering will be recorded here."
          />
        ) : (
          <>
            <div className="divide-y divide-[#2B3B32]">
              {pagedList.map((a) => (
                <div
                  key={a.id}
                  className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-[#1D2D25]/60 transition-colors"
                >
                  <div>
                    <span className="inline-block px-2 py-0.5 rounded bg-[#E6EFE8] text-[#75E0B0] font-mono text-[11px] font-semibold">
                      {a.action}
                    </span>
                    <p className="text-xs text-[#A1B0A7] mt-1">
                      User #{a.user_id || 'anon'} {a.entity_type ? `• ${a.entity_type} #${a.entity_id}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-[#A1B0A7] shrink-0">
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
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={audits.length}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
};

export { AdminCollectionsPage, AdminRejectedAuditPage };
