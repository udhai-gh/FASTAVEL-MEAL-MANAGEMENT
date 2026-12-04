import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import { Building2, ChevronRight, GraduationCap, IdCard, KeyRound, Lock, Mail, ShieldCheck, User } from 'lucide-react';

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
    return <div className="h-72 rounded-3xl bg-[#151D27] border border-[#263442] animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6 animate-fade-slide-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Student Profile</h1>
        <p className="text-sm text-[#9CA3AF] mt-1">Assigned hostel & dietary registration details</p>
      </div>

      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg shadow-black/25 overflow-hidden">
        <div className="bg-gradient-to-br from-[#10B981]/25 via-[#1B2633] to-[#151D27] border-b border-[#263442] p-7 flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#34D399] text-slate-950 flex items-center justify-center text-2xl font-extrabold shadow-lg shadow-emerald-950/50">
            {data?.name?.[0] || 'S'}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#F9FAFB]">{data?.name}</h2>
            <p className="text-sm font-mono text-[#34D399] mt-0.5">{data?.student_id}</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <ProfileField icon={<User className="w-4 h-4 text-[#34D399]" />} label="Student Name" value={data?.name} />
          <ProfileField icon={<IdCard className="w-4 h-4 text-[#34D399]" />} label="Student ID" value={data?.student_id} mono />
          <ProfileField icon={<Mail className="w-4 h-4 text-[#34D399]" />} label="Registered Email" value={data?.email} />
          <ProfileField icon={<GraduationCap className="w-4 h-4 text-[#34D399]" />} label="Department" value={data?.department} />
          <ProfileField icon={<Building2 className="w-4 h-4 text-[#34D399]" />} label="Hostel Name" value={data?.hostel_name} />

          <div className="flex items-center justify-between pt-3 border-t border-[#263442]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#1B2633] border border-[#263442] flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-[#34D399]" />
              </div>
              <div>
                <p className="text-xs text-[#9CA3AF] font-semibold">Food Category</p>
                <div className="mt-1">
                  <FoodCategoryBadge category={data?.food_category || 'VEG'} size="md" />
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9CA3AF] bg-[#1B2633] px-2.5 py-1 rounded-lg border border-[#263442]">
              <Lock className="w-3 h-3" />
              Admin Assigned
            </span>
          </div>
        </div>
      </div>

      <Link
        to="/student/change-password"
        className="flex items-center justify-between bg-[#151D27] hover:bg-[#1B2633] rounded-2xl border border-[#263442] px-5 py-4 shadow-lg shadow-black/25 transition group"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center flex-shrink-0">
            <KeyRound className="w-5 h-5 text-[#34D399]" />
          </div>
          <div>
            <p className="text-sm font-bold text-[#F9FAFB]">Change Password</p>
            <p className="text-xs text-[#9CA3AF]">Verify via email OTP to update your password</p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[#9CA3AF] group-hover:text-[#34D399] transition" />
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
    <div className="w-9 h-9 rounded-xl bg-[#1B2633] border border-[#263442] flex items-center justify-center flex-shrink-0">
      {icon}
    </div>
    <div>
      <p className="text-xs text-[#9CA3AF] font-semibold">{label}</p>
      <p className={`text-sm font-bold text-[#F9FAFB] ${mono ? 'font-mono' : ''}`}>{value || '—'}</p>
    </div>
  </div>
);

export default StudentProfilePage;
