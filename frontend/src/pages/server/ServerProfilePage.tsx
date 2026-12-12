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
    return <div className="h-72 rounded-xl bg-[#17231E] border border-[#2B3B32] animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6 ">
      <div>
        <h1 className="text-2xl font-extrabold text-[#F2F6F3]">Server Profile</h1>
        <p className="text-sm text-[#A1B0A7] mt-1">Assigned dining counter & account security</p>
      </div>

      <div className="bg-[#17231E] rounded-xl border border-[#2B3B32] shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] overflow-hidden">
        <div className="bg-[#173D30] border-b border-[#2B3B32] p-7 flex items-center gap-4">
          <div className="w-16 h-16 rounded-lg bg-[#75E0B0] text-[#0B120F] flex items-center justify-center text-2xl font-extrabold shadow-lg shadow-sm">
            {data?.name?.[0] || 'F'}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#F2F6F3]">{data?.name || 'Food Server'}</h2>
            <p className="text-sm font-mono text-[#75E0B0] mt-0.5">{data?.server_code || '—'}</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ProfileField icon={<User className="w-4 h-4 text-[#75E0B0]" />} label="Server Name" value={data?.name} />
          <ProfileField icon={<IdCard className="w-4 h-4 text-[#75E0B0]" />} label="Server Code" value={data?.server_code} mono />
          <ProfileField icon={<Mail className="w-4 h-4 text-[#75E0B0]" />} label="Email" value={data?.email} />
          <ProfileField icon={<MapPin className="w-4 h-4 text-[#75E0B0]" />} label="Assigned Counter" value={data?.counter_name} />
          <div className="flex items-center justify-between pt-3 border-t border-[#2B3B32]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#1D2D25] border border-[#2B3B32] flex items-center justify-center">
                <BadgeCheck className="w-4 h-4 text-[#75E0B0]" />
              </div>
              <div>
                <p className="text-xs text-[#A1B0A7] font-semibold">Account Status</p>
                <p className="text-sm font-bold text-[#F2F6F3]">{data?.is_active ? 'Active' : 'Inactive'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Link
        to="/server/change-password"
        className="flex items-center justify-between bg-[#17231E] hover:bg-[#1D2D25] rounded-lg border border-[#2B3B32] px-5 py-4 shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] transition group"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#75E0B0]/35 flex items-center justify-center flex-shrink-0">
            <KeyRound className="w-5 h-5 text-[#75E0B0]" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#F2F6F3]">Change Password</p>
            <p className="text-xs text-[#A1B0A7]">Verify via email OTP to update your password</p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#A1B0A7] group-hover:text-[#75E0B0] transition" />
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
    <div className="w-9 h-9 rounded-xl bg-[#1D2D25] border border-[#2B3B32] flex items-center justify-center flex-shrink-0">
      {icon}
    </div>
    <div>
      <p className="text-xs text-[#A1B0A7] font-semibold">{label}</p>
      <p className={`text-sm font-bold text-[#F2F6F3] ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
    </div>
  </div>
);

export default ServerProfilePage;
