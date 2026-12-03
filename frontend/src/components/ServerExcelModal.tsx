import React, { useEffect, useMemo, useRef, useState } from 'react';
import { adminService } from '../services';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ExcelDeleteCommitResponse,
  ExcelDeletePreviewResponse,
  ServerBulkImportCommitResponse,
  ServerBulkImportPreviewResponse,
  ServerBulkImportRow,
  ServerDeletePreviewRow,
} from '../types';

export type ServerExcelMode = 'import' | 'export' | 'delete';

interface ServerExcelModalProps {
  open: boolean;
  initialMode?: ServerExcelMode;
  onClose: () => void;
  onCompleted: () => void;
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

function downloadServerImportErrorCsv(skippedRows: ServerBulkImportRow[], sourceFilename: string) {
  const stem = sourceFilename.replace(/\.(xlsx|csv)$/i, '') || 'servers_import';
  triggerCsvDownload(
    ['Row Number', 'Server ID', 'Name', 'Email', 'Counter', 'Status', 'Reason'],
    skippedRows.map((r) => [r.row_number, r.server_code, r.name, r.email, r.counter_name, r.status, r.reason || '']),
    `${stem}_error_report.csv`
  );
}

function downloadServerDeleteErrorCsv(skippedRows: ServerDeletePreviewRow[], sourceFilename: string) {
  const stem = sourceFilename.replace(/\.(xlsx|csv)$/i, '') || 'servers_delete';
  triggerCsvDownload(
    ['Row Number', 'Server ID', 'Name', 'Email', 'Counter', 'Status', 'Reason'],
    skippedRows.map((r) => [r.row_number, r.server_code, r.name, r.email, r.counter_name, r.status, r.reason || '']),
    `${stem}_delete_error_report.csv`
  );
}

const ServerExcelModal: React.FC<ServerExcelModalProps> = ({
  open,
  initialMode = 'import',
  onClose,
  onCompleted,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<ServerExcelMode>(initialMode);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [stage, setStage] = useState<'upload' | 'preview' | 'complete'>('upload');
  const [dragOver, setDragOver] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [commitLoading, setCommitLoading] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [exportSuccess, setExportSuccess] = useState('');

  const [importPreview, setImportPreview] = useState<ServerBulkImportPreviewResponse | null>(null);
  const [importCommit, setImportCommit] = useState<ServerBulkImportCommitResponse | null>(null);
  const [deletePreview, setDeletePreview] = useState<ExcelDeletePreviewResponse<ServerDeletePreviewRow> | null>(null);
  const [deleteCommit, setDeleteCommit] = useState<ExcelDeleteCommitResponse<ServerDeletePreviewRow> | null>(null);

  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'rejected'>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
    }
  }, [open, initialMode]);

  const filteredImportRows = useMemo(() => {
    if (!importPreview) return [];
    if (previewFilter === 'rejected') return importPreview.rejected_rows;
    if (previewFilter === 'valid') return importPreview.preview_rows.filter((r) => r.status === 'valid');
    return importPreview.preview_rows;
  }, [importPreview, previewFilter]);

  const filteredDeleteRows = useMemo(() => {
    if (!deletePreview) return [];
    if (previewFilter === 'rejected') return deletePreview.rejected_rows;
    if (previewFilter === 'valid') return deletePreview.preview_rows.filter((r) => r.status === 'matched');
    return deletePreview.preview_rows;
  }, [deletePreview, previewFilter]);

  const activeRowsForTable = useMemo(() => {
    if (mode === 'import') {
      return stage === 'complete' ? (importCommit?.skipped_rows ?? []) : filteredImportRows;
    }
    if (mode === 'delete') {
      return stage === 'complete' ? (deleteCommit?.skipped_rows ?? []) : filteredDeleteRows;
    }
    return [];
  }, [mode, stage, importCommit, filteredImportRows, deleteCommit, filteredDeleteRows]);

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
    setExportSuccess('');
    setImportPreview(null);
    setImportCommit(null);
    setDeletePreview(null);
    setDeleteCommit(null);
    setConfirmDeleteOpen(false);
    setPreviewFilter('all');
    setPage(1);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const switchMode = (nextMode: ServerExcelMode) => {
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
        await adminService.downloadServerDeleteTemplate();
      } else {
        await adminService.downloadServerTemplate();
      }
    } catch {
      setErrorMsg('Unable to download Excel template. Please try again.');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleExportServers = async () => {
    setErrorMsg('');
    setExportSuccess('');
    setExportLoading(true);
    try {
      await adminService.exportServersExcel();
      setExportSuccess('Exported current server list to fastavel_servers_export.xlsx without altering any records.');
    } catch {
      setErrorMsg('Unable to export server list. Please try again.');
    } finally {
      setExportLoading(false);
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
      if (mode === 'delete') {
        const res = await adminService.previewServerExcelDelete(file);
        setDeletePreview(res.data.data as ExcelDeletePreviewResponse<ServerDeletePreviewRow>);
        setConfirmDeleteOpen(false);
      } else {
        const res = await adminService.previewServerBulkImport(file);
        setImportPreview(res.data.data as ServerBulkImportPreviewResponse);
      }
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
    if (!selectedFile || !importPreview || importPreview.valid_count === 0) return;
    setErrorMsg('');
    setCommitLoading(true);
    try {
      const res = await adminService.commitServerBulkImport(selectedFile);
      setImportCommit(res.data.data as ServerBulkImportCommitResponse);
      setPage(1);
      setStage('complete');
      onCompleted();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Server bulk import failed.');
    } finally {
      setCommitLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!selectedFile || !deletePreview || deletePreview.matched_count === 0) return;
    setErrorMsg('');
    setCommitLoading(true);
    try {
      const res = await adminService.commitServerExcelDelete(selectedFile);
      setDeleteCommit(res.data.data as ExcelDeleteCommitResponse<ServerDeletePreviewRow>);
      setConfirmDeleteOpen(false);
      setPage(1);
      setStage('complete');
      onCompleted();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setErrorMsg(e?.response?.data?.error?.message || 'Excel server deletion failed.');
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
                <h2 className="text-lg font-extrabold text-[#F9FAFB]">Servers — Excel Management</h2>
                <p className="text-xs text-[#9CA3AF]">
                  Import food servers, export the current server list, or delete servers using an Excel file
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

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'import', label: 'Import Servers (Excel)', icon: Upload },
                { id: 'export', label: 'Export Servers (Excel)', icon: Download },
                { id: 'delete', label: 'Delete Servers (Excel)', icon: Trash2 },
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
                  <h3 className="text-sm font-bold text-[#F9FAFB]">Export Current Server List (.xlsx)</h3>
                  <p className="text-xs text-[#9CA3AF]">
                    Downloads a read-only Excel workbook containing Server ID, Name, Email, Counter, and Active state.
                    Exporting never adds or deletes any server records.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportServers}
                  disabled={exportLoading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  {exportLoading ? 'Generating Excel...' : 'Download Servers Excel (.xlsx)'}
                </button>
              </div>
            </div>
          )}

          {mode !== 'export' && stage === 'upload' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-[#1B2633] border border-[#263442] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#F9FAFB]">1. Download Excel Template</p>
                  <p className="text-xs text-[#9CA3AF]">
                    Required columns:{' '}
                    <span className="font-mono text-[#34D399]">
                      {mode === 'delete' ? 'Server ID' : 'Server ID, Name, Email, Counter'}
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
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto mb-3 ${
                    mode === 'delete'
                      ? 'bg-red-500/15 border-red-500/35 text-red-400'
                      : 'bg-emerald-500/15 border-emerald-500/35 text-[#34D399]'
                  }`}
                >
                  <Upload className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#F9FAFB]">
                  {previewLoading
                    ? 'Validating spreadsheet rows...'
                    : mode === 'delete'
                    ? '2. Drop .xlsx or .csv file with Server IDs to delete'
                    : '2. Drop your .xlsx or .csv file here, or click to browse'}
                </p>
                <p className="text-xs text-[#9CA3AF] mt-1.5">
                  {mode === 'delete'
                    ? 'Only servers explicitly listed in the uploaded file are matched. Admin & Student accounts are protected.'
                    : 'Imported servers are assigned the Food Server role only. Existing servers are never deleted.'}
                </p>
              </div>
            </div>
          )}

          {/* Import Preview */}
          {mode === 'import' && stage === 'preview' && importPreview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442]">
                  <p className="text-[11px] font-bold text-[#9CA3AF] uppercase">Total Rows</p>
                  <p className="text-xl font-extrabold text-[#F9FAFB] mt-1">{importPreview.total_rows}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <p className="text-[11px] font-bold text-[#34D399] uppercase">Valid Rows</p>
                  <p className="text-xl font-extrabold text-[#22C55E] mt-1">{importPreview.valid_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30">
                  <p className="text-[11px] font-bold text-red-400 uppercase">Invalid Rows</p>
                  <p className="text-xl font-extrabold text-red-400 mt-1">{importPreview.invalid_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                  <p className="text-[11px] font-bold text-[#F59E0B] uppercase">Duplicates</p>
                  <p className="text-xl font-extrabold text-[#F59E0B] mt-1">{importPreview.duplicate_count}</p>
                </div>
              </div>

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
                          ? 'bg-emerald-500/15 text-[#34D399] border-emerald-500/40'
                          : 'bg-[#1B2633] text-[#9CA3AF] border-[#263442] hover:text-[#F9FAFB]'
                      }`}
                    >
                      {tab === 'all' && `All (${importPreview.preview_rows.length})`}
                      {tab === 'valid' && `Valid (${importPreview.valid_count})`}
                      {tab === 'rejected' && `Skipped (${importPreview.rejected_rows.length})`}
                    </button>
                  ))}
                </div>
                {importPreview.rejected_rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadServerImportErrorCsv(importPreview.rejected_rows, importPreview.filename)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Error Report (.csv)
                  </button>
                )}
              </div>

              <ServerImportTable rows={pagedRows as ServerBulkImportRow[]} />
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
          {mode === 'delete' && stage === 'preview' && deletePreview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#111820] border border-[#263442]">
                  <p className="text-[11px] font-bold text-[#9CA3AF] uppercase">Total Rows</p>
                  <p className="text-xl font-extrabold text-[#F9FAFB] mt-1">{deletePreview.total_rows}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30">
                  <p className="text-[11px] font-bold text-red-400 uppercase">Matched</p>
                  <p className="text-xl font-extrabold text-red-400 mt-1">{deletePreview.matched_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <p className="text-[11px] font-bold text-[#34D399] uppercase">Permanent Delete</p>
                  <p className="text-xl font-extrabold text-[#34D399] mt-1">{deletePreview.permanent_delete_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                  <p className="text-[11px] font-bold text-[#F59E0B] uppercase">Deactivate (History)</p>
                  <p className="text-xl font-extrabold text-[#F59E0B] mt-1">{deletePreview.deactivate_count}</p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[#1B2633] border border-[#263442]">
                  <p className="text-[11px] font-bold text-[#9CA3AF] uppercase">Skipped</p>
                  <p className="text-xl font-extrabold text-[#9CA3AF] mt-1">{deletePreview.skipped_count}</p>
                </div>
              </div>

              {confirmDeleteOpen && (
                <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pop-in">
                  <div className="flex items-start gap-2.5 text-xs text-red-200">
                    <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-red-300">
                        Confirm deletion of {deletePreview.matched_count} matched server(s)?
                      </p>
                      <p className="text-[#9CA3AF] mt-0.5">
                        {deletePreview.permanent_delete_count} will be permanently deleted and{' '}
                        {deletePreview.deactivate_count} with meal serving history will be deactivated to preserve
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
                      {commitLoading ? 'Processing...' : `Yes, Delete ${deletePreview.matched_count} Server(s)`}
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
                      {tab === 'all' && `All (${deletePreview.preview_rows.length})`}
                      {tab === 'valid' && `Matched (${deletePreview.matched_count})`}
                      {tab === 'rejected' && `Skipped (${deletePreview.rejected_rows.length})`}
                    </button>
                  ))}
                </div>
                {deletePreview.rejected_rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadServerDeleteErrorCsv(deletePreview.rejected_rows, deletePreview.filename)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Error Report (.csv)
                  </button>
                )}
              </div>

              <ServerDeleteTable rows={pagedRows as ServerDeletePreviewRow[]} />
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
          {mode === 'import' && stage === 'complete' && importCommit && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#22C55E] flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-bold text-[#F9FAFB]">Server Bulk Import Completed</p>
                  <p className="text-[#9CA3AF]">
                    Imported <strong className="text-[#22C55E]">{importCommit.imported_count}</strong> server(s);
                    skipped <strong className="text-[#F59E0B]">{importCommit.skipped_count}</strong> row(s). Initial
                    default password:{' '}
                    <span className="font-mono text-[#34D399]">{importCommit.default_password}</span>
                  </p>
                </div>
              </div>

              {importCommit.skipped_rows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#F9FAFB]">
                      Skipped Rows ({importCommit.skipped_rows.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => downloadServerImportErrorCsv(importCommit.skipped_rows, importCommit.filename)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Error Report (.csv)
                    </button>
                  </div>
                  <ServerImportTable rows={pagedRows as ServerBulkImportRow[]} />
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
          {mode === 'delete' && stage === 'complete' && deleteCommit && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#22C55E] flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-bold text-[#F9FAFB]">Excel Server Deletion Completed</p>
                  <p className="text-[#9CA3AF]">
                    Permanently deleted{' '}
                    <strong className="text-[#34D399]">{deleteCommit.deleted_count}</strong> server(s), deactivated{' '}
                    <strong className="text-[#F59E0B]">{deleteCommit.deactivated_count}</strong> server(s) with serving
                    history, and skipped <strong className="text-[#9CA3AF]">{deleteCommit.skipped_count}</strong> row(s).
                  </p>
                </div>
              </div>

              {deleteCommit.skipped_rows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#F9FAFB]">
                      Skipped Rows ({deleteCommit.skipped_rows.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => downloadServerDeleteErrorCsv(deleteCommit.skipped_rows, deleteCommit.filename)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-xs font-semibold text-amber-300"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Error Report (.csv)
                    </button>
                  </div>
                  <ServerDeleteTable rows={pagedRows as ServerDeletePreviewRow[]} />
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
              <span className="text-xs text-[#9CA3AF]">Read-only export of existing food servers</span>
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
              <span className="text-xs text-[#9CA3AF]">Supports .xlsx and .csv up to 10,000 rows</span>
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

          {mode === 'import' && stage === 'preview' && importPreview && (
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
                  disabled={commitLoading || importPreview.valid_count === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                >
                  {commitLoading ? (
                    <>
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-950/30 border-t-slate-950 animate-spin" />
                      Importing {importPreview.valid_count} Server(s)...
                    </>
                  ) : (
                    `Confirm Import (${importPreview.valid_count} Valid)`
                  )}
                </button>
              </div>
            </>
          )}

          {mode === 'delete' && stage === 'preview' && deletePreview && (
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
                    disabled={commitLoading || deletePreview.matched_count === 0}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#EF4444] hover:bg-red-500 text-white text-xs font-extrabold disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Matched ({deletePreview.matched_count})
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

const ServerImportTable: React.FC<{ rows: ServerBulkImportRow[] }> = ({ rows }) => {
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
              {['Row', 'Server ID', 'Name', 'Email', 'Counter', 'Status', 'Reason'].map((h) => (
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
              <tr key={`${r.row_number}-${r.server_code}`} className="hover:bg-[#1B2633]/50">
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF]">#{r.row_number}</td>
                <td className="px-3.5 py-2.5 font-mono font-bold text-[#34D399] whitespace-nowrap">
                  {r.server_code || '—'}
                </td>
                <td className="px-3.5 py-2.5 font-semibold text-[#F9FAFB] whitespace-nowrap">{r.name || '—'}</td>
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF] whitespace-nowrap">{r.email || '—'}</td>
                <td className="px-3.5 py-2.5 text-[#F9FAFB]/85 whitespace-nowrap">{r.counter_name || '—'}</td>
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

const ServerDeleteTable: React.FC<{ rows: ServerDeletePreviewRow[] }> = ({ rows }) => {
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
              {['Row', 'Server ID', 'Name', 'Email', 'Action', 'Status', 'Reason'].map((h) => (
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
              <tr key={`${r.row_number}-${r.server_code}`} className="hover:bg-[#1B2633]/50">
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF]">#{r.row_number}</td>
                <td className="px-3.5 py-2.5 font-mono font-bold text-[#34D399] whitespace-nowrap">
                  {r.server_code || '—'}
                </td>
                <td className="px-3.5 py-2.5 font-semibold text-[#F9FAFB] whitespace-nowrap">{r.name || '—'}</td>
                <td className="px-3.5 py-2.5 font-mono text-[#9CA3AF] whitespace-nowrap">{r.email || '—'}</td>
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

export default ServerExcelModal;
