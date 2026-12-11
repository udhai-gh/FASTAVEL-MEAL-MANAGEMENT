import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { publicPhotoService } from '../services';
import { AlertCircle, Camera, CheckCircle2, Loader2, Upload, Utensils } from 'lucide-react';

async function prepareUploadFile(file: File): Promise<{ file: File; previewUrl: string }> {
  const lower = file.name.toLowerCase();
  const isPng = file.type === 'image/png' || lower.endsWith('.png');
  const isJpg = file.type === 'image/jpeg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
  if (!isPng && !isJpg) {
    throw new Error('Only JPG, JPEG, and PNG images are allowed.');
  }

  // If already <= 480 KB, send original file directly
  if (file.size <= 480 * 1024) {
    const previewUrl = URL.createObjectURL(file);
    return { file, previewUrl };
  }

  // Compress large camera photos into <= 512 KB JPEG/PNG while keeping valid format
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

const PublicPhotoUploadPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const [linkLoading, setLinkLoading] = useState(true);
  const [linkError, setLinkError] = useState('');
  const [className, setClassName] = useState('');

  const [studentName, setStudentName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedInfo, setSubmittedInfo] = useState<{
    roll_number: string;
    submitted_name: string;
    class_name: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLinkLoading(true);
    setLinkError('');
    publicPhotoService
      .getLinkInfo(token)
      .then((res) => {
        if (!active) return;
        setClassName(res.data?.data?.class_name || '');
      })
      .catch((err: unknown) => {
        if (!active) return;
        const e = err as { response?: { data?: { error?: { message?: string } } } };
        setLinkError(e?.response?.data?.error?.message || 'This photo collection link is invalid or inactive.');
      })
      .finally(() => {
        if (active) setLinkLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSubmitError('');
    try {
      const prepared = await prepareUploadFile(file);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(prepared.file);
      setPhotoPreview(prepared.previewUrl);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Invalid image file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoFile) {
      setSubmitError('Please select a JPG, JPEG, or PNG photo.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const formData = new FormData();
      formData.append('student_name', studentName.trim());
      formData.append('roll_number', rollNumber.trim().toUpperCase());
      formData.append('photo', photoFile);
      const res = await publicPhotoService.submitPhoto(token, formData);
      const d = res.data?.data;
      setSubmittedInfo({
        roll_number: d?.roll_number || rollNumber.trim().toUpperCase(),
        submitted_name: d?.submitted_name || studentName.trim(),
        class_name: d?.class_name || className,
      });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setSubmitError(e?.response?.data?.error?.message || 'Failed to submit photo. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F14] text-[#F9FAFB] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 sm:p-7 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#34D399] flex items-center justify-center shadow-lg shadow-emerald-950/50">
            <Utensils className="w-5 h-5 text-slate-950" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#F9FAFB]">Fastavel Photo Upload</h1>
            <p className="text-xs text-[#9CA3AF]">Student Hostel Meal Pass Photo Collection</p>
          </div>
        </div>

        {linkLoading ? (
          <div className="py-10 text-center space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#34D399] mx-auto" />
            <p className="text-xs text-[#9CA3AF]">Verifying collection link...</p>
          </div>
        ) : linkError ? (
          <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/35 flex items-start gap-3 text-xs text-red-300">
            <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-red-300">Link Unavailable</p>
              <p className="mt-1">{linkError}</p>
            </div>
          </div>
        ) : submittedInfo ? (
          <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-[#22C55E] mx-auto" />
            <h2 className="text-base font-extrabold text-[#F9FAFB]">Photo Submitted!</h2>
            <p className="text-xs text-[#9CA3AF]">
              Your photo for <strong className="text-[#34D399] font-mono">{submittedInfo.roll_number}</strong> (
              {submittedInfo.submitted_name}) has been saved to Pending Review for{' '}
              <strong className="text-[#F9FAFB]">{submittedInfo.class_name}</strong>.
            </p>
            <p className="text-[11px] text-[#9CA3AF]">
              Admin will verify and import it into your Fastavel profile shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {className && className !== 'All Students' && (
              <div className="px-3.5 py-2.5 rounded-xl bg-[#111820] border border-[#263442] flex items-center justify-between">
                <span className="text-xs text-[#9CA3AF] font-semibold">Class</span>
                <span className="text-xs font-bold text-[#34D399]">{className}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Student Name</label>
              <input
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Enter your full name"
                className="fv-input"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Student Roll Number</label>
              <input
                required
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. 717825F255"
                className="fv-input font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#9CA3AF] mb-1.5">Photo Upload (JPG, JPEG, PNG)</label>
              <label className="cursor-pointer block rounded-2xl border-2 border-dashed border-[#263442] bg-[#111820] hover:border-[#10B981]/60 p-4 text-center transition-colors">
                <input
                  type="file"
                  accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={handleFileChange}
                />
                {photoPreview ? (
                  <div className="space-y-2">
                    <img
                      src={photoPreview}
                      alt="Selected preview"
                      className="w-24 h-24 rounded-full object-cover mx-auto border-2 border-[#34D399]"
                    />
                    <p className="text-xs font-semibold text-[#34D399]">{photoFile?.name}</p>
                    <p className="text-[11px] text-[#9CA3AF]">Tap to change photo</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 py-2">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center mx-auto">
                      <Camera className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-[#F9FAFB]">Tap to select your passport-style photo</p>
                    <p className="text-[11px] text-[#9CA3AF]">JPG, JPEG, or PNG up to 512 KB</p>
                  </div>
                )}
              </label>
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs font-semibold text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Submit Photo
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default PublicPhotoUploadPage;
