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

  const [studentName, setStudentName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedInfo, setSubmittedInfo] = useState<{
    roll_number: string;
    submitted_name: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLinkLoading(true);
    setLinkError('');
    publicPhotoService
      .getLinkInfo(token)
      .then(() => {
        if (!active) return;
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
      });
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setSubmitError(e?.response?.data?.error?.message || 'Failed to submit photo. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#172B25] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E5E7E4] rounded-xl shadow-[0_2px_8px_rgba(23,43,37,0.06)] p-6 sm:p-7 space-y-6">
        <div className="flex items-center gap-3 pb-4 border-b border-[#E5E7E4]">
          <div className="w-10 h-10 rounded-lg bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3] flex items-center justify-center shrink-0">
            <Utensils className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#172B25]">Fastavel Photo Upload</h1>
            <p className="text-xs text-[#5F6E68]">Student Hostel Meal Pass Photo Collection</p>
          </div>
        </div>

        {linkLoading ? (
          <div className="py-10 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#173D30] mx-auto" />
            <p className="text-xs text-[#5F6E68]">Verifying collection link...</p>
          </div>
        ) : linkError ? (
          <div className="p-4 rounded-lg bg-red-50 border border-red-200 flex items-start gap-3 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-red-700">Link Unavailable</p>
              <p className="mt-1">{linkError}</p>
            </div>
          </div>
        ) : submittedInfo ? (
          <div className="p-5 rounded-lg bg-[#E8F3EE] border border-[#C5DFD3] space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-[#173D30] mx-auto" />
            <h2 className="text-base font-semibold text-[#172B25]">Photo Submitted</h2>
            <p className="text-xs text-[#5F6E68]">
              Your photo for <strong className="text-[#173D30] font-mono">{submittedInfo.roll_number}</strong> (
              {submittedInfo.submitted_name}) has been saved to Pending Review.
            </p>
            <p className="text-[11px] text-[#5F6E68]">
              Admin will verify and import it into your Fastavel profile shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="fv-label">Student Name</label>
              <input
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Enter your full name"
                className="fv-input"
              />
            </div>

            <div>
              <label className="fv-label">Student Roll Number</label>
              <input
                required
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder="e.g. 717825F255"
                className="fv-input font-mono uppercase"
              />
            </div>

            <div>
              <label className="fv-label">Photo Upload (JPG, JPEG, PNG)</label>
              <label className="cursor-pointer block rounded-lg border-2 border-dashed border-[#E5E7E4] bg-[#F6F5F0] hover:border-[#1F6E50] p-4 text-center transition-colors">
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
                      className="w-24 h-24 rounded-full object-cover mx-auto border-2 border-[#1F6E50]"
                    />
                    <p className="text-xs font-medium text-[#173D30]">{photoFile?.name}</p>
                    <p className="text-[11px] text-[#5F6E68]">Click to change photo</p>
                  </div>
                ) : (
                  <div className="space-y-1.5 py-2">
                    <div className="w-10 h-10 rounded-lg bg-[#E8F3EE] text-[#173D30] flex items-center justify-center mx-auto">
                      <Camera className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-semibold text-[#172B25]">Click to select your passport-style photo</p>
                    <p className="text-[11px] text-[#5F6E68]">JPG, JPEG, or PNG up to 512 KB</p>
                  </div>
                )}
              </label>
            </div>

            {submitError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <button type="submit" disabled={submitting} className="fv-btn-primary w-full py-2.5">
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
