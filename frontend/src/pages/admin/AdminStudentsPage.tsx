import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import BulkImportStudentsModal, { type StudentExcelMode } from '../../components/BulkImportStudentsModal';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { AdminStudent, BulkDeleteStudentsResponse, FoodCategory } from '../../types';

const PAGE_SIZE = 25;

async function compressStudentPhotoToDataUrl(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error(`Unsupported image type: ${file.name}`);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas unavailable'));
        return;
      }
      const minDim = Math.min(img.width, img.height);
      const sx = (img.width - minDim) / 2;
      const sy = (img.height - minDim) / 2;
      ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Unable to read ${file.name}`));
    };
    img.src = url;
  });
}

const AdminStudentsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const headerCheckboxRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<StudentExcelMode>('import');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [editing, setEditing] = useState<AdminStudent | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminStudent | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState('');
  const [actionBanner, setActionBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoResult, setPhotoResult] = useState<{
    updated_count: number;
    invalid_count: number;
    unmatched_ids: string[];
    total_submitted: number;
  } | null>(null);

  const [form, setForm] = useState({
    student_id: '',
    name: '',
    email: '',
    department: '',
    hostel_name: '',
    food_category: 'VEG' as FoodCategory,
    password: '',
  });
  const [formError, setFormError] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(null);
  const [editPhotoDirty, setEditPhotoDirty] = useState(false);
  const editPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-students', search, catFilter],
    queryFn: () =>
      adminService
        .listStudents({ search: search || undefined, food_category: catFilter || undefined })
        .then((r) => r.data.data as AdminStudent[]),
  });

  const allStudents = useMemo(() => data ?? [], [data]);
  const totalPages = Math.max(1, Math.ceil(allStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStudents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return allStudents.slice(start, start + PAGE_SIZE);
  }, [allStudents, safePage]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const pageIds = useMemo(() => pagedStudents.map((s) => s.id), [pagedStudents]);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedSet.has(id));
  const someOnPageSelected = pageIds.some((id) => selectedSet.has(id)) && !allOnPageSelected;

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = someOnPageSelected;
    }
  }, [someOnPageSelected]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        const payload: Record<string, unknown> = {
          name: form.name,
          email: form.email,
          department: form.department,
          hostel_name: form.hostel_name,
          food_category: form.food_category,
        };
        if (form.password.trim()) payload.password = form.password.trim();
        if (editPhotoDirty) {
          if (editPhotoUrl) {
            payload.profile_photo_url = editPhotoUrl;
          } else {
            payload.remove_photo = true;
          }
        }
        return adminService.updateStudent(editing.id, payload);
      }
      return adminService.createStudent({
        student_id: form.student_id,
        name: form.name,
        email: form.email,
        department: form.department,
        hostel_name: form.hostel_name,
        food_category: form.food_category,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      setModalOpen(false);
      setEditing(null);
      setFormError('');
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setFormError(e?.response?.data?.error?.message || 'Failed to save student.');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (id: number) => adminService.toggleStudentStatus(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminService.deleteStudent(id),
    onSuccess: (_res, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-collections'] });
      queryClient.invalidateQueries({ queryKey: ['server-dashboard'] });
      setSelectedIds((prev) => prev.filter((id) => id !== deletedId));
      setDeleteTarget(null);
      setDeleteError('');
      setActionBanner({ type: 'success', message: 'Student deleted permanently.' });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setDeleteError(e?.response?.data?.error?.message || 'Failed to delete student.');
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: number[]) => adminService.bulkDeleteStudents(ids),
    onSuccess: (res) => {
      const payload = res.data.data as BulkDeleteStudentsResponse;
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin-collections'] });
      queryClient.invalidateQueries({ queryKey: ['server-dashboard'] });
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      setBulkDeleteError('');
      const msg =
        res.data.message ||
        `Processed ${payload.requested_count} student(s): ${payload.deleted_count} deleted, ${payload.deactivated_count} deactivated.`;
      setActionBanner({ type: 'success', message: msg });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      const msg = e?.response?.data?.error?.message || 'Failed to delete selected students.';
      setBulkDeleteError(msg);
      setActionBanner({ type: 'error', message: msg });
    },
  });

  const isBusy =
    bulkOpen ||
    exportingExcel ||
    bulkDeleteMutation.isPending ||
    deleteMutation.isPending ||
    saveMutation.isPending ||
    toggleMutation.isPending;

  const openExcelModal = (mode: StudentExcelMode) => {
    setBulkMode(mode);
    setBulkOpen(true);
  };

  const handleDirectExportExcel = async () => {
    setExportingExcel(true);
    setActionBanner(null);
    try {
      await adminService.exportStudentsExcel();
      setActionBanner({
        type: 'success',
        message: 'Student list exported to fastavel_students_export.xlsx (read-only).',
      });
    } catch {
      setActionBanner({
        type: 'error',
        message: 'Unable to export student list. Please try again.',
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const toggleSelectAllPage = () => {
    if (isBusy) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return Array.from(next);
    });
  };

  const toggleSelectRow = (id: number) => {
    if (isBusy) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkPhotoSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPhotoUploading(true);
    setPhotoError('');
    setPhotoResult(null);
    try {
      const prepared: Array<{ student_id: string; photo_data_url: string }> = [];
      let localInvalid = 0;
      for (const file of Array.from(files)) {
        const stem = file.name.replace(/\.[^.]+$/, '').trim().toUpperCase();
        if (!stem) {
          localInvalid++;
          continue;
        }
        try {
          const dataUrl = await compressStudentPhotoToDataUrl(file);
          prepared.push({ student_id: stem, photo_data_url: dataUrl });
        } catch {
          localInvalid++;
        }
      }

      if (prepared.length === 0) {
        setPhotoError('No valid JPEG, PNG, or WebP images were found in your selection.');
        return;
      }

      let updatedTotal = 0;
      let invalidTotal = localInvalid;
      const unmatchedAll: string[] = [];

      for (let i = 0; i < prepared.length; i += 20) {
        const batch = prepared.slice(i, i + 20);
        const res = await adminService.bulkUploadStudentPhotos(batch);
        const d = res.data.data as {
          updated_count: number;
          invalid_count: number;
          unmatched_ids: string[];
        };
        updatedTotal += d.updated_count || 0;
        invalidTotal += d.invalid_count || 0;
        if (Array.isArray(d.unmatched_ids)) {
          unmatchedAll.push(...d.unmatched_ids);
        }
      }

      setPhotoResult({
        updated_count: updatedTotal,
        invalid_count: invalidTotal,
        unmatched_ids: unmatchedAll,
        total_submitted: files.length,
      });
      if (updatedTotal > 0) {
        queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setPhotoError(e?.response?.data?.error?.message || 'Failed to upload student photos.');
    } finally {
      setPhotoUploading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({
      student_id: '',
      name: '',
      email: '',
      department: '',
      hostel_name: '',
      food_category: 'VEG',
      password: '',
    });
    setFormError('');
    setEditPhotoUrl(null);
    setEditPhotoDirty(false);
    setModalOpen(true);
  };

  const openEdit = (s: AdminStudent) => {
    setEditing(s);
    setForm({
      student_id: s.student_id,
      name: s.name,
      email: s.email || '',
      department: s.department,
      hostel_name: s.hostel_name,
      food_category: s.food_category,
      password: '',
    });
    setFormError('');
    setEditPhotoUrl(s.profile_photo_url ?? null);
    setEditPhotoDirty(false);
    setModalOpen(true);
  };

  return (
    <div className="space-y-6 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#F9FAFB]">Student Management</h1>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Add/edit students, assign Veg or Non-Veg category, and manage credentials
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            onClick={() => {
              setBulkDeleteError('');
              setBulkDeleteOpen(true);
            }}
            disabled={selectedIds.length === 0 || isBusy}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" />
            Delete Selected {selectedIds.length > 0 ? `(${selectedIds.length})` : ''}
          </button>
          <button
            onClick={() => {
              setPhotoError('');
              setPhotoResult(null);
              setPhotoModalOpen(true);
            }}
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-bold disabled:opacity-50"
          >
            <Camera className="w-4 h-4 text-[#34D399]" />
            Upload Photos
          </button>
          <button
            onClick={openCreate}
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold shadow-lg shadow-emerald-950/40 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

      {/* Excel Management */}
      <div className="bg-[#151D27] border border-[#263442] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#F9FAFB]">Excel Management</p>
            <p className="text-[11px] text-[#9CA3AF]">
              Import students, export the current student list, or delete students using an Excel file
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openExcelModal('import')}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#34D399] text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Students (Excel)
          </button>
          <button
            type="button"
            onClick={handleDirectExportExcel}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingExcel ? 'Exporting...' : 'Export Students (Excel)'}
          </button>
          <button
            type="button"
            onClick={() => openExcelModal('delete')}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-400 text-xs font-bold transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Students (Excel)
          </button>
        </div>
      </div>

      {/* Action Feedback Banner */}
      {actionBanner && (
        <div
          className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-xs font-semibold animate-pop-in ${
            actionBanner.type === 'success'
              ? 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#34D399]'
              : 'bg-red-500/10 border-red-500/35 text-red-400'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            )}
            <span>{actionBanner.message}</span>
          </div>
          <button onClick={() => setActionBanner(null)} className="p-1 rounded-lg hover:bg-white/10">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-[#1B2633] border border-[#10B981]/40 text-xs animate-pop-in">
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] font-bold">
              {selectedIds.length} selected
            </span>
            <span className="text-[#9CA3AF]">
              Students with meal collection history are deactivated safely instead of erasing records.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            disabled={isBusy}
            className="font-bold text-[#9CA3AF] hover:text-[#F9FAFB] underline disabled:opacity-50"
          >
            Clear Selection
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by Student ID, name, email, department or hostel..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#263442] bg-[#151D27] text-sm text-[#F9FAFB] placeholder-[#9CA3AF]/60 focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => {
            setCatFilter(e.target.value);
            setPage(1);
          }}
          className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#151D27] text-sm font-semibold text-[#F9FAFB] focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/25"
        >
          <option value="">All Categories</option>
          <option value="VEG">Veg Only</option>
          <option value="NON_VEG">Non-Veg Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">Loading students...</div>
        ) : allStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#9CA3AF]">No students match your filters.</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#111820] border-b border-[#263442]">
                    <th className="px-4 py-3.5 w-10">
                      <input
                        ref={headerCheckboxRef}
                        type="checkbox"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAllPage}
                        disabled={isBusy}
                        aria-label="Select all students on current page"
                        className="w-4 h-4 rounded accent-[#10B981] cursor-pointer disabled:opacity-50"
                      />
                    </th>
                    {['Student ID', 'Name', 'Email', 'Department', 'Hostel', 'Food Category', 'Auth / Status', 'Actions'].map((h) => (
                      <th key={h} className="text-left px-5 py-3.5 text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#263442]">
                  {pagedStudents.map((s) => {
                    const checked = selectedSet.has(s.id);
                    return (
                      <tr
                        key={s.id}
                        className={`transition-colors ${
                          checked ? 'bg-emerald-500/[0.07]' : 'hover:bg-[#1B2633]/60'
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectRow(s.id)}
                            disabled={isBusy}
                            aria-label={`Select student ${s.student_id}`}
                            className="w-4 h-4 rounded accent-[#10B981] cursor-pointer disabled:opacity-50"
                          />
                        </td>
                        <td className="px-5 py-3.5 font-mono font-bold text-[#34D399]">{s.student_id}</td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-[#1B2633] border border-[#263442] flex items-center justify-center overflow-hidden flex-shrink-0">
                              {s.profile_photo_url ? (
                                <img
                                  src={s.profile_photo_url}
                                  alt={s.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <User className="w-4 h-4 text-[#9CA3AF]" />
                              )}
                            </div>
                            <span className="font-semibold text-[#F9FAFB]">{s.name}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[#9CA3AF]">{s.email}</td>
                        <td className="px-5 py-3.5 text-[#F9FAFB]/85">{s.department}</td>
                        <td className="px-5 py-3.5 text-[#F9FAFB]/85">{s.hostel_name}</td>
                        <td className="px-5 py-3.5">
                          <FoodCategoryBadge category={s.food_category} size="sm" />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-col gap-1 items-start">
                            <span
                              className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                                s.is_active
                                  ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                                  : 'bg-[#EF4444]/15 text-red-400 border-[#EF4444]/35'
                              }`}
                            >
                              {s.is_active ? 'Active' : 'Inactive'}
                            </span>
                            <span className="text-[10px] font-semibold text-[#9CA3AF]">
                              {s.first_login_completed ? 'Email OTP Active' : 'First Login Pending'}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 flex items-center gap-3">
                          <button
                            onClick={() => openEdit(s)}
                            disabled={isBusy}
                            className="p-1.5 rounded-lg bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] disabled:opacity-50"
                            title="Edit Student"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => toggleMutation.mutate(s.id)}
                            disabled={isBusy}
                            className="text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
                            title={s.is_active ? 'Deactivate' : 'Activate'}
                          >
                            {s.is_active ? (
                              <ToggleRight className="w-6 h-6 text-[#10B981]" />
                            ) : (
                              <ToggleLeft className="w-6 h-6 text-[#9CA3AF]/60" />
                            )}
                          </button>
                          <button
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(s);
                            }}
                            disabled={isBusy}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 transition-colors disabled:opacity-50"
                            title="Delete Student"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-5 py-3.5 border-t border-[#263442] bg-[#111820] flex items-center justify-between text-xs text-[#9CA3AF]">
                <span>
                  Page <strong className="text-[#F9FAFB]">{safePage}</strong> of{' '}
                  <strong className="text-[#F9FAFB]">{totalPages}</strong> ({allStudents.length} students)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                    className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#F9FAFB] disabled:opacity-40"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage >= totalPages}
                    className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#F9FAFB] disabled:opacity-40"
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">
                {editing ? `Edit ${editing.student_id}` : 'Add New Student'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
              className="space-y-3.5"
            >
              {editing && (
                <div className="rounded-2xl bg-[#111820] border border-[#263442] p-3.5 flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-[#1B2633] border-2 border-[#263442] flex items-center justify-center overflow-hidden flex-shrink-0">
                    {editPhotoUrl ? (
                      <img src={editPhotoUrl} alt={editing.name} className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-7 h-7 text-[#9CA3AF]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#F9FAFB] mb-2">Student Photo</p>
                    <input
                      ref={editPhotoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const dataUrl = await compressStudentPhotoToDataUrl(file);
                          setEditPhotoUrl(dataUrl);
                          setEditPhotoDirty(true);
                          setFormError('');
                        } catch {
                          setFormError('Please select a valid JPEG, PNG, or WebP image.');
                        }
                      }}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => editPhotoInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B2633] hover:bg-[#263442] border border-[#263442] text-xs font-bold text-[#F9FAFB]"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#34D399]" />
                        {editPhotoUrl ? 'Edit Photo' : 'Add Photo'}
                      </button>
                      {editPhotoUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditPhotoUrl(null);
                            setEditPhotoDirty(true);
                            setFormError('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs font-bold text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete Photo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {!editing && (
                <div>
                  <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Student ID</label>
                  <input
                    required
                    value={form.student_id}
                    onChange={(e) => {
                      const val = e.target.value;
                      const lowerSid = val.trim().toLowerCase();
                      setForm((f) => ({
                        ...f,
                        student_id: val,
                        email: lowerSid ? `${lowerSid}@kce.ac.in` : '',
                      }));
                    }}
                    className="fv-input font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Full Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="fv-input"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Email Address</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="fv-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Department</label>
                  <input
                    required
                    value={form.department}
                    onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                    className="fv-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#9CA3AF] mb-1">Hostel Name</label>
                  <input
                    required
                    value={form.hostel_name}
                    onChange={(e) => setForm((f) => ({ ...f, hostel_name: e.target.value }))}
                    className="fv-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#9CA3AF] mb-1.5">Food Category (Admin Assigned)</label>
                <div className="grid grid-cols-2 gap-3">
                  {(['VEG', 'NON_VEG'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, food_category: cat }))}
                      className={`py-2.5 rounded-xl border-2 text-xs font-bold transition-all ${
                        form.food_category === cat
                          ? cat === 'VEG'
                            ? 'border-[#10B981] bg-emerald-500/15 text-[#34D399]'
                            : 'border-rose-500 bg-rose-500/15 text-rose-400'
                          : 'border-[#263442] bg-[#1B2633] text-[#9CA3AF]'
                      }`}
                    >
                      {cat === 'VEG' ? 'VEG' : 'NON-VEG'}
                    </button>
                  ))}
                </div>
              </div>

              {editing ? (
                <div>
                  <label className="block text-xs font-bold text-[#9CA3AF] mb-1">
                    Reset Password (optional)
                  </label>
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="Leave blank to keep unchanged"
                    className="fv-input"
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-[#111820] border border-[#263442] px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#9CA3AF]">Auto Password (Last 6 digits of Roll No)</span>
                  <span className="font-mono text-xs font-bold text-[#34D399]">
                    {form.student_id.trim()
                      ? form.student_id.trim().toUpperCase().slice(-6)
                      : ''}
                  </span>
                </div>
              )}

              {formError && <p className="text-xs font-semibold text-red-400">{formError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-bold disabled:opacity-60"
                >
                  {saveMutation.isPending ? 'Saving...' : editing ? 'Update Student' : 'Create Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Single Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-[#F9FAFB]">Delete Student Permanently?</h2>
                <p className="text-xs text-[#9CA3AF] mt-1 leading-relaxed">
                  Are you sure you want to delete{' '}
                  <span className="font-bold text-[#F9FAFB]">{deleteTarget.name}</span> (
                  <span className="font-mono font-bold text-[#34D399]">{deleteTarget.student_id}</span>)?
                  This will permanently remove their account, QR tokens, and meal records.
                </p>
              </div>
            </div>

            {deleteError && <p className="text-xs font-semibold text-red-400">{deleteError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                disabled={deleteMutation.isPending}
                className="px-5 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-bold disabled:opacity-60"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Select & Delete Confirmation Modal */}
      {bulkDeleteOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-extrabold text-[#F9FAFB]">
                  Delete {selectedIds.length} Selected Student{selectedIds.length === 1 ? '' : 's'}?
                </h2>
                <p className="text-xs text-[#9CA3AF] mt-1.5 leading-relaxed">
                  You are about to remove <span className="font-bold text-[#F9FAFB]">{selectedIds.length}</span>{' '}
                  selected student account{selectedIds.length === 1 ? '' : 's'}. Students with existing meal
                  collection history will be deactivated to preserve historical records, while students with no
                  collection history will be permanently deleted.
                </p>
              </div>
            </div>

            {bulkDeleteError && <p className="text-xs font-semibold text-red-400">{bulkDeleteError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(false)}
                disabled={bulkDeleteMutation.isPending}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => bulkDeleteMutation.mutate(selectedIds)}
                disabled={bulkDeleteMutation.isPending || selectedIds.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-bold disabled:opacity-60"
              >
                {bulkDeleteMutation.isPending ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    Deleting...
                  </>
                ) : (
                  `Delete ${selectedIds.length} Student${selectedIds.length === 1 ? '' : 's'}`
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <BulkImportStudentsModal
        open={bulkOpen}
        initialMode={bulkMode}
        onClose={() => setBulkOpen(false)}
        onImported={() => {
          queryClient.invalidateQueries({ queryKey: ['admin-students'] });
          queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
        }}
      />

      {/* Bulk Upload Student Photos by Roll Number */}
      {photoModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center">
                  <Camera className="w-4 h-4" />
                </div>
                <h2 className="text-base font-extrabold text-[#F9FAFB]">Bulk Upload Student Photos</h2>
              </div>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                disabled={photoUploading}
                className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#111820] border border-[#263442] p-4 space-y-2 text-xs text-[#9CA3AF]">
              <p className="font-bold text-[#F9FAFB]">How it works:</p>
              <p>
                Name each photo file with the student&apos;s <span className="text-[#34D399] font-semibold">Student ID / Roll No</span>{' '}
                (e.g. <span className="font-mono text-[#F9FAFB]">717825F201.jpg</span>,{' '}
                <span className="font-mono text-[#F9FAFB]">717825F255.png</span>).
              </p>
              <p>Select all photos at once (Ctrl+A) and they will automatically match and save to each student&apos;s profile &amp; QR.</p>
            </div>

            {photoError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-400 font-semibold">
                {photoError}
              </div>
            )}

            {photoResult && (
              <div className="p-3.5 rounded-2xl bg-[#22C55E]/10 border border-[#22C55E]/35 space-y-1.5 text-xs">
                <p className="font-bold text-[#34D399]">
                  Updated {photoResult.updated_count} of {photoResult.total_submitted} student photo(s).
                </p>
                {photoResult.unmatched_ids.length > 0 && (
                  <p className="text-amber-400">
                    Unmatched Roll Numbers ({photoResult.unmatched_ids.length}):{' '}
                    <span className="font-mono">{photoResult.unmatched_ids.slice(0, 10).join(', ')}</span>
                    {photoResult.unmatched_ids.length > 10 ? ' ...' : ''}
                  </p>
                )}
                {photoResult.invalid_count > 0 && (
                  <p className="text-red-400">Skipped {photoResult.invalid_count} invalid image file(s).</p>
                )}
              </div>
            )}

            <input
              ref={photoInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                handleBulkPhotoSelect(e.target.files);
                e.target.value = '';
              }}
            />

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                disabled={photoUploading}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={photoUploading}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-60"
              >
                {photoUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    Select Photo Files
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminStudentsPage;
