import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import {
  Building2,
  Camera,
  CheckCircle2,
  ChevronRight,
  Edit3,
  GraduationCap,
  IdCard,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Save,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 5 * 1024 * 1024;

async function compressProfilePhoto(file: File): Promise<File> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Only JPEG, PNG, and WebP images are allowed.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image file must be under 5 MB.');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas is unavailable in this browser.'));
        return;
      }
      // Center-crop square
      const minDim = Math.min(img.width, img.height);
      const sx = (img.width - minDim) / 2;
      const sy = (img.height - minDim) / 2;
      ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to process image.'));
            return;
          }
          resolve(new File([blob], 'profile.jpg', { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.86
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to read image file.'));
    };
    img.src = objectUrl;
  });
}

const StudentProfilePage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [deptInput, setDeptInput] = useState('');
  const [hostelInput, setHostelInput] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['student-profile', user?.user_id],
    queryFn: () => studentService.getProfile().then((r) => r.data.data),
    enabled: !!user?.user_id,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const invalidateProfile = () => {
    queryClient.invalidateQueries({ queryKey: ['student-profile'] });
    queryClient.invalidateQueries({ queryKey: ['student-meals-today'] });
    queryClient.invalidateQueries({ queryKey: ['student-tokens'] });
  };

  const photoUploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const processed = await compressProfilePhoto(file);
      return studentService.uploadProfilePhoto(processed);
    },
    onSuccess: () => {
      setErrorMsg('');
      setStatusMsg('Profile photo updated.');
      invalidateProfile();
      setTimeout(() => setStatusMsg(''), 3500);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } }; message?: string };
      setStatusMsg('');
      setErrorMsg(e?.response?.data?.error?.message || e?.message || 'Failed to upload profile photo.');
    },
  });

  const photoRemoveMutation = useMutation({
    mutationFn: () => studentService.deleteProfilePhoto(),
    onSuccess: () => {
      setErrorMsg('');
      setStatusMsg('Profile photo removed.');
      invalidateProfile();
      setTimeout(() => setStatusMsg(''), 3500);
    },
    onError: () => {
      setStatusMsg('');
      setErrorMsg('Failed to remove profile photo.');
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      studentService.updateProfile({
        name: nameInput.trim(),
        department: deptInput.trim(),
        hostel_name: hostelInput.trim(),
      }),
    onSuccess: () => {
      setErrorMsg('');
      setEditing(false);
      setStatusMsg('Profile details updated.');
      invalidateProfile();
      setTimeout(() => setStatusMsg(''), 3500);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setStatusMsg('');
      setErrorMsg(e?.response?.data?.error?.message || 'Failed to update profile.');
    },
  });

  const startEditing = () => {
    setNameInput(data?.name || '');
    setDeptInput(data?.department || '');
    setHostelInput(data?.hostel_name || '');
    setErrorMsg('');
    setEditing(true);
  };

  if (isLoading) {
    return <div className="h-72 rounded-xl bg-white border border-[#E6E3DA] animate-pulse" />;
  }

  return (
    <div className="max-w-xl space-y-6 ">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#252B29]">My Profile</h1>
          <p className="text-sm text-[#5C6461] mt-1">Manage your photo &amp; personal hostel details</p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F7F5EF] hover:bg-[#EAE8E1] border border-[#E6E3DA] text-xs font-bold text-[#252B29] transition"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#142D25]" />
            Edit Details
          </button>
        )}
      </div>

      {(statusMsg || errorMsg) && (
        <div
          className={`p-3.5 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
            errorMsg
              ? 'bg-red-500/10 border-red-500/35 text-red-700'
              : 'bg-[#142D25]/10 border-[#22C55E]/35 text-[#142D25]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{errorMsg || statusMsg}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-[#E6E3DA] shadow-lg shadow-[0_1px_2px_rgba(23,43,37,0.04)] overflow-hidden">
        {/* Profile Header + Photo Upload */}
        <div className="bg-[#E6EFE8]/50 border-b border-[#E6E3DA] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative flex-shrink-0">
              <div className="w-20 h-20 rounded-full bg-[#142D25] text-white flex items-center justify-center text-2xl font-extrabold shadow-lg shadow-sm overflow-hidden border-2 border-[#142D25]">
                {data?.profile_photo_url ? (
                  <img
                    src={data.profile_photo_url}
                    alt={data?.name || 'Student'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-9 h-9 text-slate-950" />
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={photoUploadMutation.isPending}
                title="Upload or change profile photo"
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#10B981] hover:bg-[#34D399] text-slate-950 border-2 border-[#151D27] flex items-center justify-center shadow-md transition"
              >
                {photoUploadMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#252B29]">{data?.name}</h2>
              <p className="text-sm font-mono text-[#142D25] mt-0.5">{data?.student_id}</p>
              <p className="text-[11px] text-[#5C6461] mt-1">
                Photo appears in your Meal QR &amp; Food Server scanner
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) photoUploadMutation.mutate(f);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={photoUploadMutation.isPending}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-slate-950 text-xs font-extrabold transition disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5" />
              {data?.profile_photo_url ? 'Change Photo' : 'Upload Photo'}
            </button>
            {data?.profile_photo_url && (
              <button
                type="button"
                onClick={() => photoRemoveMutation.mutate()}
                disabled={photoRemoveMutation.isPending}
                title="Remove photo"
                className="p-2 rounded-xl bg-[#F7F5EF] hover:bg-red-500/15 border border-[#E6E3DA] text-[#5C6461] hover:text-red-700 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Profile Details */}
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateProfileMutation.mutate();
            }}
            className="p-6 space-y-4"
          >
            <div>
              <label className="block text-xs font-bold text-[#5C6461] mb-1">Student Name</label>
              <input
                required
                minLength={2}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="fv-input"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#5C6461] mb-1">Department</label>
                <input
                  required
                  value={deptInput}
                  onChange={(e) => setDeptInput(e.target.value)}
                  className="fv-input"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#5C6461] mb-1">Hostel Name</label>
                <input
                  required
                  value={hostelInput}
                  onChange={(e) => setHostelInput(e.target.value)}
                  className="fv-input"
                />
              </div>
            </div>
            <p className="text-[11px] text-[#5C6461] flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-[#5C6461]" />
              Student ID, Email, Role, and Food Category are protected and cannot be edited.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setErrorMsg('');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F7F5EF] border border-[#E6E3DA] text-xs font-bold text-[#5C6461] hover:text-[#252B29]"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateProfileMutation.isPending}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#142D25] hover:bg-[#0E211B] text-white text-xs font-extrabold disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {updateProfileMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-6 space-y-4">
            <ProfileField icon={<User className="w-4 h-4 text-[#142D25]" />} label="Student Name" value={data?.name} />
            <ProfileField icon={<IdCard className="w-4 h-4 text-[#142D25]" />} label="Student ID" value={data?.student_id} mono />
            <ProfileField icon={<Mail className="w-4 h-4 text-[#142D25]" />} label="Registered Email" value={data?.email} />
            <ProfileField icon={<GraduationCap className="w-4 h-4 text-[#142D25]" />} label="Department" value={data?.department} />
            <ProfileField icon={<Building2 className="w-4 h-4 text-[#142D25]" />} label="Hostel Name" value={data?.hostel_name} />

            <div className="flex items-center justify-between pt-3 border-t border-[#E6E3DA]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#F7F5EF] border border-[#E6E3DA] flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-[#142D25]" />
                </div>
                <div>
                  <p className="text-xs text-[#5C6461] font-semibold">Food Category</p>
                  <div className="mt-1">
                    <FoodCategoryBadge category={data?.food_category || 'VEG'} size="md" />
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C6461] bg-[#F7F5EF] px-2.5 py-1 rounded-lg border border-[#E6E3DA]">
                <Lock className="w-3 h-3" />
                Admin Assigned
              </span>
            </div>
          </div>
        )}
      </div>

      <Link
        to="/student/change-password"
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

export default StudentProfilePage;
