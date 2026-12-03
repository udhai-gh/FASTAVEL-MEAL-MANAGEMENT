import React, { useMemo, useRef, useState } from 'react';
import { adminService } from '../services';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import type { BulkImportCommitResponse, BulkImportPreviewResponse, BulkImportRow } from '../types';

interface BulkImportStudentsModalProps {
  open: boolean;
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

function downloadErrorReportCsv(skippedRows: BulkImportRow[], sourceFilename: string) {
  const headers = [
    'Row Number',
    'Student ID',
    'Name',
    'Department',
    'Hostel',
    'Food Category',
    'Generated Email',
    'Status',
    'Reason',
  ];
  const lines = [
    headers.join(','),
    ...skippedRows.map((r) =>
      [
        r.row_number,
        r.student_id,
        r.name,
        r.department,
        r.hostel_name,
        r.food_category,
        r.email,
        r.status,
        r.reason || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const stem = sourceFilename.replace(/\.(xlsx|csv)$/i, '') || 'students';
  link.setAttribute('download', `${stem}_error_report.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

const BulkImportStudentsModal: React.FC<BulkImportStudentsModalProps> = ({
  open,
  onClose,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [stage, setStage] = useState<'upload' | 'preview' | 'complete'>('upload');
  const [dragOver, setDragOver] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [previewData, setPreviewData] = useState<BulkImportPreviewResponse | null>(null);
  const [commitData, setCommitData] = useState<BulkImportCommitResponse | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'rejected'>('all');
  const [page, setPage] = useState(1);

  const filteredPreviewRows = useMemo(() => {
    if (!previewData) return [];
    if (previewFilter === 'rejected') return previewData.rejected_rows;
    if (previewFilter === 'valid') return previewData.preview_rows.filter((r) => r.status === 'valid');
    return previewData.preview_rows;
  }, [previewData, previewFilter]);

  const activeRowsForTable = useMemo(() => {
    if (stage === 'complete') return commitData?.skipped_rows ?? [];
    return filteredPreviewRows;
  }, [stage, commitData, filteredPreviewRows]);
  const totalPages = Math.max(1, Math.ceil(activeRowsForTable.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return activeRowsForTable.slice(start, start + PAGE_SIZE);
  }, [activeRowsForTable, safePage]);

  if (!open) return null;

  const resetAll = () => {
    setSelectedFile(null);
    setStage('upload');
    setErrorMsg('');
    setPreviewData(null);
    setCommitData(null);
    setPreviewFilter('all');
    setPage(1);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (previewLoading || commitLoading) return;
    resetAll();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    setErrorMsg('');
    setDownloadingTemplate(true);
    try {
      await adminService.downloadStudentTemplate();
    } catch {
      setErrorMsg('Unable to download Excel template. Please try again.');
    } finally {
      setDownloadingTemplate(false);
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
    setPreviewLoading(true);
    try {
      const res = await adminService.previewBulkImportStudents(file);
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

  const handleConfirmImport = async () => {
    if (!selectedFile || !previewData || previewData.valid_count === 0) return;
    setErrorMsg('');
    setCommitLoading(true);
    try {
      const res = await adminService.commitBulkImportStudents(selectedFile);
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
        <div className="px-6 py-4 border-b border-[#263442] bg-[#111820] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#F9FAFB]">Bulk Import Students</h2>
              <p className="text-xs text-[#9CA3AF]">
                Upload .xlsx or .csv to preview, validate, and import hostel students
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={previewLoading || commitLoading}
            className="p-2 rounded-xl bg-[#1B2633] border border-[#263442] text-[#9CA3AF] hover:text-[#F9FAFB] disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/35 text-red-400 text-xs font-medium animate-pop-in">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {stage === 'upload' && (
            <div className="space-y-5">
              {/* Template Download Box */}
              <div className="p-4 rounded-2xl bg-[#1B2633] border border-[#263442] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#F9FAFB]">1. Download Excel Template</p>
                  <p className="text-xs text-[#9CA3AF]">
                    Required columns:{' '}
                    <span className="font-mono text-[#34D399]">
                      Student ID, Name, Department, Hostel, Food Category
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

              {/* Upload Zone */}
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
                className={`cursor-pointer rounded-3xl border-2 border-dashed p-8 sm:p-10 text-center transition-all ${
                  dragOver
                    ? 'border-[#34D399] bg-emerald-500/10'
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

                {previewLoading ? (
                  <div className="space-y-3 py-2">
                    <div className="w-11 h-11 rounded-full border-4 border-emerald-500/20 border-t-[#10B981] animate-spin mx-auto" />
                    <p className="text-sm font-bold text-[#F9FAFB]">Parsing & validating spreadsheet...</p>
                    <p className="text-xs text-[#9CA3AF]">
                      Checking required fields, food categories & database duplicates
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-[#34D399] flex items-center justify-center mx-auto">
                      <Upload className="w-7 h-7" />
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-[#F9FAFB]">
                        Click to choose or drag & drop your student file
                      </p>
                      <p className="text-xs text-[#9CA3AF] mt-1">
                        Supports <span className="font-mono text-[#F9FAFB]">.xlsx</span> and{' '}
                        <span className="font-mono text-[#F9FAFB]">.csv</span> (up to 15,000 rows)
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-[#111820] border border-[#263442] text-xs text-[#9CA3AF] space-y-1">
                <p className="font-bold text-[#F9FAFB]">Import Rules</p>
                <p>• Emails are automatically generated in lowercase as <span className="font-mono text-[#34D399]">717825f255@kce.ac.in</span>.</p>
                <p>• Allowed Food Categories: <span className="font-mono text-[#F9FAFB]">VEG</span> or <span className="font-mono text-[#F9FAFB]">NON-VEG</span>.</p>
                <p>• All imported users receive the default Student role, active status, and initial password <span className="font-mono text-[#F9FAFB]">Student@1234</span>.</p>
              </div>
            </div>
          )}

          {stage === 'preview' && previewData && (
            <div className="space-y-4">
              {/* Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#1B2633] border border-[#263442]">
                  <p className="text-xs text-[#9CA3AF] font-semibold">Total Rows</p>
                  <p className="text-xl font-extrabold text-[#F9FAFB] mt-0.5">{previewData.total_rows}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#22C55E]/10 border border-[#22C55E]/35">
                  <p className="text-xs text-[#22C55E] font-semibold">Valid Rows</p>
                  <p className="text-xl font-extrabold text-[#22C55E] mt-0.5">{previewData.valid_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/35">
                  <p className="text-xs text-red-400 font-semibold">Invalid Rows</p>
                  <p className="text-xl font-extrabold text-red-400 mt-0.5">{previewData.invalid_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35">
                  <p className="text-xs text-[#F59E0B] font-semibold">Duplicates</p>
                  <p className="text-xl font-extrabold text-[#F59E0B] mt-0.5">{previewData.duplicate_count}</p>
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-[#111820] border border-[#263442] p-1">
                  {([
                    { key: 'all', label: `Preview (${previewData.preview_rows.length})` },
                    { key: 'valid', label: `Valid (${previewData.valid_count})` },
                    { key: 'rejected', label: `Invalid & Duplicates (${previewData.skipped_count})` },
                  ] as const).map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        setPreviewFilter(t.key);
                        setPage(1);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                        previewFilter === t.key
                          ? 'bg-[#1B2633] text-[#F9FAFB]'
                          : 'text-[#9CA3AF] hover:text-[#F9FAFB]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {previewData.preview_truncated && (
                  <span className="text-[11px] text-[#9CA3AF]">
                    Showing first {previewData.preview_limit} rows in preview (all {previewData.total_rows} rows validated)
                  </span>
                )}
              </div>

              {/* Preview Table */}
              <PreviewTable rows={pagedRows} />

              {/* Pagination */}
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

          {stage === 'complete' && commitData && (
            <div className="space-y-5 animate-pop-in">
              <div className="p-5 rounded-3xl bg-[#22C55E]/10 border border-[#22C55E]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-[#22C55E] text-slate-950 flex items-center justify-center flex-shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-lg font-extrabold text-[#F9FAFB]">Bulk Import Completed</h3>
                    <p className="text-xs text-[#9CA3AF] mt-0.5">
                      File: <span className="font-mono text-[#F9FAFB]">{commitData.filename}</span> • Initial Password:{' '}
                      <span className="font-mono font-bold text-[#34D399]">{commitData.default_password}</span>
                    </p>
                  </div>
                </div>

                {commitData.skipped_count > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadErrorReportCsv(commitData.skipped_rows, commitData.filename)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-bold transition-colors flex-shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    Download Error Report (.csv)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-[#1B2633] border border-[#263442]">
                  <p className="text-xs text-[#9CA3AF] font-semibold">Total Rows Processed</p>
                  <p className="text-2xl font-extrabold text-[#F9FAFB] mt-1">{commitData.total_rows}</p>
                </div>
                <div className="p-4 rounded-2xl bg-[#22C55E]/10 border border-[#22C55E]/35">
                  <p className="text-xs text-[#22C55E] font-semibold">Successfully Imported</p>
                  <p className="text-2xl font-extrabold text-[#22C55E] mt-1">{commitData.imported_count}</p>
                </div>
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 col-span-2 sm:col-span-1">
                  <p className="text-xs text-[#F59E0B] font-semibold">Skipped (Invalid / Duplicate)</p>
                  <p className="text-2xl font-extrabold text-[#F59E0B] mt-1">{commitData.skipped_count}</p>
                </div>
              </div>

              {commitData.skipped_rows.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#9CA3AF]">
                    Skipped Rows Details
                  </h4>
                  <PreviewTable rows={pagedRows} />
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
          {stage === 'upload' && (
            <>
              <span className="text-xs text-[#9CA3AF]">Only valid rows are saved during import.</span>
              <button
                type="button"
                onClick={handleClose}
                disabled={previewLoading}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Cancel
              </button>
            </>
          )}

          {stage === 'preview' && previewData && (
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
                  disabled={commitLoading || previewData.valid_count === 0}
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

          {stage === 'complete' && (
            <>
              <button
                type="button"
                onClick={resetAll}
                className="px-4 py-2.5 rounded-xl border border-[#263442] bg-[#1B2633] text-xs font-bold text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                Import Another File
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

const PreviewTable: React.FC<{ rows: BulkImportRow[] }> = ({ rows }) => {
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
              {['Row', 'Student ID', 'Name', 'Generated Email', 'Dept / Hostel', 'Category', 'Status', 'Reason'].map(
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
