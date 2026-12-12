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
        <div className="flex items-center gap-2 pb-3 border-b border-[#E4E2DC]">
          <Settings className="w-4 h-4 text-[#172B25]" />
          <h2 className="text-sm font-semibold text-[#1A1D1B]">Global Configuration</h2>
        </div>

        {savedMsg && (
          <div className="flex items-center gap-2 rounded-lg bg-[#DCE8DF]/60 border border-[#C1D5C6] px-3 py-2 text-xs text-[#172B25]">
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
