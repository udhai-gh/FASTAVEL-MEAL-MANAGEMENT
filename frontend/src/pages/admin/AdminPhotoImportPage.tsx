import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  PendingPhotoImportCommitResponse,
  PendingPhotoImportPreviewResponse,
  PendingStudentPhotoItem,
  PhotoCollectionLinkItem,
} from '../../types';

const AdminPhotoImportPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [copied, setCopied] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [targetImportIds, setTargetImportIds] = useState<number[]>([]);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [previewData, setPreviewData] = useState<PendingPhotoImportPreviewResponse | null>(null);
  const [commitResult, setCommitResult] = useState<PendingPhotoImportCommitResponse | null>(null);
  const [importError, setImportError] = useState('');

  const { data: linksData = [], isLoading: linksLoading } = useQuery({
    queryKey: ['photo-collection-links'],
    queryFn: () => adminService.listPhotoCollectionLinks().then((r) => r.data.data as PhotoCollectionLinkItem[]),
  });

  const activeLink = useMemo(() => {
    const now = Date.now();
    return (
      linksData.find(
        (l) => l.is_active && (!l.expires_at || new Date(l.expires_at).getTime() >= now)
      ) ?? null
    );
  }, [linksData]);

  const { data: pendingPhotos = [], isLoading: pendingLoading } = useQuery({
    queryKey: ['pending-student-photos'],
    queryFn: () =>
      adminService.listPendingPhotos({ status: 'PENDING' }).then((r) => r.data.data as PendingStudentPhotoItem[]),
  });

  const generateLinkMutation = useMutation({
    mutationFn: () => adminService.createPhotoCollectionLink({ class_name: 'All Students' }),
    onSuccess: () => {
      setLinkError('');
      queryClient.invalidateQueries({ queryKey: ['photo-collection-links'] });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setLinkError(e?.response?.data?.error?.message || 'Unable to generate upload link.');
    },
  });

  const deletePhotoMutation = useMutation({
    mutationFn: (id: number) => adminService.deletePendingPhoto(id),
    onSuccess: (_res, deletedId) => {
      setSelectedIds((prev) => prev.filter((id) => id !== deletedId));
      queryClient.invalidateQueries({ queryKey: ['pending-student-photos'] });
      queryClient.invalidateQueries({ queryKey: ['photo-collection-links'] });
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: number[]) => adminService.bulkDeletePendingPhotos(ids),
    onSuccess: () => {
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ['pending-student-photos'] });
      queryClient.invalidateQueries({ queryKey: ['photo-collection-links'] });
    },
  });

  const previewMutation = useMutation({
    mutationFn: (opts: { ids: number[]; overwrite: boolean }) =>
      adminService.previewPendingPhotoImport({
        pending_photo_ids: opts.ids.length > 0 ? opts.ids : undefined,
        overwrite_existing: opts.overwrite,
      }),
    onSuccess: (res) => {
      setPreviewData(res.data.data as PendingPhotoImportPreviewResponse);
      setCommitResult(null);
      setImportError('');
      setPreviewOpen(true);
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setImportError(e?.response?.data?.error?.message || 'Failed to prepare photo import preview.');
    },
  });

  const commitMutation = useMutation({
    mutationFn: () =>
      adminService.commitPendingPhotoImport({
        pending_photo_ids: targetImportIds.length > 0 ? targetImportIds : undefined,
        overwrite_existing: overwriteExisting && confirmOverwrite,
      }),
    onSuccess: (res) => {
      setCommitResult(res.data.data as PendingPhotoImportCommitResponse);
      setSelectedIds([]);
      setImportError('');
      queryClient.invalidateQueries({ queryKey: ['pending-student-photos'] });
      queryClient.invalidateQueries({ queryKey: ['photo-collection-links'] });
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setImportError(e?.response?.data?.error?.message || 'Failed to import student photos.');
    },
  });

  const matchedGroup = useMemo(
    () =>
      pendingPhotos.filter(
        (p) => p.match_status !== 'UNMATCHED' && p.match_status !== 'DUPLICATE'
      ),
    [pendingPhotos]
  );
  const unmatchedGroup = useMemo(
    () => pendingPhotos.filter((p) => p.match_status === 'UNMATCHED'),
    [pendingPhotos]
  );
  const duplicateGroup = useMemo(
    () => pendingPhotos.filter((p) => p.match_status === 'DUPLICATE'),
    [pendingPhotos]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected = pendingPhotos.length > 0 && pendingPhotos.every((p) => selectedSet.has(p.id));

  const shareUrl = activeLink ? `${window.location.origin}/photo-upload/${activeLink.token}` : '';

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsAppShare = () => {
    if (!shareUrl) return;
    const text = `Fastavel Student Photo Upload: Please submit your Name, Roll Number, and passport-size photo here: ${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : pendingPhotos.map((p) => p.id));
  };

  const openImportPreview = (ids: number[]) => {
    if (ids.length === 0) return;
    setTargetImportIds(ids);
    setOverwriteExisting(false);
    setConfirmOverwrite(false);
    previewMutation.mutate({ ids, overwrite: false });
  };

  const renderStatusBadge = (p: PendingStudentPhotoItem) => {
    if (p.match_status === 'UNMATCHED') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/35">
          Unmatched
        </span>
      );
    }
    if (p.match_status === 'DUPLICATE') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-[#F59E0B] border border-amber-500/35">
          Duplicate
        </span>
      );
    }
    if (p.match_status === 'ALREADY_ASSIGNED') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/35">
          Photo Assigned
        </span>
      );
    }
    if (p.name_mismatch) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
          <AlertTriangle className="w-2.5 h-2.5" />
          Check Name
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-[#34D399] border border-emerald-500/35">
        Matched
      </span>
    );
  };

  const renderPhotoCard = (p: PendingStudentPhotoItem) => {
    const checked = selectedSet.has(p.id);
    return (
      <div
        key={p.id}
        onClick={() => toggleSelect(p.id)}
        className={`group cursor-pointer rounded-2xl p-3.5 border transition-all duration-200 ${
          checked
            ? 'bg-emerald-500/[0.08] border-[#34D399] shadow-md shadow-emerald-950/30'
            : 'bg-[#111820] border-[#263442] hover:border-[#34D399]/40 hover:bg-[#161F2A]'
        }`}
      >
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={checked}
            onChange={() => {}}
            onClick={(e) => {
              e.stopPropagation();
              toggleSelect(p.id);
            }}
            aria-label={`Select photo for ${p.roll_number}`}
            className="mt-1 w-4 h-4 rounded accent-[#10B981] cursor-pointer flex-shrink-0"
          />
          <img
            src={p.photo_data_url}
            alt={p.roll_number}
            className="w-14 h-14 rounded-2xl object-cover border border-[#263442] flex-shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-xs font-extrabold text-[#34D399] truncate">{p.roll_number}</p>
              {renderStatusBadge(p)}
            </div>
            <p className="text-xs font-semibold text-[#F9FAFB] truncate">{p.submitted_name}</p>
            {p.registered_name && p.name_mismatch && (
              <p className="text-[11px] text-amber-300/90 truncate">Registered: {p.registered_name}</p>
            )}
          </div>
          <button
            type="button"
            title="Delete pending photo"
            onClick={(e) => {
              e.stopPropagation();
              deletePhotoMutation.mutate(p.id);
            }}
            className="p-1.5 rounded-xl bg-[#1B2633] hover:bg-red-500/20 border border-[#263442] text-[#9CA3AF] hover:text-red-400 transition-colors flex-shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade-slide-up">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#34D399] flex items-center justify-center shadow-lg shadow-emerald-950/50">
            <Camera className="w-6 h-6 text-slate-950" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F9FAFB]">
              Student Photo Management
            </h1>
            <p className="text-sm text-[#9CA3AF]">
              Collect student photos with one shared upload link and assign them to student profiles
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 1 – GENERATE PHOTO UPLOAD LINK */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#151D27] via-[#151D27] to-[#111820] border border-[#263442] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center flex-shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">Generate Photo Upload Link</h2>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                Students open this link to submit their Name, Roll Number, and Photo.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={generateLinkMutation.isPending || linksLoading}
            onClick={() => generateLinkMutation.mutate()}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold shadow-lg shadow-emerald-950/40 transition-all disabled:opacity-60 flex-shrink-0"
          >
            {generateLinkMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            Generate Upload Link
          </button>
        </div>

        {linkError && <p className="text-xs font-semibold text-red-400 mt-3">{linkError}</p>}

        {activeLink && (
          <div className="mt-5 p-4 rounded-2xl bg-[#0B0F14]/70 border border-[#263442] flex flex-col lg:flex-row lg:items-center justify-between gap-3 animate-pop-in">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-[#34D399] border border-emerald-500/35">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] animate-pulse" />
                  ACTIVE PUBLIC LINK
                </span>
                <span className="text-[11px] text-[#9CA3AF]">
                  {pendingPhotos.length} pending • {activeLink.imported_count} imported
                </span>
              </div>
              <p className="text-xs sm:text-sm font-mono text-[#F9FAFB] truncate select-all">{shareUrl}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-bold text-[#F9FAFB] transition-colors"
              >
                <Copy className="w-3.5 h-3.5 text-[#34D399]" />
                {copied ? 'Copied!' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-bold text-[#34D399] transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Share via WhatsApp
              </button>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2 – STUDENT PHOTOS */}
      <section className="rounded-3xl bg-[#151D27] border border-[#263442] p-5 sm:p-6 space-y-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#1B2633] border border-[#263442] text-[#34D399] flex items-center justify-center flex-shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">
                Student Photos ({pendingPhotos.length})
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Submitted photos are automatically matched by Roll Number and await your confirmation
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingPhotos.length > 0 && (
              <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#111820] border border-[#263442] text-xs font-bold text-[#F9FAFB] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded accent-[#10B981] cursor-pointer"
                />
                Select All
              </label>
            )}

            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={bulkDeleteMutation.isPending}
                onClick={() => bulkDeleteMutation.mutate(selectedIds)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/35 text-xs font-bold text-red-300 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete ({selectedIds.length})
              </button>
            )}

            <button
              type="button"
              disabled={selectedIds.length === 0 || previewMutation.isPending}
              onClick={() => openImportPreview(selectedIds)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-bold text-[#F9FAFB] disabled:opacity-45 transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-[#34D399]" />
              Import Selected Photos{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
            </button>

            <button
              type="button"
              disabled={pendingPhotos.length === 0 || previewMutation.isPending}
              onClick={() => openImportPreview(pendingPhotos.map((p) => p.id))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-45 transition-all"
            >
              {previewMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Import All Photos
            </button>
          </div>
        </div>

        {importError && <p className="text-xs font-semibold text-red-400">{importError}</p>}

        {pendingLoading ? (
          <div className="py-12 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#34D399] mx-auto" />
            <p className="text-xs text-[#9CA3AF]">Loading submitted student photos...</p>
          </div>
        ) : pendingPhotos.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[#111820] border border-dashed border-[#263442] text-center space-y-2">
            <ImageIcon className="w-8 h-8 text-[#6B7280] mx-auto" />
            <p className="text-sm font-bold text-[#F9FAFB]">No pending student photos yet</p>
            <p className="text-xs text-[#9CA3AF]">
              Generate and share the upload link above so students can submit their photos.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Matched Student Photos */}
            {matchedGroup.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#34D399]">
                    Matched Student Photos ({matchedGroup.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {matchedGroup.map(renderPhotoCard)}
                </div>
              </div>
            )}

            {/* Unmatched Photos (Separate) */}
            {unmatchedGroup.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-[#263442]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-red-400">
                  Unmatched Roll Numbers ({unmatchedGroup.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {unmatchedGroup.map(renderPhotoCard)}
                </div>
              </div>
            )}

            {/* Duplicate Submissions (Separate) */}
            {duplicateGroup.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-[#263442]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#F59E0B]">
                  Duplicate Submissions ({duplicateGroup.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {duplicateGroup.map(renderPhotoCard)}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Confirmation Preview & Import Summary Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => !commitMutation.isPending && setPreviewOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#263442] bg-[#111820] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-[#F9FAFB]">
                  {commitResult ? 'Import Summary' : 'Confirm Student Photo Import'}
                </h3>
                <p className="text-xs text-[#9CA3AF]">
                  {commitResult
                    ? 'Matched photos are now active in student profiles and QR codes'
                    : 'Review Roll Number matching before assigning photos to student profiles'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="p-2 rounded-xl bg-[#1B2633] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              {commitResult ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-[#22C55E] flex-shrink-0 mt-0.5" />
                    <div className="text-xs space-y-1">
                      <p className="text-sm font-bold text-[#F9FAFB]">Student Photos Imported Successfully</p>
                      <p className="text-[#9CA3AF]">
                        Matched photos have been assigned to existing student profiles. Unmatched photos remain in the
                        pending list.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                      <p className="text-[10px] font-bold text-[#34D399] uppercase">Successful Imports</p>
                      <p className="text-xl font-extrabold text-[#22C55E] mt-1">{commitResult.imported_count}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30">
                      <p className="text-[10px] font-bold text-red-400 uppercase">Failed / Duplicates</p>
                      <p className="text-xl font-extrabold text-red-400 mt-1">{commitResult.failed_count}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                      <p className="text-[10px] font-bold text-[#F59E0B] uppercase">Unmatched</p>
                      <p className="text-xl font-extrabold text-[#F59E0B] mt-1">{commitResult.unmatched_count}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442]">
                      <p className="text-[10px] font-bold text-[#9CA3AF] uppercase">Skipped (Assigned)</p>
                      <p className="text-xl font-extrabold text-[#F9FAFB] mt-1">
                        {commitResult.skipped_already_assigned_count}
                      </p>
                    </div>
                  </div>
                </div>
              ) : previewData ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                      <p className="text-[10px] font-bold text-[#34D399] uppercase">Matched</p>
                      <p className="text-lg font-extrabold text-[#22C55E] mt-0.5">{previewData.matched_count}</p>
                    </div>
                    <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30">
                      <p className="text-[10px] font-bold text-red-400 uppercase">Unmatched</p>
                      <p className="text-lg font-extrabold text-red-400 mt-0.5">{previewData.unmatched_count}</p>
                    </div>
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                      <p className="text-[10px] font-bold text-[#F59E0B] uppercase">Duplicates</p>
                      <p className="text-lg font-extrabold text-[#F59E0B] mt-0.5">{previewData.duplicate_count}</p>
                    </div>
                    <div className="p-3 rounded-2xl bg-[#111820] border border-[#263442]">
                      <p className="text-[10px] font-bold text-[#9CA3AF] uppercase">Already Assigned</p>
                      <p className="text-lg font-extrabold text-[#F9FAFB] mt-0.5">
                        {previewData.already_assigned_count}
                      </p>
                    </div>
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                      <p className="text-[10px] font-bold text-amber-300 uppercase">Name Mismatches</p>
                      <p className="text-lg font-extrabold text-amber-300 mt-0.5">{previewData.name_mismatch_count}</p>
                    </div>
                  </div>

                  {(previewData.already_assigned_count > 0 || overwriteExisting) && (
                    <div className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442] space-y-2 text-xs">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={overwriteExisting}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setOverwriteExisting(next);
                            setConfirmOverwrite(false);
                            previewMutation.mutate({ ids: targetImportIds, overwrite: next });
                          }}
                          className="w-4 h-4 rounded accent-[#F59E0B]"
                        />
                        <span className="font-bold text-[#F9FAFB]">
                          Overwrite existing student profile photos
                        </span>
                      </label>
                      {overwriteExisting && (
                        <label className="flex items-center gap-2.5 pl-6 cursor-pointer text-amber-300">
                          <input
                            type="checkbox"
                            checked={confirmOverwrite}
                            onChange={(e) => setConfirmOverwrite(e.target.checked)}
                            className="w-4 h-4 rounded accent-[#F59E0B]"
                          />
                          <span>I explicitly confirm overwriting existing profile photos.</span>
                        </label>
                      )}
                    </div>
                  )}

                  <div className="rounded-2xl border border-[#263442] bg-[#111820] overflow-hidden">
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-[#1B2633] border-b border-[#263442]">
                          <tr>
                            {['Photo', 'Roll Number', 'Submitted Name', 'Registered Name', 'Status', 'Note'].map((h) => (
                              <th
                                key={h}
                                className="text-left px-3.5 py-2.5 text-[10px] font-bold text-[#9CA3AF] uppercase"
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#263442]">
                          {previewData.items.map((item) => (
                            <tr key={item.pending_id}>
                              <td className="px-3.5 py-2">
                                <img
                                  src={item.photo_data_url}
                                  alt={item.roll_number}
                                  className="w-9 h-9 rounded-full object-cover border border-[#263442]"
                                />
                              </td>
                              <td className="px-3.5 py-2 font-mono font-bold text-[#34D399]">{item.roll_number}</td>
                              <td className="px-3.5 py-2 text-[#F9FAFB]">{item.submitted_name}</td>
                              <td className="px-3.5 py-2 text-[#9CA3AF]">
                                {item.registered_name || '—'}
                                {item.name_mismatch && (
                                  <span className="ml-1.5 inline-flex items-center gap-1 text-[10px] text-amber-300">
                                    <AlertTriangle className="w-3 h-3" /> Check
                                  </span>
                                )}
                              </td>
                              <td className="px-3.5 py-2">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    item.match_status === 'MATCHED'
                                      ? 'bg-emerald-500/15 text-[#22C55E] border-emerald-500/35'
                                      : item.match_status === 'UNMATCHED'
                                      ? 'bg-red-500/15 text-red-400 border-red-500/35'
                                      : 'bg-amber-500/15 text-[#F59E0B] border-amber-500/35'
                                  }`}
                                >
                                  {item.match_status}
                                </span>
                              </td>
                              <td className="px-3.5 py-2 text-[#9CA3AF]">{item.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            <div className="px-6 py-4 border-t border-[#263442] bg-[#111820] flex justify-end gap-2">
              {commitResult ? (
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 text-xs font-extrabold"
                >
                  Done
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={
                      !previewData ||
                      previewData.matched_count === 0 ||
                      commitMutation.isPending ||
                      (overwriteExisting && !confirmOverwrite)
                    }
                    onClick={() => commitMutation.mutate()}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 text-xs font-extrabold disabled:opacity-50"
                  >
                    {commitMutation.isPending
                      ? 'Importing...'
                      : `Confirm Import (${previewData?.matched_count ?? 0})`}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPhotoImportPage;
