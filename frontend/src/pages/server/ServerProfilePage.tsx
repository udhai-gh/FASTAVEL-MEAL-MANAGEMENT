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
    return <div className="h-72 rounded-xl bg-white border border-[#E5E7E4] animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6 ">
      <div>
        <h1 className="text-2xl font-extrabold text-[#172B25]">Server Profile</h1>
        <p className="text-sm text-[#5F6E68] mt-1">Assigned dining counter & account security</p>
      </div>

      <div className="bg-white rounded-xl border border-[#E5E7E4] shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] overflow-hidden">
        <div className="bg-[#E8F3EE] border-b border-[#E5E7E4] p-7 flex items-center gap-4">
          <div className="w-16 h-16 rounded-lg bg-[#173D30] text-white flex items-center justify-center text-2xl font-extrabold shadow-lg shadow-sm">
            {data?.name?.[0] || 'F'}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#172B25]">{data?.name || 'Food Server'}</h2>
            <p className="text-sm font-mono text-[#173D30] mt-0.5">{data?.server_code || '—'}</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ProfileField icon={<User className="w-4 h-4 text-[#173D30]" />} label="Server Name" value={data?.name} />
          <ProfileField icon={<IdCard className="w-4 h-4 text-[#173D30]" />} label="Server Code" value={data?.server_code} mono />
          <ProfileField icon={<Mail className="w-4 h-4 text-[#173D30]" />} label="Email" value={data?.email} />
          <ProfileField icon={<MapPin className="w-4 h-4 text-[#173D30]" />} label="Assigned Counter" value={data?.counter_name} />
          <div className="flex items-center justify-between pt-3 border-t border-[#E5E7E4]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FAF9F5] border border-[#E5E7E4] flex items-center justify-center">
                <BadgeCheck className="w-4 h-4 text-[#173D30]" />
              </div>
              <div>
                <p className="text-xs text-[#5F6E68] font-semibold">Account Status</p>
                <p className="text-sm font-bold text-[#172B25]">{data?.is_active ? 'Active' : 'Inactive'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Link
        to="/server/change-password"
        className="flex items-center justify-between bg-white hover:bg-[#FAF9F5] rounded-lg border border-[#E5E7E4] px-5 py-4 shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] transition group"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#C5DFD3] flex items-center justify-center flex-shrink-0">
            <KeyRound className="w-5 h-5 text-[#173D30]" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#172B25]">Change Password</p>
            <p className="text-xs text-[#5F6E68]">Verify via email OTP to update your password</p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#5F6E68] group-hover:text-[#173D30] transition" />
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
    <div className="w-9 h-9 rounded-xl bg-[#FAF9F5] border border-[#E5E7E4] flex items-center justify-center flex-shrink-0">
      {icon}
    </div>
    <div>
      <p className="text-xs text-[#5F6E68] font-semibold">{label}</p>
      <p className={`text-sm font-bold text-[#172B25] ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
    </div>
  </div>
);

export default ServerProfilePage;
