import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Search, ShieldAlert } from 'lucide-react';
import { superAdminService } from '../../services';
import { EmptyState, PageHeader, Pagination, TableSkeleton } from '../../components/ui';
import type { CateringItem } from '../../types';

interface AuditEntry {
  id: number;
  created_at?: string;
  catering_name?: string;
  username?: string;
  user_id?: number;
  action?: string;
  entity_type?: string;
  entity_id?: string | number;
}

const PAGE_SIZE = 20;

const SuperAdminAuditLogsPage: React.FC = () => {
  const [selectedScope, setSelectedScope] = useState<'all' | 'platform' | number>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data: caterings = [] } = useQuery<CateringItem[]>({
    queryKey: ['super-admin-caterings'],
    queryFn: async () => (await superAdminService.listCaterings()).data.data,
  });

  const { data: logs = [], isLoading } = useQuery<AuditEntry[]>({
    queryKey: ['super-admin-audit-logs', selectedScope],
    queryFn: async () => {
      const param = selectedScope === 'all' ? undefined : selectedScope;
      return (await superAdminService.listAuditLogs(param)).data.data;
    },
  });

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        String(l.action || '').toLowerCase().includes(q) ||
        String(l.username || '').toLowerCase().includes(q) ||
        String(l.catering_name || '').toLowerCase().includes(q) ||
        String(l.entity_type || '').toLowerCase().includes(q)
    );
  }, [logs, search]);

  const pagedLogs = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredLogs.slice(start, start + PAGE_SIZE);
  }, [filteredLogs, page]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Inspect activity and security logs separately for each catering company or platform-wide."
        actions={
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#A1B0A7]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by actor, action, entity..."
              className="fv-input pl-9"
            />
          </div>
        }
      />

      {/* Per-Catering Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setSelectedScope('all');
            setPage(1);
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            selectedScope === 'all'
              ? 'bg-[#75E0B0] text-[#0B120F] border-[#75E0B0]/50'
              : 'bg-[#17231E] text-[#A1B0A7] border-[#2B3B32] hover:bg-[#1D2D25]/60'
          }`}
        >
          All Caterings
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedScope('platform');
            setPage(1);
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            selectedScope === 'platform'
              ? 'bg-[#75E0B0] text-[#0B120F] border-[#75E0B0]/50'
              : 'bg-[#17231E] text-[#A1B0A7] border-[#2B3B32] hover:bg-[#1D2D25]/60'
          }`}
        >
          Platform (Super Admin)
        </button>
        {caterings.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setSelectedScope(c.id);
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              selectedScope === c.id
                ? 'bg-[#75E0B0] text-[#0B120F] border-[#75E0B0]/50'
                : 'bg-[#17231E] text-[#A1B0A7] border-[#2B3B32] hover:bg-[#1D2D25]/60'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            {c.name}
            <span className="opacity-75 font-mono">({c.code})</span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : (
        <div className="fv-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2B3B32] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#75E0B0]" />
              <h2 className="text-sm font-semibold text-[#F2F6F3]">
                {selectedScope === 'all'
                  ? 'All Catering & Platform Logs'
                  : selectedScope === 'platform'
                    ? 'Platform-Level Logs'
                    : `${caterings.find((c) => c.id === selectedScope)?.name || 'Catering'} Logs`}
              </h2>
            </div>
            <span className="text-xs text-[#A1B0A7] tabular-nums">{filteredLogs.length} entries</span>
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="w-5 h-5" />}
              title="No audit logs found"
              description="No audit activity matches the selected catering scope or search query."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="fv-table-head">
                    <tr>
                      <th className="px-5 py-3">Timestamp</th>
                      <th className="px-5 py-3">Catering</th>
                      <th className="px-5 py-3">Actor</th>
                      <th className="px-5 py-3">Action</th>
                      <th className="px-5 py-3">Entity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2B3B32]">
                    {pagedLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#1D2D25]/60 transition-colors">
                        <td className="px-5 py-3 text-xs text-[#A1B0A7] font-mono whitespace-nowrap">
                          {log.created_at ? new Date(log.created_at).toLocaleString() : '—'}
                        </td>
                        <td className="px-5 py-3 text-xs text-[#F2F6F3]">
                          {log.catering_name || 'Platform'}
                        </td>
                        <td className="px-5 py-3 text-xs font-mono text-[#75E0B0] font-medium">
                          {log.username || (log.user_id ? `User #${log.user_id}` : 'System')}
                        </td>
                        <td className="px-5 py-3 text-xs font-semibold text-[#F2F6F3]">
                          {log.action}
                        </td>
                        <td className="px-5 py-3 text-xs text-[#A1B0A7]">
                          {log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={filteredLogs.length}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SuperAdminAuditLogsPage;
