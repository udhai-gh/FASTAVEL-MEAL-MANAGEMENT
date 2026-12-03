import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { Building2, GraduationCap, IdCard, Lock, Mail, ShieldCheck, User } from 'lucide-react';

const StudentProfilePage: React.FC = () => {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ['student-profile', user?.user_id],
    queryFn: () => studentService.getProfile().then((r) => r.data.data),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  if (isLoading) {
    return <div className="h-72 rounded-3xl bg-white border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Student Profile</h1>
        <p className="text-sm text-slate-500 mt-1">Assigned hostel & dietary registration details</p>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-br from-emerald-500 to-teal-600 p-7 text-white flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center text-2xl font-extrabold">
            {data?.name?.[0] || 'S'}
          </div>
          <div>
            <h2 className="text-xl font-extrabold">{data?.name}</h2>
            <p className="text-sm font-mono text-emerald-100 mt-0.5">{data?.student_id}</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ProfileField icon={<User className="w-4 h-4 text-slate-400" />} label="Student Name" value={data?.name} />
          <ProfileField icon={<IdCard className="w-4 h-4 text-slate-400" />} label="Student ID" value={data?.student_id} mono />
          <ProfileField icon={<Mail className="w-4 h-4 text-slate-400" />} label="Registered Email" value={data?.email} />
          <ProfileField icon={<GraduationCap className="w-4 h-4 text-slate-400" />} label="Department" value={data?.department} />
          <ProfileField icon={<Building2 className="w-4 h-4 text-slate-400" />} label="Hostel Name" value={data?.hostel_name} />

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-slate-400" />
              </div>
              <div>
                <p className="text-xs text-slate-400 font-semibold">Food Category</p>
                <div className="mt-1">
                  <FoodCategoryBadge category={data?.food_category || 'VEG'} size="md" />
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/70">
              <Lock className="w-3 h-3" />
              Admin Assigned
            </span>
          </div>
        </div>
      </div>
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
    <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center flex-shrink-0">
      {icon}
    </div>
    <div>
      <p className="text-xs text-slate-400 font-semibold">{label}</p>
      <p className={`text-sm font-bold text-slate-800 ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
    </div>
  </div>
);

export default StudentProfilePage;
