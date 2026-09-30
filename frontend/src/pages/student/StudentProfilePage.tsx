import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { studentService } from '../../services';
import { Building2, Mail, MapPin, User } from 'lucide-react';

const StudentProfilePage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['student-profile'],
    queryFn: () => studentService.getProfile().then((r) => r.data.data),
  });

  if (isLoading) {
    return <div className="animate-pulse space-y-4">{[1, 2, 3].map((i) => <div key={i} className="h-16 bg-slate-100 rounded-2xl" />)}</div>;
  }

  const profile = data as Record<string, string>;

  return (
    <div className="space-y-6 max-w-lg">
      <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Avatar header */}
        <div className="bg-gradient-to-br from-green-50 to-emerald-50 p-8 text-center border-b border-slate-100">
          <div className="w-20 h-20 rounded-full bg-green-600 flex items-center justify-center mx-auto mb-3">
            <span className="text-3xl font-bold text-white">{profile?.name?.[0] || 'S'}</span>
          </div>
          <h2 className="text-xl font-bold text-slate-800">{profile?.name}</h2>
          <p className="text-slate-500 text-sm mt-1">{profile?.student_id}</p>
          <span className={`inline-block mt-2 text-xs px-3 py-1 rounded-full font-medium ${profile?.is_active === 'true' || profile?.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
            {profile?.is_active === 'true' || profile?.is_active ? 'Active' : 'Inactive'}
          </span>
        </div>

        {/* Details */}
        <div className="p-6 space-y-4">
          <InfoRow icon={<Mail className="w-4 h-4 text-slate-400" />} label="Email" value={profile?.email} />
          <InfoRow icon={<Building2 className="w-4 h-4 text-slate-400" />} label="Hostel" value={profile?.hostel} />
          <InfoRow icon={<MapPin className="w-4 h-4 text-slate-400" />} label="Block" value={profile?.block} />
          <InfoRow icon={<User className="w-4 h-4 text-slate-400" />} label="Room Number" value={profile?.room_number} />
        </div>
      </div>
    </div>
  );
};

const InfoRow: React.FC<{ icon: React.ReactNode; label: string; value?: string }> = ({ icon, label, value }) => (
  <div className="flex items-center gap-3">
    <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center flex-shrink-0 border border-slate-100">
      {icon}
    </div>
    <div>
      <p className="text-xs text-slate-400 font-medium">{label}</p>
      <p className="text-sm font-semibold text-slate-800">{value || '—'}</p>
    </div>
  </div>
);

export default StudentProfilePage;
