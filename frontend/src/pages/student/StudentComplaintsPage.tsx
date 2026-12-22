import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { studentService } from '../../services';
import { EmptyState, PageHeader, StaggerGroup, StaggerItem } from '../../components/ui';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  MessageSquareWarning,
  Send,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import type { ComplaintMealType, ComplaintStatus, FoodComplaintItem } from '../../types';

const MEAL_OPTIONS: Array<{ value: ComplaintMealType; label: string }> = [
  { value: 'BREAKFAST', label: 'Breakfast' },
  { value: 'LUNCH', label: 'Lunch' },
  { value: 'SNACKS', label: 'Snacks' },
  { value: 'DINNER', label: 'Dinner' },
  { value: 'GENERAL', label: 'General / Other' },
];

const STATUS_META: Record<
  ComplaintStatus,
  { label: string; badge: string; icon: React.ReactNode }
> = {
  OPEN: {
    label: 'Open',
    badge: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
    icon: <Clock className="w-3 h-3" />,
  },
  IN_REVIEW: {
    label: 'In Review',
    badge: 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]',
    icon: <AlertCircle className="w-3 h-3" />,
  },
  RESOLVED: {
    label: 'Resolved',
    badge: 'bg-[#E8F3EE] text-[#173D30] border-[#C5DFD3]',
    icon: <CheckCircle2 className="w-3 h-3" />,
  },
};

function todayIstIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatKolkataDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

async function prepareComplaintPhoto(file: File): Promise<{ file: File; previewUrl: string }> {
  const lower = file.name.toLowerCase();
  const isPng = file.type === 'image/png' || lower.endsWith('.png');
  const isWebp = file.type === 'image/webp' || lower.endsWith('.webp');
  const isJpg = file.type === 'image/jpeg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
  if (!isPng && !isJpg && !isWebp) {
    throw new Error('Only JPG, JPEG, PNG, and WEBP images are allowed.');
  }

  if (file.size <= 480 * 1024) {
    return { file, previewUrl: URL.createObjectURL(file) };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const maxDim = 800;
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
          const stem = file.name.replace(/\.[^.]+$/, '') || 'complaint';
          const ext = isPng ? 'png' : 'jpg';
          const outFile = new File([blob], `${stem}.${ext}`, { type: outMime });
          resolve({ file: outFile, previewUrl: URL.createObjectURL(outFile) });
        },
        outMime,
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Unable to read selected image file.'));
    };
    img.src = objUrl;
  });
}

const StudentComplaintsPage: React.FC = () => {
  const qc = useQueryClient();
  const defaultDate = useMemo(() => todayIstIso(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mealType, setMealType] = useState<ComplaintMealType>('LUNCH');
  const [mealDate, setMealDate] = useState<string>(defaultDate);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: complaints = [], isLoading } = useQuery<FoodComplaintItem[]>({
    queryKey: ['student-complaints'],
    queryFn: async () => (await studentService.listComplaints()).data.data,
  });

  const submitMut = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('meal_type', mealType);
      fd.append('meal_date', mealDate);
      fd.append('subject', subject.trim());
      fd.append('description', description.trim());
      if (photoFile) {
        fd.append('photo', photoFile);
      }
      return studentService.submitComplaint(fd);
    },
    onSuccess: (res) => {
      setBanner({
        type: 'ok',
        text: res.data?.message || 'Complaint submitted to your Catering Admin.',
      });
      setSubject('');
      setDescription('');
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(null);
      setPhotoPreview(null);
      qc.invalidateQueries({ queryKey: ['student-complaints'] });
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setBanner({
        type: 'err',
        text: err?.response?.data?.error?.message || 'Unable to submit complaint.',
      });
    },
  });

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBanner(null);
    try {
      const prepared = await prepareComplaintPhoto(file);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(prepared.file);
      setPhotoPreview(prepared.previewUrl);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Invalid photo file.',
      });
    }
  };

  const clearPhoto = () => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (subject.trim().length < 3) {
      setBanner({ type: 'err', text: 'Please enter a short subject (at least 3 characters).' });
      return;
    }
    if (description.trim().length < 5) {
      setBanner({ type: 'err', text: 'Please describe the issue (at least 5 characters).' });
      return;
    }
    submitMut.mutate();
  };

  return (
    <StaggerGroup className="space-y-6">
      <StaggerItem>
        <PageHeader
          title="Food Complaints & Feedback"
          description="Report food quality, hygiene, or portion issues directly to your Catering Admin."
        />
      </StaggerItem>

      <StaggerItem>
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Submit Complaint Form */}
          <div className="lg:col-span-2 fv-card p-5 sm:p-6 space-y-4 h-fit">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E5E7E4]">
              <div className="w-9 h-9 rounded-lg bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] flex items-center justify-center shrink-0">
                <MessageSquareWarning className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-[#172B25]">Submit a Complaint</h2>
                <p className="text-xs text-[#5F6E68]">Sent directly to your catering admin</p>
              </div>
            </div>

            {banner && (
              <div
                className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                  banner.type === 'ok'
                    ? 'bg-[#E8F3EE] border-[#C5DFD3] text-[#173D30]'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {banner.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#1F6E50]" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{banner.text}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="fv-label">Meal Slot</label>
                  <select
                    value={mealType}
                    onChange={(e) => setMealType(e.target.value as ComplaintMealType)}
                    className="fv-input"
                  >
                    {MEAL_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="fv-label">Meal Date</label>
                  <input
                    type="date"
                    required
                    value={mealDate}
                    onChange={(e) => setMealDate(e.target.value)}
                    className="fv-input"
                  />
                </div>
              </div>

              <div>
                <label className="fv-label">Subject</label>
                <input
                  required
                  maxLength={120}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Rice undercooked / Cold sambar"
                  className="fv-input"
                />
              </div>

              <div>
                <label className="fv-label">Complaint Details</label>
                <textarea
                  required
                  rows={4}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what happened with the food, counter, or hygiene..."
                  className="fv-input"
                />
              </div>

              {/* Optional Photo Upload */}
              <div>
                <label className="fv-label">Attach Photo (Optional • JPG, PNG, WEBP)</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                {photoPreview ? (
                  <div className="relative rounded-xl border border-[#E5E7E4] bg-[#FAF9F5] p-2 flex items-center gap-3">
                    <img
                      src={photoPreview}
                      alt="Complaint preview"
                      className="w-16 h-16 rounded-lg object-cover border border-[#E5E7E4] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[#172B25] truncate">{photoFile?.name}</p>
                      <p className="text-[11px] text-[#5F6E68]">
                        {photoFile ? `${Math.round(photoFile.size / 1024)} KB` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={clearPhoto}
                      className="p-2 rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                      title="Remove photo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full rounded-xl border border-dashed border-[#C5CCC7] bg-[#FAF9F5] hover:bg-[#E8F3EE]/50 hover:border-[#1F6E50] p-3.5 text-center transition-colors flex items-center justify-center gap-2 text-xs font-medium text-[#5F6E68]"
                  >
                    <Camera className="w-4 h-4 text-[#173D30]" />
                    <span>Add photo of the food issue (optional)</span>
                  </button>
                )}
              </div>

              <button type="submit" disabled={submitMut.isPending} className="fv-btn-primary w-full">
                <Send className="w-4 h-4" />
                {submitMut.isPending ? 'Sending Complaint...' : 'Send Complaint'}
              </button>
            </form>
          </div>

          {/* Submitted Complaints List */}
          <div className="lg:col-span-3 fv-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E7E4] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#172B25]">My Complaints</h2>
                <p className="text-xs text-[#5F6E68]">Track status and admin responses</p>
              </div>
              <span className="text-xs font-medium text-[#5F6E68] tabular-nums">
                {complaints.length} total
              </span>
            </div>

            {isLoading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-24 fv-skeleton" />
                ))}
              </div>
            ) : complaints.length === 0 ? (
              <EmptyState
                icon={<UtensilsCrossed className="w-5 h-5" />}
                title="No complaints submitted yet"
                description="If you notice any issue with a meal, submit it here and your Catering Admin will review it."
              />
            ) : (
              <div className="divide-y divide-[#E5E7E4]">
                {complaints.map((c) => {
                  const meta = STATUS_META[c.status] || STATUS_META.OPEN;
                  return (
                    <div key={c.id} className="p-5 space-y-2.5 hover:bg-[#FAF9F5] transition-colors">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-[#FAF9F5] border border-[#E5E7E4] text-[11px] font-semibold text-[#172B25]">
                              {MEAL_OPTIONS.find((m) => m.value === c.meal_type)?.label || c.meal_type}
                            </span>
                            <span className="text-xs font-mono text-[#5F6E68]">{c.meal_date}</span>
                          </div>
                          <h3 className="text-sm font-semibold text-[#172B25] mt-1.5">{c.subject}</h3>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${meta.badge}`}
                        >
                          {meta.icon}
                          {meta.label}
                        </span>
                      </div>

                      <p className="text-xs text-[#5F6E68] leading-relaxed whitespace-pre-line">
                        {c.description}
                      </p>

                      {c.photo_url && (
                        <div className="pt-1">
                          <img
                            src={c.photo_url}
                            alt="Complaint attachment"
                            className="w-36 h-24 rounded-lg object-cover border border-[#E5E7E4]"
                          />
                        </div>
                      )}

                      {c.admin_reply && (
                        <div className="p-3 rounded-lg bg-[#E8F3EE] border border-[#C5DFD3] text-xs space-y-1">
                          <p className="font-semibold text-[#173D30]">Catering Admin Reply</p>
                          <p className="text-[#172B25] whitespace-pre-line">{c.admin_reply}</p>
                        </div>
                      )}

                      <p className="text-[11px] text-[#8A948E]">
                        Submitted {formatKolkataDateTime(c.created_at)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </StaggerItem>
    </StaggerGroup>
  );
};

export default StudentComplaintsPage;
