import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { publicPhotoService } from '../services';
import { AlertCircle, Camera, CheckCircle2, Loader2, Upload, Utensils } from 'lucide-react';
import type { DropdownOptionItem, FoodCategory } from '../types';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function validateRollAgainstExample(rollNo: string, exampleRoll: string, checkLength = true): string | null {
  const cleanRoll = rollNo.trim().toUpperCase();
  const cleanEx = exampleRoll.trim().toUpperCase();
  if (!cleanEx) return null;
  if (checkLength && cleanRoll.length !== cleanEx.length) {
    return `Student ID must be ${cleanEx.length} characters matching format ${cleanEx}.`;
  }
  const limit = Math.min(cleanRoll.length, cleanEx.length);
  for (let i = 0; i < limit; i++) {
    const exCh = cleanEx[i];
    const ch = cleanRoll[i];
    if (/[0-9]/.test(exCh) && !/[0-9]/.test(ch)) {
      return `Position ${i + 1} must be a digit (0-9), matching ${cleanEx}.`;
    }
    if (/[A-Z]/.test(exCh) && !/[A-Z]/.test(ch)) {
      return `Position ${i + 1} must be a letter (A-Z), matching ${cleanEx}.`;
    }
    if (!/[A-Z0-9]/.test(exCh) && ch !== exCh) {
      return `Position ${i + 1} must be '${exCh}', matching ${cleanEx}.`;
    }
  }
  return null;
}

async function prepareRegistrationPhoto(file: File): Promise<{ file: File; previewUrl: string }> {
  const lower = file.name.toLowerCase();
  const isPng = file.type === 'image/png' || lower.endsWith('.png');
  const isJpg = file.type === 'image/jpeg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
  if (!isPng && !isJpg) {
    throw new Error('Only JPG, JPEG, and PNG images are allowed.');
  }

  if (file.size <= 480 * 1024) {
    return { file, previewUrl: URL.createObjectURL(file) };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Image processing failed.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const outMime = isPng ? 'image/png' : 'image/jpeg';
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Image compression failed.'));
            return;
          }
          const stem = file.name.replace(/\.[^.]+$/, '') || 'photo';
          const ext = isPng ? 'png' : 'jpg';
          const outFile = new File([blob], `${stem}.${ext}`, { type: outMime });
          resolve({ file: outFile, previewUrl: URL.createObjectURL(outFile) });
        },
        outMime,
        0.85
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Unable to read selected image file.'));
    };
    img.src = objUrl;
  });
}

const PublicRegistrationPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();

  const [loading, setLoading] = useState(true);
  const [linkError, setLinkError] = useState('');
  const [departments, setDepartments] = useState<DropdownOptionItem[]>([]);
  const [years, setYears] = useState<DropdownOptionItem[]>([]);
  const [hostels, setHostels] = useState<DropdownOptionItem[]>([]);
  const [exampleRoll, setExampleRoll] = useState('717825F255');
  const [exampleEmail, setExampleEmail] = useState('717825f255@kce.ac.in');
  const [emailDomain, setEmailDomain] = useState('@kce.ac.in');

  const [studentId, setStudentId] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailEdited, setEmailEdited] = useState(false);
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [foodCategory, setFoodCategory] = useState<FoodCategory>('VEG');
  const [hostelName, setHostelName] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedData, setSubmittedData] = useState<{
    student_id: string;
    name: string;
    email: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    publicPhotoService
      .getRegistrationOptions(token)
      .then((res) => {
        if (!active) return;
        const d = res.data?.data;
        setDepartments(d?.departments || []);
        setYears(d?.years || []);
        setHostels(d?.hostels || []);
        if (d?.example_roll_number) setExampleRoll(d.example_roll_number);
        if (d?.example_email) setExampleEmail(d.example_email);
        if (d?.email_domain) setEmailDomain(d.email_domain);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const e = err as { response?: { data?: { error?: { message?: string } } } };
        setLinkError(e?.response?.data?.error?.message || 'This registration link is invalid or inactive.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleStudentIdChange = (val: string) => {
    setStudentId(val);
    if (!emailEdited) {
      const clean = val.trim().toLowerCase();
      setEmail(clean ? `${clean}${emailDomain}` : '');
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSubmitError('');
    try {
      const prepared = await prepareRegistrationPhoto(file);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(prepared.file);
      setPhotoPreview(prepared.previewUrl);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Invalid photo file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanStudentId = studentId.trim().toUpperCase();
    const rollErr = validateRollAgainstExample(cleanStudentId, exampleRoll, true);
    if (rollErr) {
      setSubmitError(rollErr);
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail) || !cleanEmail.endsWith(emailDomain)) {
      setSubmitError(`College Email must be a valid ${emailDomain} address.`);
      return;
    }
    if (!photoFile) {
      setSubmitError('Please upload a JPG, JPEG, or PNG Student Photo.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const formData = new FormData();
      formData.append('student_id', cleanStudentId);
      formData.append('name', name.trim());
      formData.append('email', cleanEmail);
      formData.append('department', department);
      formData.append('year', year);
      formData.append('food_category', foodCategory);
      formData.append('hostel_name', hostelName);
      formData.append('photo', photoFile);

      const res = await publicPhotoService.submitRegistration(token, formData);
      const d = res.data?.data;
      setSubmittedData({
        student_id: d?.student_id || studentId.trim().toUpperCase(),
        name: d?.name || name.trim(),
        email: d?.email || cleanEmail,
      });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setSubmitError(e?.response?.data?.error?.message || 'Registration failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#101916] text-[#F2F6F3] flex items-center justify-center p-4 py-10">
      <div className="w-full max-w-lg bg-[#17231E] border border-[#2B3B32] rounded-xl shadow-[0_2px_8px_rgba(23,43,37,0.06)] p-6 sm:p-7 space-y-6">
        <div className="flex items-center gap-3.5 pb-4 border-b border-[#2B3B32]">
          <div className="w-10 h-10 rounded-lg bg-[#173D30] text-[#75E0B0] border border-[#75E0B0]/30 flex items-center justify-center shrink-0">
            <Utensils className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#F2F6F3]">Fastavel Student Registration</h1>
            <p className="text-xs text-[#A1B0A7]">Register your hostel dining account &amp; meal pass photo</p>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#75E0B0] mx-auto" />
            <p className="text-xs text-[#A1B0A7]">Loading registration form...</p>
          </div>
        ) : linkError ? (
          <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-red-300">Registration Link Unavailable</p>
              <p className="mt-1">{linkError}</p>
            </div>
          </div>
        ) : submittedData ? (
          <div className="p-6 rounded-lg bg-[#173D30]/60 border border-[#75E0B0]/35 space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-[#75E0B0] mx-auto" />
            <h2 className="text-base font-semibold text-[#F2F6F3]">Registration Submitted</h2>
            <p className="text-xs text-[#A1B0A7]">
              Your registration for <strong className="text-[#75E0B0] font-mono">{submittedData.student_id}</strong> (
              {submittedData.name}) has been submitted with email{' '}
              <span className="font-mono text-[#F2F6F3]">{submittedData.email}</span>.
            </p>
            <p className="text-[11px] text-[#A1B0A7]">
              Your account will become active after Admin reviews and approves your registration.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="fv-label">
                    Student ID * <span className="font-normal text-[#A1B0A7]">({exampleRoll.trim().length} chars)</span>
                  </label>
                  {studentId.trim().length > 0 && (
                    <span
                      className={`text-[11px] font-mono ${
                        studentId.trim().length === exampleRoll.trim().length
                          ? 'text-[#75E0B0]'
                          : 'text-[#E6AD62]'
                      }`}
                    >
                      {studentId.trim().length}/{exampleRoll.trim().length}
                    </span>
                  )}
                </div>
                <input
                  required
                  maxLength={exampleRoll.trim().length || undefined}
                  value={studentId}
                  onChange={(e) => handleStudentIdChange(e.target.value)}
                  placeholder={`e.g. ${exampleRoll}`}
                  className="fv-input font-mono uppercase"
                />
                {studentId.trim().length > 0 && validateRollAgainstExample(studentId, exampleRoll, false) && (
                  <p className="mt-1 text-[11px] text-red-400">
                    {validateRollAgainstExample(studentId, exampleRoll, false)}
                  </p>
                )}
              </div>

              <div>
                <label className="fv-label">Student Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter full name"
                  className="fv-input"
                />
              </div>
            </div>

            <div>
              <label className="fv-label">
                College Email * <span className="font-normal text-[#A1B0A7]">(must end with {emailDomain})</span>
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => {
                  setEmailEdited(true);
                  setEmail(e.target.value);
                }}
                placeholder={exampleEmail}
                className="fv-input font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="fv-label">Department *</label>
                <select
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="fv-input"
                >
                  <option value="">Select Department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="fv-label">Year *</label>
                <select
                  required
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="fv-input"
                >
                  <option value="">Select Year</option>
                  {years.map((y) => (
                    <option key={y.id} value={y.name}>
                      {y.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="fv-label">Hostel Name *</label>
                <select
                  required
                  value={hostelName}
                  onChange={(e) => setHostelName(e.target.value)}
                  className="fv-input"
                >
                  <option value="">Select Hostel</option>
                  {hostels.map((h) => (
                    <option key={h.id} value={h.name}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="fv-label">Food Preference *</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: 'VEG', label: 'Veg' },
                      { value: 'NON_VEG', label: 'Non-Veg' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFoodCategory(opt.value)}
                      className={`py-2 rounded-lg border text-xs font-semibold transition-colors ${
                        foodCategory === opt.value
                          ? opt.value === 'VEG'
                            ? 'border-[#75E0B0] bg-[#173D30] text-[#75E0B0]'
                            : 'border-[#E6AD62] bg-[#F7EAE3] text-[#E6AD62]'
                          : 'border-[#2B3B32] bg-[#101916] text-[#A1B0A7] hover:bg-[#1D2D25]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="fv-label">Student Photo * (JPG, JPEG, PNG)</label>
              <label className="cursor-pointer block rounded-lg border-2 border-dashed border-[#2B3B32] bg-[#101916] hover:border-[#75E0B0] p-4 text-center transition-colors">
                <input
                  type="file"
                  accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={handlePhotoChange}
                />
                {photoPreview ? (
                  <div className="space-y-2">
                    <img
                      src={photoPreview}
                      alt="Selected student photo"
                      className="w-24 h-24 rounded-full object-cover mx-auto border-2 border-[#75E0B0]"
                    />
                    <p className="text-xs font-medium text-[#75E0B0]">{photoFile?.name}</p>
                    <p className="text-[11px] text-[#A1B0A7]">Click to change photo</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 py-2">
                    <div className="w-10 h-10 rounded-lg bg-[#173D30] text-[#75E0B0] flex items-center justify-center mx-auto">
                      <Camera className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-semibold text-[#F2F6F3]">Click to upload passport-style photo</p>
                    <p className="text-[11px] text-[#A1B0A7]">JPG, JPEG, or PNG up to 512 KB</p>
                  </div>
                )}
              </label>
            </div>

            {submitError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs font-medium text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <button type="submit" disabled={submitting} className="fv-btn-primary w-full py-2.5">
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Submitting Registration...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Submit Registration
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default PublicRegistrationPage;
