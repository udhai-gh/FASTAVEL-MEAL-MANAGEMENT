import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Settings, ShieldAlert } from 'lucide-react';
import { superAdminService } from '../../services';
import type { PlatformSettingItem } from '../../types';

const SuperAdminSettingsPage: React.FC = () => {
  const qc = useQueryClient();
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const { data: settings = [] } = useQuery<PlatformSettingItem[]>({
    queryKey: ['super-admin-settings'],
    queryFn: async () => (await superAdminService.getSettings()).data.data,
  });

  const { data: logs = [] } = useQuery<any[]>({
    queryKey: ['super-admin-audit-logs'],
    queryFn: async () => (await superAdminService.listAuditLogs()).data.data,
  });

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const s of settings) next[s.setting_key] = s.setting_value;
    setSettingsMap(next);
  }, [settings]);

  const saveMut = useMutation({
    mutationFn: () => superAdminService.updateSettings(settingsMap),
    onSuccess: () => {
      setSavedMsg('Platform settings saved.');
      qc.invalidateQueries({ queryKey: ['super-admin-settings'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#F9FAFB] tracking-tight">Platform Settings & Audit Logs</h1>
        <p className="text-sm text-[#9CA3AF] mt-1">
          Configure global SaaS settings and inspect cross-catering platform audit activity.
        </p>
      </div>

      <div className="rounded-2xl bg-[#151D27] border border-[#263442] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#34D399]" />
            <h2 className="text-base font-bold text-[#F9FAFB]">Global Settings</h2>
          </div>
          <button
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 font-bold text-sm"
          >
            <Save className="w-4 h-4" />
            Save Settings
          </button>
        </div>
        {savedMsg && <p className="text-xs text-emerald-300">{savedMsg}</p>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(settingsMap).map(([key, val]) => (
            <div key={key} className="space-y-1.5">
              <label className="text-xs font-mono text-[#9CA3AF]">{key}</label>
              <input
                value={val}
                onChange={(e) => setSettingsMap({ ...settingsMap, [key]: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0F14] border border-[#263442] text-sm text-[#F9FAFB]"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-[#151D27] border border-[#263442] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#263442] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#34D399]" />
          <h2 className="text-base font-bold text-[#F9FAFB]">Platform Audit Logs</h2>
        </div>
        <div className="overflow-x-auto max-h-[480px]">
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
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-[#1B2633]/40">
                  <td className="px-6 py-3 text-xs text-[#9CA3AF] font-mono">
                    {log.created_at ? new Date(log.created_at).toLocaleString() : '—'}
                  </td>
                  <td className="px-6 py-3 text-xs text-[#F9FAFB]">{log.catering_name || 'Platform'}</td>
                  <td className="px-6 py-3 text-xs font-mono text-[#34D399]">{log.username || `User #${log.user_id}`}</td>
                  <td className="px-6 py-3 text-xs font-semibold text-[#F9FAFB]">{log.action}</td>
                  <td className="px-6 py-3 text-xs text-[#9CA3AF]">
                    {log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SuperAdminSettingsPage;
