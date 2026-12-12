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
    return <div className="h-72 rounded-xl bg-white border border-[#E4E2DC] animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6 ">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1A1D1B]">Server Profile</h1>
        <p className="text-sm text-[#5A625D] mt-1">Assigned dining counter & account security</p>
      </div>

      <div className="bg-white rounded-xl border border-[#E4E2DC] shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] overflow-hidden">
        <div className="bg-[#DCE8DF]/50 border-b border-[#E4E2DC] p-7 flex items-center gap-4">
          <div className="w-16 h-16 rounded-lg bg-[#172B25] text-white flex items-center justify-center text-2xl font-extrabold shadow-lg shadow-sm">
            {data?.name?.[0] || 'F'}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#1A1D1B]">{data?.name || 'Food Server'}</h2>
            <p className="text-sm font-mono text-[#172B25] mt-0.5">{data?.server_code || '—'}</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ProfileField icon={<User className="w-4 h-4 text-[#172B25]" />} label="Server Name" value={data?.name} />
          <ProfileField icon={<IdCard className="w-4 h-4 text-[#172B25]" />} label="Server Code" value={data?.server_code} mono />
          <ProfileField icon={<Mail className="w-4 h-4 text-[#172B25]" />} label="Email" value={data?.email} />
          <ProfileField icon={<MapPin className="w-4 h-4 text-[#172B25]" />} label="Assigned Counter" value={data?.counter_name} />
          <div className="flex items-center justify-between pt-3 border-t border-[#E4E2DC]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#F6F5F0] border border-[#E4E2DC] flex items-center justify-center">
                <BadgeCheck className="w-4 h-4 text-[#172B25]" />
              </div>
              <div>
                <p className="text-xs text-[#5A625D] font-semibold">Account Status</p>
                <p className="text-sm font-bold text-[#1A1D1B]">{data?.is_active ? 'Active' : 'Inactive'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Link
        to="/server/change-password"
        className="flex items-center justify-between bg-white hover:bg-[#F6F5F0] rounded-lg border border-[#E4E2DC] px-5 py-4 shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] transition group"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#C1D5C6] flex items-center justify-center flex-shrink-0">
            <KeyRound className="w-5 h-5 text-[#172B25]" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#1A1D1B]">Change Password</p>
            <p className="text-xs text-[#5A625D]">Verify via email OTP to update your password</p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#5A625D] group-hover:text-[#172B25] transition" />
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
    <div className="w-9 h-9 rounded-xl bg-[#F6F5F0] border border-[#E4E2DC] flex items-center justify-center flex-shrink-0">
      {icon}
    </div>
    <div>
      <p className="text-xs text-[#5A625D] font-semibold">{label}</p>
      <p className={`text-sm font-bold text-[#1A1D1B] ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
    </div>
  </div>
);

export default ServerProfilePage;
