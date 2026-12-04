import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { serverService } from '../../services';
import { ChangePasswordCard } from '../../components/ChangePasswordCard';
import { BadgeCheck, IdCard, Mail, MapPin, User } from 'lucide-react';

const ServerProfilePage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['server-profile'],
    queryFn: () => serverService.getProfile().then((r) => r.data.data),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  if (isLoading) {
    return <div className="h-72 rounded-3xl bg-[#151D27] border border-[#263442] animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6 animate-fade-slide-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Server Profile</h1>
        <p className="text-sm text-[#9CA3AF] mt-1">Assigned dining counter & account security</p>
      </div>

      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg shadow-black/25 overflow-hidden">
        <div className="bg-gradient-to-br from-[#10B981]/25 via-[#1B2633] to-[#151D27] border-b border-[#263442] p-7 flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#34D399] text-slate-950 flex items-center justify-center text-2xl font-extrabold shadow-lg shadow-emerald-950/50">
            {data?.name?.[0] || 'F'}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#F9FAFB]">{data?.name || 'Food Server'}</h2>
            <p className="text-sm font-mono text-[#34D399] mt-0.5">{data?.server_code || '—'}</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ProfileField icon={<User className="w-4 h-4 text-[#34D399]" />} label="Server Name" value={data?.name} />
          <ProfileField icon={<IdCard className="w-4 h-4 text-[#34D399]" />} label="Server Code" value={data?.server_code} mono />
          <ProfileField icon={<Mail className="w-4 h-4 text-[#34D399]" />} label="Email" value={data?.email} />
          <ProfileField icon={<MapPin className="w-4 h-4 text-[#34D399]" />} label="Assigned Counter" value={data?.counter_name} />
          <div className="flex items-center justify-between pt-3 border-t border-[#263442]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#1B2633] border border-[#263442] flex items-center justify-center">
                <BadgeCheck className="w-4 h-4 text-[#34D399]" />
              </div>
              <div>
                <p className="text-xs text-[#9CA3AF] font-semibold">Account Status</p>
                <p className="text-sm font-bold text-[#F9FAFB]">{data?.is_active ? 'Active' : 'Inactive'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ChangePasswordCard
        onSubmit={async (currentPassword, newPassword) => {
          await serverService.changePassword(currentPassword, newPassword);
        }}
      />
    </div>
  );
};

const ProfileField: React.FC<{ icon: React.ReactNode; label: string; value?: string; mono?: boolean }> = ({
  icon,
  label,
  value,
  mono,
}) => (
  <div className="flex items-center gap-3">
    <div className="w-9 h-9 rounded-xl bg-[#1B2633] border border-[#263442] flex items-center justify-center flex-shrink-0">
      {icon}
    </div>
    <div>
      <p className="text-xs text-[#9CA3AF] font-semibold">{label}</p>
      <p className={`text-sm font-bold text-[#F9FAFB] ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
    </div>
  </div>
);

export default ServerProfilePage;
