import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Search, ShieldAlert } from 'lucide-react';
import { superAdminService } from '../../services';
import type { CateringItem } from '../../types';

const SuperAdminAuditLogsPage: React.FC = () => {
  const [selectedScope, setSelectedScope] = useState<'all' | 'platform' | number>('all');
  const [search, setSearch] = useState('');

  const { data: caterings = [] } = useQuery<CateringItem[]>({
    queryKey: ['super-admin-caterings'],
    queryFn: async () => (await superAdminService.listCaterings()).data.data,
  });

  const { data: logs = [], isLoading } = useQuery<any[]>({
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB] tracking-tight">Audit Logs</h1>
          <p className="text-sm text-[#9CA3AF] mt-1">
            Inspect activity and security logs separately for each catering company or platform-wide.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by actor, action, entity..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#151D27] border border-[#263442] text-sm text-[#F9FAFB] placeholder-[#6B7280]"
          />
        </div>
      </div>

      {/* Per-Catering Selector Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setSelectedScope('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
            selectedScope === 'all'
              ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/40'
              : 'bg-[#151D27] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
          }`}
        >
          All Caterings
        </button>
        <button
          onClick={() => setSelectedScope('platform')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
            selectedScope === 'platform'
              ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/40'
              : 'bg-[#151D27] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
          }`}
        >
          Platform (Super Admin)
        </button>
        {caterings.map((c) => (
          <button
            key={c.id}
            onClick={() => setSelectedScope(c.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              selectedScope === c.id
                ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/40'
                : 'bg-[#151D27] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            {c.name}
            <span className="opacity-65 font-mono">({c.code})</span>
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-[#151D27] border border-[#263442] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#263442] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#34D399]" />
            <h2 className="text-base font-bold text-[#F9FAFB]">
              {selectedScope === 'all'
                ? 'All Catering & Platform Logs'
                : selectedScope === 'platform'
                ? 'Platform-Level Logs'
                : `${caterings.find((c) => c.id === selectedScope)?.name || 'Catering'} Logs`}
            </h2>
          </div>
          <span className="text-xs text-[#9CA3AF]">{filteredLogs.length} entries</span>
        </div>
        <div className="overflow-x-auto max-h-[560px]">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#111820] text-[#9CA3AF] text-xs uppercase sticky top-0">
              <tr>
                <th className="px-6 py-3">Timestamp</th>
                <th className="px-6 py-3">Catering</th>
                <th className="px-6 py-3">Actor</th>
                <th className="px-6 py-3">Action</th>
                <th className="px-6 py-3">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263442]">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-[#9CA3AF]">
                    Loading audit logs...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-[#9CA3AF]">
                    No audit logs found for this catering.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#1B2633]/40">
                    <td className="px-6 py-3 text-xs text-[#9CA3AF] font-mono whitespace-nowrap">
                      {log.created_at ? new Date(log.created_at).toLocaleString() : '—'}
                    </td>
                    <td className="px-6 py-3 text-xs text-[#F9FAFB]">{log.catering_name || 'Platform'}</td>
                    <td className="px-6 py-3 text-xs font-mono text-[#34D399]">
                      {log.username || (log.user_id ? `User #${log.user_id}` : 'System')}
                    </td>
                    <td className="px-6 py-3 text-xs font-semibold text-[#F9FAFB]">{log.action}</td>
                    <td className="px-6 py-3 text-xs text-[#9CA3AF]">
                      {log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SuperAdminAuditLogsPage;
