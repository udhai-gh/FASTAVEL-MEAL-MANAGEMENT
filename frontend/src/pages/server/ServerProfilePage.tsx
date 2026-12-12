import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { serverService } from '../../services';
import { BadgeCheck, ChevronRight, IdCard, KeyRound, Mail, MapPin, User } from 'lucide-react';

const ServerProfilePage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['server-profile'],
    queryFn: () => serverService.getProfile().then((r) => r.data.data),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  if (isLoading) {
    return <div className="h-72 rounded-xl bg-white border border-[#E6E3DA] animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6 ">
      <div>
        <h1 className="text-2xl font-extrabold text-[#252B29]">Server Profile</h1>
        <p className="text-sm text-[#5C6461] mt-1">Assigned dining counter & account security</p>
      </div>

      <div className="bg-white rounded-xl border border-[#E6E3DA] shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] overflow-hidden">
        <div className="bg-[#E6EFE8]/50 border-b border-[#E6E3DA] p-7 flex items-center gap-4">
          <div className="w-16 h-16 rounded-lg bg-[#142D25] text-white flex items-center justify-center text-2xl font-extrabold shadow-lg shadow-sm">
            {data?.name?.[0] || 'F'}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#252B29]">{data?.name || 'Food Server'}</h2>
            <p className="text-sm font-mono text-[#142D25] mt-0.5">{data?.server_code || '—'}</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ProfileField icon={<User className="w-4 h-4 text-[#142D25]" />} label="Server Name" value={data?.name} />
          <ProfileField icon={<IdCard className="w-4 h-4 text-[#142D25]" />} label="Server Code" value={data?.server_code} mono />
          <ProfileField icon={<Mail className="w-4 h-4 text-[#142D25]" />} label="Email" value={data?.email} />
          <ProfileField icon={<MapPin className="w-4 h-4 text-[#142D25]" />} label="Assigned Counter" value={data?.counter_name} />
          <div className="flex items-center justify-between pt-3 border-t border-[#E6E3DA]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F7F5EF] border border-[#E6E3DA] flex items-center justify-center">
                <BadgeCheck className="w-4 h-4 text-[#142D25]" />
              </div>
              <div>
                <p className="text-xs text-[#5C6461] font-semibold">Account Status</p>
                <p className="text-sm font-bold text-[#252B29]">{data?.is_active ? 'Active' : 'Inactive'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Link
        to="/server/change-password"
        className="flex items-center justify-between bg-white hover:bg-[#F7F5EF] rounded-lg border border-[#E6E3DA] px-5 py-4 shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] transition group"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#A9BDAA] flex items-center justify-center flex-shrink-0">
            <KeyRound className="w-5 h-5 text-[#142D25]" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#252B29]">Change Password</p>
            <p className="text-xs text-[#5C6461]">Verify via email OTP to update your password</p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#5C6461] group-hover:text-[#142D25] transition" />
      </Link>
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
    <div className="w-9 h-9 rounded-xl bg-[#F7F5EF] border border-[#E6E3DA] flex items-center justify-center flex-shrink-0">
      {icon}
    </div>
    <div>
      <p className="text-xs text-[#5C6461] font-semibold">{label}</p>
      <p className={`text-sm font-bold text-[#252B29] ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
    </div>
  </div>
);

export default ServerProfilePage;
