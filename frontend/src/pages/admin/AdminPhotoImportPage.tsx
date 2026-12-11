import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  FolderOpen,
  Link2,
  Loader2,
  MessageCircle,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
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

  const [classNameInput, setClassNameInput] = useState('');
  const [expiresDays, setExpiresDays] = useState('');
  const [linkError, setLinkError] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [filterLinkId, setFilterLinkId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectMode, setSelectMode] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [previewData, setPreviewData] = useState<PendingPhotoImportPreviewResponse | null>(null);
  const [commitResult, setCommitResult] = useState<PendingPhotoImportCommitResponse | null>(null);
  const [importError, setImportError] = useState('');

  const { data: linksData = [], isLoading: linksLoading } = useQuery({
    queryKey: ['photo-collection-links'],
    queryFn: () => adminService.listPhotoCollectionLinks().then((r) => r.data.data as PhotoCollectionLinkItem[]),
  });

  const { data: pendingPhotos = [], isLoading: pendingLoading } = useQuery({
    queryKey: ['pending-student-photos', filterLinkId],
    queryFn: () =>
      adminService
        .listPendingPhotos({
          status: 'PENDING',
          link_id: filterLinkId ? Number(filterLinkId) : undefined,
        })
        .then((r) => r.data.data as PendingStudentPhotoItem[]),
  });

  const createLinkMutation = useMutation({
    mutationFn: () =>
      adminService.createPhotoCollectionLink({
        class_name: classNameInput.trim(),
        expires_in_days: expiresDays.trim() ? Number(expiresDays.trim()) : null,
      }),
    onSuccess: () => {
      setClassNameInput('');
      setExpiresDays('');
      setLinkError('');
      queryClient.invalidateQueries({ queryKey: ['photo-collection-links'] });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setLinkError(e?.response?.data?.error?.message || 'Failed to generate link.');
    },
  });

  const toggleLinkMutation = useMutation({
    mutationFn: (id: number) => adminService.togglePhotoCollectionLink(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['photo-collection-links'] }),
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
    mutationFn: (opts: { ids?: number[]; overwrite: boolean }) =>
      adminService.previewPendingPhotoImport({
        pending_photo_ids: opts.ids && opts.ids.length > 0 ? opts.ids : undefined,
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
      setImportError(e?.response?.data?.error?.message || 'Failed to preview photo import.');
    },
  });

  const commitMutation = useMutation({
    mutationFn: () =>
      adminService.commitPendingPhotoImport({
        pending_photo_ids: selectedIds.length > 0 ? selectedIds : undefined,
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
      setImportError(e?.response?.data?.error?.message || 'Failed to commit photo import.');
    },
  });

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected = pendingPhotos.length > 0 && pendingPhotos.every((p) => selectedSet.has(p.id));

  const buildShareUrl = (token: string) => `${window.location.origin}/photo-upload/${token}`;

  const handleCopyLink = async (link: PhotoCollectionLinkItem) => {
    const url = buildShareUrl(link.token);
    await navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 2000);
  };

  const handleWhatsAppShare = (link: PhotoCollectionLinkItem) => {
    const url = buildShareUrl(link.token);
    const text = `Fastavel Meal Pass Photo Upload (${link.class_name}): Please upload your passport-size photo using your Roll Number here: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const startImportPreview = (useSelectedOnly: boolean) => {
    setOverwriteExisting(false);
    setConfirmOverwrite(false);
    const ids = useSelectedOnly && selectedIds.length > 0 ? selectedIds : pendingPhotos.map((p) => p.id);
    previewMutation.mutate({ ids, overwrite: false });
  };

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F9FAFB]">Bulk Student Photo Import</h1>
        <p className="text-sm text-[#9CA3AF] mt-1">
          Stage 1: Generate class links for WhatsApp photo collection • Stage 2: Review &amp; import pending photos
        </p>
      </div>

      {/* Stage 1: Generate Photo Collection Link */}
      <div className="bg-[#151D27] border border-[#263442] rounded-3xl p-5 sm:p-6 space-y-5 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#F9FAFB]">Stage 1 — Student Photo Collection Links</h2>
            <p className="text-xs text-[#9CA3AF]">
              Generate a class-specific link and share it via WhatsApp. Uploaded photos wait safely in Pending storage.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createLinkMutation.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          <div className="sm:col-span-6">
            <input
              required
              value={classNameInput}
              onChange={(e) => setClassNameInput(e.target.value)}
              placeholder="Class / Batch Name (e.g. II IT - A)"
              className="fv-input"
            />
          </div>
          <div className="sm:col-span-3">
            <input
              type="number"
              min={1}
              max={365}
              value={expiresDays}
              onChange={(e) => setExpiresDays(e.target.value)}
              placeholder="Expiry days (optional)"
              className="fv-input"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={createLinkMutation.isPending}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-60"
            >
              {createLinkMutation.isPending ? 'Generating...' : 'Generate Collection Link'}
            </button>
          </div>
        </form>

        {linkError && <p className="text-xs font-semibold text-red-400">{linkError}</p>}

        {linksLoading ? (
          <p className="text-xs text-[#9CA3AF]">Loading links...</p>
        ) : linksData.length === 0 ? (
          <p className="text-xs text-[#9CA3AF]">No photo collection links created yet.</p>
        ) : (
          <div className="space-y-2.5">
            {linksData.map((link) => (
              <div
                key={link.id}
                className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#F9FAFB]">{link.class_name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        link.is_active
                          ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/35'
                          : 'bg-red-500/15 text-red-400 border-red-500/35'
                      }`}
                    >
                      {link.is_active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                    <span className="text-[11px] font-semibold text-amber-300">
                      {link.pending_count} pending
                    </span>
                    <span className="text-[11px] text-[#9CA3AF]">• {link.imported_count} imported</span>
                  </div>
                  <p className="text-[11px] font-mono text-[#9CA3AF] truncate">{buildShareUrl(link.token)}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyLink(link)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-bold text-[#F9FAFB]"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#34D399]" />
                    {copiedId === link.id ? 'Copied!' : 'Copy Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleWhatsAppShare(link)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-bold text-[#34D399]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleLinkMutation.mutate(link.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] border border-[#263442] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
                  >
                    {link.is_active ? (
                      <ToggleRight className="w-4 h-4 text-[#34D399]" />
                    ) : (
                      <ToggleLeft className="w-4 h-4 text-[#9CA3AF]" />
                    )}
                    {link.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Stage 2: Pending Student Photos Folder & Bulk Import */}
      <div className="bg-[#151D27] border border-[#263442] rounded-3xl p-5 sm:p-6 space-y-5 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center justify-center">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#F9FAFB]">
                Stage 2 — Pending Photos Folder ({pendingPhotos.length})
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Review student-submitted photos, select files, and import them into existing student profiles.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterLinkId}
              onChange={(e) => {
                setFilterLinkId(e.target.value);
                setSelectedIds([]);
              }}
              className="px-3 py-2 rounded-xl border border-[#263442] bg-[#111820] text-xs font-semibold text-[#F9FAFB]"
            >
              <option value="">All Classes</option>
              {linksData.map((l) => (
                <option key={l.id} value={String(l.id)}>
                  {l.class_name} ({l.pending_count})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                const next = !selectMode;
                setSelectMode(next);
                if (!next) setSelectedIds([]);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold ${
                selectMode
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-[#34D399]'
                  : 'bg-[#1B2633] border-[#263442] text-[#F9FAFB]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              Select Photo Files
            </button>

            {selectMode && pendingPhotos.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(allSelected ? [] : pendingPhotos.map((p) => p.id))
                }
                className="px-3 py-2 rounded-xl bg-[#1B2633] border border-[#263442] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                {allSelected ? 'Clear Selection' : 'Select All'}
              </button>
            )}

            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={bulkDeleteMutation.isPending}
                onClick={() => bulkDeleteMutation.mutate(selectedIds)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-bold text-red-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({selectedIds.length})
              </button>
            )}

            <button
              type="button"
              disabled={pendingPhotos.length === 0 || previewMutation.isPending}
              onClick={() => startImportPreview(selectedIds.length > 0)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-50"
            >
              {previewMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {selectedIds.length > 0
                ? `Import Selected Photos (${selectedIds.length})`
                : 'Import All Student Photos'}
            </button>
          </div>
        </div>

        {importError && <p className="text-xs font-semibold text-red-400">{importError}</p>}

        {pendingLoading ? (
          <div className="p-8 text-center text-xs text-[#9CA3AF]">Loading pending photos...</div>
        ) : pendingPhotos.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[#111820] border border-[#263442] text-center text-xs text-[#9CA3AF]">
            No pending student photos right now. Share a Stage 1 collection link with students to collect photos.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {pendingPhotos.map((p) => {
              const isSelected = selectedSet.has(p.id);
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    if (!selectMode) return;
                    setSelectedIds((prev) =>
                      prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                    );
                  }}
                  className={`p-3.5 rounded-2xl bg-[#111820] border transition-colors ${
                    selectMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'border-[#34D399] bg-emerald-500/[0.08]'
                      : 'border-[#263442] hover:border-[#34D399]/40'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {selectMode && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}}
                        className="mt-1 w-4 h-4 rounded accent-[#10B981]"
                      />
                    )}
                    <img
                      src={p.photo_data_url}
                      alt={p.roll_number}
                      className="w-14 h-14 rounded-full object-cover border border-[#263442] flex-shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-xs font-bold text-[#34D399] truncate">{p.roll_number}</p>
                      <p className="text-xs font-semibold text-[#F9FAFB] truncate">{p.submitted_name}</p>
                      <p className="text-[11px] text-[#9CA3AF] truncate">{p.class_name}</p>
                      <p className="text-[10px] font-mono text-[#6B7280] truncate">{p.original_filename}</p>
                    </div>
                    <button
                      type="button"
                      title="Delete pending photo"
                      onClick={(e) => {
                        e.stopPropagation();
                        deletePhotoMutation.mutate(p.id);
                      }}
                      className="p-1.5 rounded-lg bg-[#1B2633] hover:bg-red-500/20 text-[#9CA3AF] hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Stage 2 Preview & Summary Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => !commitMutation.isPending && setPreviewOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#263442] bg-[#111820] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-[#F9FAFB]">
                  {commitResult ? 'Photo Import Summary' : 'Preview Student Photo Matching'}
                </h3>
                <p className="text-xs text-[#9CA3AF]">
                  {commitResult
                    ? 'Matched photos assigned to existing student profiles'
                    : 'Verify Roll Number and Name matches before assigning photos'}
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
                      <p className="text-sm font-bold text-[#F9FAFB]">Student Photo Import Completed</p>
                      <p className="text-[#9CA3AF]">
                        Student profiles and QR codes now use the imported photos. Unmatched photos remain in Pending
                        storage.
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
                      <p className="text-[10px] font-bold text-[#F59E0B] uppercase">Unmatched (Kept Pending)</p>
                      <p className="text-xl font-extrabold text-[#F59E0B] mt-1">{commitResult.unmatched_count}</p>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442]">
                      <p className="text-[10px] font-bold text-[#9CA3AF] uppercase">Skipped (Already Assigned)</p>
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
                      <p className="text-[10px] font-bold text-red-400 uppercase">Unmatched Roll No</p>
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
                            const ids =
                              selectedIds.length > 0 ? selectedIds : pendingPhotos.map((p) => p.id);
                            previewMutation.mutate({ ids, overwrite: next });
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
                      : `Confirm & Import (${previewData?.matched_count ?? 0})`}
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
