import React, { useEffect, useMemo, useRef, useState } from 'react';
import { adminService } from '../services';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  BulkImportCommitResponse,
  BulkImportPreviewResponse,
  BulkImportRow,
  ExcelDeleteCommitResponse,
  ExcelDeletePreviewResponse,
  StudentDeletePreviewRow,
} from '../types';

export type StudentExcelMode = 'import' | 'export' | 'delete';

interface BulkImportStudentsModalProps {
  open: boolean;
  initialMode?: StudentExcelMode;
  onClose: () => void;
  onImported: () => void;
}

const PAGE_SIZE = 50;

function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerCsvDownload(headers: string[], rows: Array<Array<string | number | null | undefined>>, filename: string) {
  const lines = [headers.join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

function downloadImportErrorReportCsv(skippedRows: BulkImportRow[], sourceFilename: string) {
  const stem = sourceFilename.replace(/\.(xlsx|csv)$/i, '') || 'students_import';
  triggerCsvDownload(
    ['Row Number', 'Student ID', 'Name', 'Department', 'Hostel', 'Food Category', 'Generated Email', 'Status', 'Reason'],
    skippedRows.map((r) => [
      r.row_number,
      r.student_id,
      r.name,
      r.department,
      r.hostel_name,
      r.food_category,
      r.email,
      r.status,
      r.reason || '',
    ]),
    `${stem}_error_report.csv`
  );
}

function downloadDeleteErrorReportCsv(skippedRows: StudentDeletePreviewRow[], sourceFilename: string) {
  const stem = sourceFilename.replace(/\.(xlsx|csv)$/i, '') || 'students_delete';
  triggerCsvDownload(
    ['Row Number', 'Student ID', 'Name', 'Email', 'Department', 'Hostel', 'Status', 'Reason'],
    skippedRows.map((r) => [
      r.row_number,
      r.student_id,
      r.name,
      r.email,
      r.department,
      r.hostel_name,
      r.status,
      r.reason || '',
    ]),
    `${stem}_delete_error_report.csv`
  );
}

const BulkImportStudentsModal: React.FC<BulkImportStudentsModalProps> = ({
  open,
  initialMode = 'import',
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<StudentExcelMode>(initialMode);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedZipFile, setSelectedZipFile] = useState<File | null>(null);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [stage, setStage] = useState<'upload' | 'preview' | 'complete'>('upload');
  const [dragOver, setDragOver] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [exportSuccess, setExportSuccess] = useState('');

  const [previewData, setPreviewData] = useState<BulkImportPreviewResponse | null>(null);
  const [commitData, setCommitData] = useState<BulkImportCommitResponse | null>(null);
  const [deletePreviewData, setDeletePreviewData] = useState<ExcelDeletePreviewResponse<StudentDeletePreviewRow> | null>(null);
  const [deleteCommitData, setDeleteCommitData] = useState<ExcelDeleteCommitResponse<StudentDeletePreviewRow> | null>(null);

  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'rejected' | 'missing_photo'>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
    }
  }, [open, initialMode]);

  const filteredImportRows = useMemo(() => {
    if (!previewData) return [];
    if (previewFilter === 'rejected') return previewData.rejected_rows;
    if (previewFilter === 'valid') return previewData.preview_rows.filter((r) => r.status === 'valid');
    if (previewFilter === 'missing_photo') {
      return previewData.preview_rows.filter((r) => r.status === 'valid' && r.photo_status !== 'matched');
    }
    return previewData.preview_rows;
  }, [previewData, previewFilter]);

  const filteredDeleteRows = useMemo(() => {
    if (!deletePreviewData) return [];
    if (previewFilter === 'rejected') return deletePreviewData.rejected_rows;
    if (previewFilter === 'valid') return deletePreviewData.preview_rows.filter((r) => r.status === 'matched');
    return deletePreviewData.preview_rows;
  }, [deletePreviewData, previewFilter]);

  const activeRowsForTable = useMemo(() => {
    if (mode === 'import') {
      return stage === 'complete' ? (commitData?.skipped_rows ?? []) : filteredImportRows;
    }
    if (mode === 'delete') {
      return stage === 'complete' ? (deleteCommitData?.skipped_rows ?? []) : filteredDeleteRows;
    }
    return [];
  }, [mode, stage, commitData, filteredImportRows, deleteCommitData, filteredDeleteRows]);

  const totalPages = Math.max(1, Math.ceil(activeRowsForTable.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return activeRowsForTable.slice(start, start + PAGE_SIZE);
  }, [activeRowsForTable, safePage]);

  if (!open) return null;

  const resetAll = () => {
    setSelectedFile(null);
    setSelectedZipFile(null);
    setOverwriteExisting(false);
    setConfirmOverwrite(false);
    setStage('upload');
    setErrorMsg('');
    setExportSuccess('');
    setPreviewData(null);
    setCommitData(null);
    setDeletePreviewData(null);
    setDeleteCommitData(null);
    setConfirmDeleteOpen(false);
    setPreviewFilter('all');
    setPage(1);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (zipInputRef.current) {
      zipInputRef.current.value = '';
    }
  };

  const switchMode = (nextMode: StudentExcelMode) => {
    if (previewLoading || commitLoading || exportLoading) return;
    resetAll();
    setMode(nextMode);
  };

  const handleClose = () => {
    if (previewLoading || commitLoading || exportLoading) return;
    resetAll();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    setErrorMsg('');
    setDownloadingTemplate(true);
    try {
      if (mode === 'delete') {
        await adminService.downloadStudentDeleteTemplate();
      } else {
        await adminService.downloadStudentTemplate('zip');
      }
    } catch {
      setErrorMsg('Unable to download Excel template. Please try again.');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleExportStudents = async () => {
    setErrorMsg('');
    setExportSuccess('');
    setExportLoading(true);
    try {
      await adminService.exportStudentsExcel();
      setExportSuccess('Exported current student list to fastavel_students_export.xlsx without altering any records.');
    } catch {
      setErrorMsg('Unable to export student list. Please try again.');
    } finally {
      setExportLoading(false);
    }
  };

  const runImportPreview = async (file: File, zipFile: File | null, overwrite: boolean) => {
    setErrorMsg('');
    setPreviewLoading(true);
    try {
      const res = await adminService.previewBulkImportStudents(file, zipFile, overwrite);
      const data = res.data.data as BulkImportPreviewResponse;
      setPreviewData(data);
      setPreviewFilter('all');
      setPage(1);
      setStage('preview');
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Unable to parse and validate file.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setErrorMsg('Only .xlsx and .csv files are supported.');
      return;
    }

    setErrorMsg('');
    setSelectedFile(file);
    if (mode === 'delete') {
      setPreviewLoading(true);
      try {
        const res = await adminService.previewStudentExcelDelete(file);
        const data = res.data.data as ExcelDeletePreviewResponse<StudentDeletePreviewRow>;
        setDeletePreviewData(data);
        setConfirmDeleteOpen(false);
        setPreviewFilter('all');
        setPage(1);
        setStage('preview');
      } catch (err: unknown) {
        const e = err as { response?: { data?: { error?: { message?: string } } } };
        setErrorMsg(e?.response?.data?.error?.message || 'Unable to parse and validate file.');
      } finally {
        setPreviewLoading(false);
      }
    }
  };

  const handleZipSelected = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setErrorMsg('Photo archive must be a .zip file.');
      return;
    }
    setErrorMsg('');
    setSelectedZipFile(file);
  };

  const handleConfirmImport = async () => {
    if (!selectedFile || !previewData || previewData.valid_count === 0) return;
    if (overwriteExisting && !confirmOverwrite) {
      setErrorMsg('Please confirm overwriting existing student records before proceeding.');
      return;
    }
    setErrorMsg('');
    setCommitLoading(true);
    try {
      const res = await adminService.commitBulkImportStudents(selectedFile, selectedZipFile, overwriteExisting);
      const data = res.data.data as BulkImportCommitResponse;
      setCommitData(data);
      setPage(1);
      setStage('complete');
      onImported();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Bulk import failed.');
    } finally {
      setCommitLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!selectedFile || !deletePreviewData || deletePreviewData.matched_count === 0) return;
    setErrorMsg('');
    setCommitLoading(true);
    try {
      const res = await adminService.commitStudentExcelDelete(selectedFile);
      const data = res.data.data as ExcelDeleteCommitResponse<StudentDeletePreviewRow>;
      setDeleteCommitData(data);
      setConfirmDeleteOpen(false);
      setPage(1);
      setStage('complete');
      onImported();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Excel student deletion failed.');
    } finally {
      setCommitLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#263442] bg-[#111820] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl border flex items-center justify-center ${
                  mode === 'delete'
                    ? 'bg-red-500/15 border-red-500/35 text-red-400'
                    : 'bg-emerald-500/15 border-emerald-500/35 text-[#34D399]'
                }`}
              >
                {mode === 'delete' ? <Trash2 className="w-5 h-5" /> : <FileSpreadsheet className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-[#F9FAFB]">Students — Excel Management</h2>
                <p className="text-xs text-[#9CA3AF]">
                  Import new students, export the current student list, or delete students using an Excel file
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={previewLoading || commitLoading || exportLoading}
              className="p-2 rounded-xl bg-[#1B2633] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Excel Management Mode Switcher */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'import', label: 'Import Students (Excel)', icon: Upload },
                { id: 'export', label: 'Export Students (Excel)', icon: Download },
                { id: 'delete', label: 'Delete Students (Excel)', icon: Trash2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchMode(tab.id)}
                  disabled={previewLoading || commitLoading || exportLoading}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                    active
                      ? tab.id === 'delete'
                        ? 'bg-red-500/15 text-red-400 border-red-500/40'
                        : 'bg-emerald-500/15 text-[#34D399] border-emerald-500/40'
                      : 'bg-[#1B2633] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/35 text-red-400 text-xs font-medium animate-pop-in">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'export' && (
            <div className="space-y-4">
              {exportSuccess && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 text-[#34D399] text-xs font-medium">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{exportSuccess}</span>
                </div>
              )}
              <div className="p-6 rounded-3xl bg-[#111820] border border-[#263442] space-y-4">
                <div className="space-y-1.5">
                  <h3 className="text-sm font-bold text-[#F9FAFB]">Export Current Student List (.xlsx)</h3>
                  <p className="text-xs text-[#9CA3AF]">
                    Downloads a read-only Excel workbook containing Student ID, Name, Email, Department, Hostel, Food
                    Category, Account Status, and Active state. Exporting never adds or deletes any student records.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportStudents}
                  disabled={exportLoading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  {exportLoading ? 'Generating Excel...' : 'Download Students Excel (.xlsx)'}
                </button>
              </div>
            </div>
          )}

          {mode !== 'export' && stage === 'upload' && (
            <div className="space-y-5">
              {/* Template Download Box */}
              <div className="p-4 rounded-2xl bg-[#1B2633] border border-[#263442] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#F9FAFB]">1. Download Excel Template</p>
                  <p className="text-xs text-[#9CA3AF]">
                    Required columns:{' '}
                    <span className="font-mono text-[#34D399]">
                      {mode === 'delete'
                        ? 'Student ID'
                        : 'Student ID, Full Name, Email, Department, Hostel Name, Food Category'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={downloadingTemplate}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#151D27] hover:bg-[#0B0F14] border border-[#263442] text-[#34D399] text-xs font-bold transition-colors flex-shrink-0"
                >
                  <Download className="w-4 h-4" />
                  {downloadingTemplate ? 'Downloading...' : 'Download Template (.xlsx)'}
                </button>
              </div>

              {/* Upload Zone (Excel / CSV) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                onClick={() => !previewLoading && fileInputRef.current?.click()}
                className={`cursor-pointer rounded-3xl border-2 border-dashed p-6 sm:p-8 text-center transition-all ${
                  dragOver
                    ? mode === 'delete'
                      ? 'border-red-400 bg-red-500/10'
                      : 'border-[#34D399] bg-emerald-500/10'
                    : 'border-[#263442] bg-[#111820] hover:border-[#10B981]/60 hover:bg-[#1B2633]/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(e) => handleFileSelected(e.target.files?.[0])}
                />
                <div
                  className={`w-11 h-11 rounded-2xl border flex items-center justify-center mx-auto mb-2.5 ${
                    mode === 'delete'
                      ? 'bg-red-500/15 border-red-500/35 text-red-400'
                      : 'bg-emerald-500/15 border-emerald-500/35 text-[#34D399]'
                  }`}
                >
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-[#F9FAFB]">
                  {previewLoading
                    ? 'Validating spreadsheet rows...'
                    : selectedFile
                    ? `Selected Excel: ${selectedFile.name}`
                    : mode === 'delete'
                    ? '2. Drop .xlsx or .csv file with Student IDs to delete'
                    : '2. Drop completed .xlsx or .csv file here, or click to browse'}
                </p>
                <p className="text-xs text-[#9CA3AF] mt-1">
                  {mode === 'delete'
                    ? 'Only students explicitly listed in the uploaded file are matched. Admin & Server accounts are protected.'
                    : 'Existing student records are preserved unless explicitly confirmed. Blank emails auto-generate as StudentID@kce.ac.in.'}
                </p>
              </div>

              {/* Photos ZIP Upload (Import mode) */}
              {mode === 'import' && (
                <div className="p-4 rounded-2xl bg-[#111820] border border-[#263442] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[#34D399] flex items-center justify-center flex-shrink-0">
                      <Archive className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-[#F9FAFB]">
                        3. Upload Student Photos ZIP (Optional)
                      </p>
                      <p className="text-[11px] text-[#9CA3AF]">
                        {selectedZipFile ? (
                          <span className="text-[#34D399] font-semibold">
                            Selected: {selectedZipFile.name} ({Math.round(selectedZipFile.size / 1024)} KB)
                          </span>
                        ) : (
                          'Name photos by Student ID (e.g. 101.jpg, 717825F201.png). Supports JPG, JPEG, PNG (max 512 KB each).'
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <input
                      ref={zipInputRef}
                      type="file"
                      accept=".zip"
                      className="hidden"
                      onChange={(e) => handleZipSelected(e.target.files?.[0])}
                    />
                    {selectedZipFile && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedZipFile(null);
                          if (zipInputRef.current) zipInputRef.current.value = '';
                        }}
                        className="px-3 py-2 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => zipInputRef.current?.click()}
                      disabled={previewLoading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-bold text-[#F9FAFB]"
                    >
                      <Archive className="w-3.5 h-3.5 text-[#34D399]" />
                      {selectedZipFile ? 'Change ZIP' : 'Choose Photos (.zip)'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Import Preview */}
          {mode === 'import' && stage === 'preview' && previewData && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="p-3 rounded-2xl bg-[#111820] border border-[#263442]">
                  <p className="text-[10px] font-bold text-[#9CA3AF] uppercase">Total Rows</p>
                  <p className="text-lg font-extrabold text-[#F9FAFB] mt-0.5">{previewData.total_rows}</p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <p className="text-[10px] font-bold text-[#34D399] uppercase">Valid</p>
                  <p className="text-lg font-extrabold text-[#22C55E] mt-0.5">{previewData.valid_count}</p>
                </div>
                <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30">
                  <p className="text-[10px] font-bold text-red-400 uppercase">Invalid</p>
                  <p className="text-lg font-extrabold text-red-400 mt-0.5">{previewData.invalid_count}</p>
                </div>
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                  <p className="text-[10px] font-bold text-[#F59E0B] uppercase">Duplicates</p>
                  <p className="text-lg font-extrabold text-[#F59E0B] mt-0.5">{previewData.duplicate_count}</p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <p className="text-[10px] font-bold text-[#34D399] uppercase">Matched Photos</p>
                  <p className="text-lg font-extrabold text-[#34D399] mt-0.5">
                    {previewData.matched_photo_count ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-[#1B2633] border border-[#263442]">
                  <p className="text-[10px] font-bold text-[#9CA3AF] uppercase">Missing Photos</p>
                  <p className="text-lg font-extrabold text-[#9CA3AF] mt-0.5">
                    {previewData.missing_photo_count ?? 0}
                  </p>
                </div>
              </div>

              {((previewData.unmatched_photos && previewData.unmatched_photos.length > 0) ||
                (previewData.invalid_photo_files && previewData.invalid_photo_files.length > 0)) && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs space-y-1">
                  {previewData.unmatched_photos && previewData.unmatched_photos.length > 0 && (
                    <p className="text-amber-200">
                      <strong className="text-[#F59E0B]">
                        Unmatched ZIP Photos ({previewData.unmatched_photos.length}):
                      </strong>{' '}
                      <span className="font-mono">{previewData.unmatched_photos.join(', ')}</span>
                    </p>
                  )}
                  {previewData.invalid_photo_files && previewData.invalid_photo_files.length > 0 && (
                    <p className="text-red-300">
                      <strong className="text-red-400">
                        Ignored / Invalid ZIP Files ({previewData.invalid_photo_files.length}):
                      </strong>{' '}
                      <span className="font-mono">{previewData.invalid_photo_files.join(', ')}</span>
                    </p>
                  )}
                </div>
              )}

              {(previewData.duplicate_count > 0 || overwriteExisting) && (
                <div className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442] space-y-2 text-xs">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={overwriteExisting}
                      disabled={previewLoading || commitLoading || !selectedFile}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setOverwriteExisting(next);
                        setConfirmOverwrite(false);
                        if (selectedFile) {
                          void runImportPreview(selectedFile, selectedZipFile, next);
                        }
                      }}
                      className="w-4 h-4 rounded accent-[#F59E0B]"
                    />
                    <span className="font-bold text-[#F9FAFB]">
                      Overwrite existing students instead of skipping duplicates
                    </span>
                  </label>
                  {overwriteExisting && (
                    <label className="flex items-center gap-2.5 pl-6 cursor-pointer select-none text-amber-300">
                      <input
                        type="checkbox"
                        checked={confirmOverwrite}
                        onChange={(e) => setConfirmOverwrite(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#F59E0B]"
                      />
                      <span>
                        I explicitly confirm overwriting matching existing student records and their photos.
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {(['all', 'valid', 'rejected', 'missing_photo'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setPreviewFilter(tab);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        previewFilter === tab
                          ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/40'
                          : 'bg-[#1B2633] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
                      }`}
                    >
                      {tab === 'all' && `All (${previewData.preview_rows.length})`}
                      {tab === 'valid' && `Valid (${previewData.valid_count})`}
                      {tab === 'rejected' && `Skipped (${previewData.rejected_rows.length})`}
                      {tab === 'missing_photo' && `Missing Photos (${previewData.missing_photo_count ?? 0})`}
                    </button>
                  ))}
                </div>
                {previewData.rejected_rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadImportErrorReportCsv(previewData.rejected_rows, previewData.filename)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Error Report (.csv)
                  </button>
                )}
              </div>

              <ImportPreviewTable rows={pagedRows as BulkImportRow[]} />
              {totalPages > 1 && (
                <PaginationBar
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={activeRowsForTable.length}
                  onPageChange={setPage}
                />
              )}
            </div>
          )}

          {/* Delete Preview */}
          {mode === 'delete' && stage === 'preview' && deletePreviewData && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442]">
                  <p className="text-[11px] font-bold text-[#9CA3AF] uppercase">Total Rows</p>
                  <p className="text-xl font-extrabold text-[#F9FAFB] mt-1">{deletePreviewData.total_rows}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30">
                  <p className="text-[11px] font-bold text-red-400 uppercase">Matched</p>
                  <p className="text-xl font-extrabold text-red-400 mt-1">{deletePreviewData.matched_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <p className="text-[11px] font-bold text-[#34D399] uppercase">Permanent Delete</p>
                  <p className="text-xl font-extrabold text-[#34D399] mt-1">{deletePreviewData.permanent_delete_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                  <p className="text-[11px] font-bold text-[#F59E0B] uppercase">Deactivate (History)</p>
                  <p className="text-xl font-extrabold text-[#F59E0B] mt-1">{deletePreviewData.deactivate_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#1B2633] border border-[#263442]">
                  <p className="text-[11px] font-bold text-[#9CA3AF] uppercase">Skipped</p>
                  <p className="text-xl font-extrabold text-[#9CA3AF] mt-1">{deletePreviewData.skipped_count}</p>
                </div>
              </div>

              {confirmDeleteOpen && (
                <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pop-in">
                  <div className="flex items-start gap-2.5 text-xs text-red-200">
                    <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-red-300">
                        Confirm deletion of {deletePreviewData.matched_count} matched student(s)?
                      </p>
                      <p className="text-[#9CA3AF] mt-0.5">
                        {deletePreviewData.permanent_delete_count} will be permanently deleted and{' '}
                        {deletePreviewData.deactivate_count} with meal collection history will be deactivated to preserve
                        records.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(false)}
                      disabled={commitLoading}
                      className="px-3 py-2 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmDelete}
                      disabled={commitLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-extrabold disabled:opacity-60"
                    >
                      {commitLoading ? 'Processing...' : `Yes, Delete ${deletePreviewData.matched_count} Student(s)`}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {(['all', 'valid', 'rejected'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setPreviewFilter(tab);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        previewFilter === tab
                          ? 'bg-red-500/15 text-red-400 border-red-500/40'
                          : 'bg-[#1B2633] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
                      }`}
                    >
                      {tab === 'all' && `All (${deletePreviewData.preview_rows.length})`}
                      {tab === 'valid' && `Matched (${deletePreviewData.matched_count})`}
                      {tab === 'rejected' && `Skipped (${deletePreviewData.rejected_rows.length})`}
                    </button>
                  ))}
                </div>
                {deletePreviewData.rejected_rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadDeleteErrorReportCsv(deletePreviewData.rejected_rows, deletePreviewData.filename)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Error Report (.csv)
                  </button>
                )}
              </div>

              <DeletePreviewTable rows={pagedRows as StudentDeletePreviewRow[]} />
              {totalPages > 1 && (
                <PaginationBar
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={activeRowsForTable.length}
                  onPageChange={setPage}
                />
              )}
            </div>
          )}

          {/* Import Complete */}
          {mode === 'import' && stage === 'complete' && commitData && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#22C55E] flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-bold text-[#F9FAFB]">Bulk Import Completed</p>
                  <p className="text-[#9CA3AF]">
                    Created <strong className="text-[#22C55E]">{commitData.imported_count}</strong> student(s)
                    {commitData.updated_count ? (
                      <>
                        , updated <strong className="text-[#34D399]">{commitData.updated_count}</strong> existing student(s)
                      </>
                    ) : null}
                    , skipped <strong className="text-[#F59E0B]">{commitData.skipped_count}</strong> row(s). Initial
                    default password:{' '}
                    <span className="font-mono text-[#34D399]">{commitData.default_password}</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <p className="text-[10px] font-bold text-[#34D399] uppercase">Successful Imports</p>
                  <p className="text-lg font-extrabold text-[#22C55E] mt-0.5">
                    {commitData.imported_count + (commitData.updated_count ?? 0)}
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                  <p className="text-[10px] font-bold text-[#F59E0B] uppercase">Skipped Records</p>
                  <p className="text-lg font-extrabold text-[#F59E0B] mt-0.5">{commitData.skipped_count}</p>
                </div>
                <div className="p-3 rounded-2xl bg-[#1B2633] border border-[#263442]">
                  <p className="text-[10px] font-bold text-[#9CA3AF] uppercase">Missing Photos</p>
                  <p className="text-lg font-extrabold text-[#9CA3AF] mt-0.5">
                    {commitData.missing_photo_count ?? 0}
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30">
                  <p className="text-[10px] font-bold text-red-400 uppercase">Errors / Unmatched</p>
                  <p className="text-lg font-extrabold text-red-400 mt-0.5">
                    {commitData.invalid_count + (commitData.unmatched_photos?.length ?? 0)}
                  </p>
                </div>
              </div>

              {commitData.unmatched_photos && commitData.unmatched_photos.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                  <strong className="text-[#F59E0B]">
                    Unmatched ZIP Photos ({commitData.unmatched_photos.length}):
                  </strong>{' '}
                  <span className="font-mono">{commitData.unmatched_photos.join(', ')}</span>
                </div>
              )}

              {commitData.skipped_rows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#F9FAFB]">
                      Skipped Rows ({commitData.skipped_rows.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => downloadImportErrorReportCsv(commitData.skipped_rows, commitData.filename)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Error Report (.csv)
                    </button>
                  </div>
                  <ImportPreviewTable rows={pagedRows as BulkImportRow[]} />
                  {totalPages > 1 && (
                    <PaginationBar
                      page={safePage}
                      totalPages={totalPages}
                      totalItems={activeRowsForTable.length}
                      onPageChange={setPage}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Delete Complete */}
          {mode === 'delete' && stage === 'complete' && deleteCommitData && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#22C55E] flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-bold text-[#F9FAFB]">Excel Student Deletion Completed</p>
                  <p className="text-[#9CA3AF]">
                    Permanently deleted{' '}
                    <strong className="text-[#34D399]">{deleteCommitData.deleted_count}</strong> student(s), deactivated{' '}
                    <strong className="text-[#F59E0B]">{deleteCommitData.deactivated_count}</strong> student(s) with meal
                    collection history, and skipped{' '}
                    <strong className="text-[#9CA3AF]">{deleteCommitData.skipped_count}</strong> row(s).
                  </p>
                </div>
              </div>

              {deleteCommitData.skipped_rows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#F9FAFB]">
                      Skipped Rows ({deleteCommitData.skipped_rows.length})
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDeleteErrorReportCsv(deleteCommitData.skipped_rows, deleteCommitData.filename)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Error Report (.csv)
                    </button>
                  </div>
                  <DeletePreviewTable rows={pagedRows as StudentDeletePreviewRow[]} />
                  {totalPages > 1 && (
                    <PaginationBar
                      page={safePage}
                      totalPages={totalPages}
                      totalItems={activeRowsForTable.length}
                      onPageChange={setPage}
                    />
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#263442] bg-[#111820] flex flex-wrap items-center justify-between gap-3">
          {mode === 'export' && (
            <>
              <span className="text-xs text-[#9CA3AF]">Read-only export of existing students</span>
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 rounded-xl bg-[#1B2633] border border-[#263442] text-xs font-bold text-[#F9FAFB]"
              >
                Close
              </button>
            </>
          )}

          {mode !== 'export' && stage === 'upload' && (
            <>
              <span className="text-xs text-[#9CA3AF]">Supports .xlsx/.csv + optional .zip photos</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={previewLoading}
                  className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
                >
                  Cancel
                </button>
                {mode === 'import' && (
                  <button
                    type="button"
                    disabled={!selectedFile || previewLoading}
                    onClick={() => selectedFile && void runImportPreview(selectedFile, selectedZipFile, false)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                  >
                    {previewLoading ? 'Validating...' : 'Preview & Validate'}
                  </button>
                )}
              </div>
            </>
          )}

          {mode === 'import' && stage === 'preview' && previewData && (
            <>
              <button
                type="button"
                onClick={resetAll}
                disabled={commitLoading}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
              >
                Choose Another File
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={commitLoading}
                  className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={commitLoading || previewData.valid_count === 0 || (overwriteExisting && !confirmOverwrite)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                >
                  {commitLoading ? (
                    <>
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                      Importing {previewData.valid_count} Student(s)...
                    </>
                  ) : (
                    `Confirm Import (${previewData.valid_count} Valid)`
                  )}
                </button>
              </div>
            </>
          )}

          {mode === 'delete' && stage === 'preview' && deletePreviewData && (
            <>
              <button
                type="button"
                onClick={resetAll}
                disabled={commitLoading}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
              >
                Choose Another File
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={commitLoading}
                  className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
                >
                  Cancel
                </button>
                {!confirmDeleteOpen && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    disabled={commitLoading || deletePreviewData.matched_count === 0}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-extrabold disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Matched ({deletePreviewData.matched_count})
                  </button>
                )}
              </div>
            </>
          )}

          {mode !== 'export' && stage === 'complete' && (
            <>
              <button
                type="button"
                onClick={resetAll}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                {mode === 'delete' ? 'Upload Another File' : 'Import Another File'}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold"
              >
                Done
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const ImportPreviewTable: React.FC<{ rows: BulkImportRow[] }> = ({ rows }) => {
  if (rows.length === 0) {
    return (
      <div className="p-8 rounded-2xl bg-[#111820] border border-[#263442] text-center text-xs text-[#9CA3AF]">
        No rows to display for this filter.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#263442] bg-[#111820] overflow-hidden">
      <div className="overflow-x-auto max-h-72 overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-[#1B2633] border-b border-[#263442]">
            <tr>
              {['Row', 'Photo', 'Student ID', 'Name', 'Email', 'Dept / Hostel', 'Category', 'Status', 'Reason'].map(
                (h) => (
                  <th
                    key={h}
                    className="text-left px-3.5 py-2.5 text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider whitespace-nowrap"
                  >
                    {h}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#263442]">
            {rows.map((r) => (
              <tr key={`${r.row_number}-${r.student_id}`} className="hover:bg-[#1B2633]/50">
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF]">#{r.row_number}</td>
                <td className="px-3.5 py-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#1B2633] border border-[#263442] flex items-center justify-center overflow-hidden">
                    {r.profile_photo_url ? (
                      <img src={r.profile_photo_url} alt={r.name} className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-4 h-4 text-[#6B7280]" />
                    )}
                  </div>
                </td>
                <td className="px-3.5 py-2.5 font-mono font-bold text-[#34D399] whitespace-nowrap">
                  {r.student_id || '—'}
                </td>
                <td className="px-3.5 py-2.5 font-semibold text-[#F9FAFB] whitespace-nowrap">
                  {r.name || '—'}
                </td>
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF] whitespace-nowrap">
                  {r.email || '—'}
                </td>
                <td className="px-3.5 py-2.5 text-[#F9FAFB]/85 whitespace-nowrap">
                  {r.department || '—'} / {r.hostel_name || '—'}
                </td>
                <td className="px-3.5 py-2.5 font-mono text-[#F9FAFB] whitespace-nowrap">
                  {r.food_category || '—'}
                </td>
                <td className="px-3.5 py-2.5 whitespace-nowrap">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] uppercase border ${
                      r.status === 'valid'
                        ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                        : r.status === 'duplicate'
                        ? 'bg-amber-500/15 text-[#F59E0B] border-amber-500/35'
                        : 'bg-red-500/15 text-red-400 border-red-500/35'
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="px-3.5 py-2.5 text-red-300/90 max-w-xs">{r.reason || 'Ready'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const DeletePreviewTable: React.FC<{ rows: StudentDeletePreviewRow[] }> = ({ rows }) => {
  if (rows.length === 0) {
    return (
      <div className="p-8 rounded-2xl bg-[#111820] border border-[#263442] text-center text-xs text-[#9CA3AF]">
        No rows to display for this filter.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#263442] bg-[#111820] overflow-hidden">
      <div className="overflow-x-auto max-h-72 overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-[#1B2633] border-b border-[#263442]">
            <tr>
              {['Row', 'Student ID', 'Name', 'Email', 'Action', 'Status', 'Reason'].map((h) => (
                <th
                  key={h}
                  className="text-left px-3.5 py-2.5 text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider whitespace-nowrap"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#263442]">
            {rows.map((r) => (
              <tr key={`${r.row_number}-${r.student_id}`} className="hover:bg-[#1B2633]/50">
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF]">#{r.row_number}</td>
                <td className="px-3.5 py-2.5 font-mono font-bold text-[#34D399] whitespace-nowrap">
                  {r.student_id || '—'}
                </td>
                <td className="px-3.5 py-2.5 font-semibold text-[#F9FAFB] whitespace-nowrap">
                  {r.name || '—'}
                </td>
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF] whitespace-nowrap">
                  {r.email || '—'}
                </td>
                <td className="px-3.5 py-2.5 whitespace-nowrap">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] uppercase border ${
                      r.action === 'delete'
                        ? 'bg-red-500/15 text-red-400 border-red-500/35'
                        : r.action === 'deactivate'
                        ? 'bg-amber-500/15 text-[#F59E0B] border-amber-500/35'
                        : 'bg-[#1B2633] text-[#9CA3AF] border-[#263442]'
                    }`}
                  >
                    {r.action === 'delete'
                      ? 'Delete Permanently'
                      : r.action === 'deactivate'
                      ? 'Deactivate'
                      : 'Skip'}
                  </span>
                </td>
                <td className="px-3.5 py-2.5 whitespace-nowrap">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full font-bold text-[10px] uppercase border ${
                      r.status === 'matched'
                        ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35'
                        : r.status === 'duplicate'
                        ? 'bg-amber-500/15 text-[#F59E0B] border-amber-500/35'
                        : 'bg-red-500/15 text-red-400 border-red-500/35'
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="px-3.5 py-2.5 text-red-300/90 max-w-xs">{r.reason || 'Matched'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const PaginationBar: React.FC<{
  page: number;
  totalPages: number;
  totalItems: number;
  onPageChange: (next: number) => void;
}> = ({ page, totalPages, totalItems, onPageChange }) => (
  <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
    <span>
      Page <strong className="text-[#F9FAFB]">{page}</strong> of{' '}
      <strong className="text-[#F9FAFB]">{totalPages}</strong> ({totalItems} rows)
    </span>
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => onPageChange(Math.max(1, page - 1))}
        disabled={page <= 1}
        className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#F9FAFB] disabled:opacity-40"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        disabled={page >= totalPages}
        className="p-1.5 rounded-lg bg-[#1B2633] border border-[#263442] text-[#F9FAFB] disabled:opacity-40"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  </div>
);

export default BulkImportStudentsModal;
