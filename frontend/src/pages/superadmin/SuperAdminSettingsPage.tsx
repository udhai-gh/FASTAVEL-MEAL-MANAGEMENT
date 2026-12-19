import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Save, Settings } from 'lucide-react';
import { superAdminService } from '../../services';
import { PageHeader } from '../../components/ui';
import type { PlatformSettingItem } from '../../types';

const SuperAdminSettingsPage: React.FC = () => {
  const qc = useQueryClient();
  const [settingsMap, setSettingsMap] = useState<Record<string, string>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const { data: settings = [] } = useQuery<PlatformSettingItem[]>({
    queryKey: ['super-admin-settings'],
    queryFn: async () => (await superAdminService.getSettings()).data.data,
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
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Platform Settings"
        description="Configure global SaaS settings applied across the Fastavel platform."
        actions={
          <button
            type="button"
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending}
            className="fv-btn-primary"
          >
            <Save className="w-4 h-4" />
            {saveMut.isPending ? 'Saving...' : 'Save Settings'}
          </button>
        }
      />

      <div className="fv-card p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-[#2B3B32]">
          <Settings className="w-4 h-4 text-[#75E0B0]" />
          <h2 className="text-sm font-semibold text-[#F2F6F3]">Global Configuration</h2>
        </div>

        {savedMsg && (
          <div className="flex items-center gap-2 rounded-lg bg-[#173D30]/70 border border-[#75E0B0]/35 px-3 py-2 text-xs text-[#75E0B0]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(settingsMap).map(([key, val]) => (
            <div key={key}>
              <label className="fv-label font-mono">{key}</label>
              <input
                value={val}
                onChange={(e) => setSettingsMap({ ...settingsMap, [key]: e.target.value })}
                className="fv-input"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default SuperAdminSettingsPage;
