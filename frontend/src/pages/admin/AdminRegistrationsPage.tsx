import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit2,
  Eye,
  Link2,
  Loader2,
  MessageCircle,
  Plus,
  Search,
  Settings2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Trash2,
  User,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminRegistrationOptions,
  BulkApproveRegistrationsResponse,
  DropdownOptionItem,
  PendingStudentRegistrationItem,
  PhotoCollectionLinkItem,
} from '../../types';

type OptionKind = 'departments' | 'years' | 'hostels';

const AdminRegistrationsPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'registrations' | 'options'>('registrations');
  const [copied, setCopied] = useState(false);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [viewTarget, setViewTarget] = useState<PendingStudentRegistrationItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PendingStudentRegistrationItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Dropdown option management state
  const [newDept, setNewDept] = useState('');
  const [newYear, setNewYear] = useState('');
  const [newHostel, setNewHostel] = useState('');
  const [exampleRoll, setExampleRoll] = useState('');
  const [exampleEmail, setExampleEmail] = useState('');
  const [editingOption, setEditingOption] = useState<{
    kind: OptionKind;
    id: number;
    name: string;
  } | null>(null);

  const { data: linksData = [], isLoading: linksLoading } = useQuery({
    queryKey: ['photo-collection-links'],
    queryFn: () => adminService.listPhotoCollectionLinks().then((r) => r.data.data as PhotoCollectionLinkItem[]),
  });

  const activeLink = useMemo(
    () => linksData.find((l) => l.is_active) ?? null,
    [linksData]
  );

  const effectiveExRoll = exampleRoll || activeLink?.example_roll_number || '717825F255';
  const effectiveExEmail = exampleEmail || activeLink?.example_email || '717825f255@kce.ac.in';
  const effectiveDomain = effectiveExEmail.includes('@')
    ? `@${effectiveExEmail.split('@', 2)[1].toLowerCase()}`
    : '@kce.ac.in';

  const { data: optionsData } = useQuery({
    queryKey: ['admin-registration-options'],
    queryFn: () => adminService.getRegistrationOptions().then((r) => r.data.data as AdminRegistrationOptions),
  });

  const { data: registrations = [], isLoading: regsLoading } = useQuery({
    queryKey: ['admin-registrations', search, deptFilter, yearFilter, statusFilter],
    queryFn: () =>
      adminService
        .listRegistrations({
          search: search || undefined,
          department: deptFilter || undefined,
          year: yearFilter || undefined,
          status: statusFilter || 'ALL',
        })
        .then((r) => r.data.data as PendingStudentRegistrationItem[]),
  });

  const generateLinkMutation = useMutation({
    mutationFn: () =>
      adminService.createPhotoCollectionLink({
        class_name: 'All Students',
        example_roll_number: effectiveExRoll.trim().toUpperCase(),
        example_email: effectiveExEmail.trim().toLowerCase(),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['photo-collection-links'] });
      setBanner({ type: 'success', message: res.data.message || 'Registration link saved.' });
    },
    onError: (err: any) => {
      setBanner({
        type: 'error',
        message: err?.response?.data?.error?.message || 'Failed to generate registration link.',
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: number) => adminService.approveRegistration(id),
    onSuccess: (res) => {
      const reg = res.data.data as PendingStudentRegistrationItem;
      setBanner({ type: 'success', message: `Approved ${reg.student_id} (${reg.name}) and created student account.` });
      setViewTarget(null);
      setSelectedIds((prev) => prev.filter((id) => id !== reg.id));
      queryClient.invalidateQueries({ queryKey: ['admin-registrations'] });
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setBanner({
        type: 'error',
        message: e?.response?.data?.error?.message || 'Unable to approve registration.',
      });
    },
  });

  const bulkApproveMutation = useMutation({
    mutationFn: (ids: number[]) => adminService.bulkApproveRegistrations(ids),
    onSuccess: (res) => {
      const d = res.data.data as BulkApproveRegistrationsResponse;
      setSelectedIds([]);
      if (d.conflict_count > 0) {
        const conflictList = d.conflicts.map((c) => `${c.student_id}: ${c.reason}`).join(' | ');
        setBanner({
          type: d.approved_count > 0 ? 'success' : 'error',
          message: `Approved ${d.approved_count} registration(s). ${d.conflict_count} skipped due to existing account conflict: ${conflictList}`,
        });
      } else {
        setBanner({ type: 'success', message: `Approved ${d.approved_count} registration(s).` });
      }
      queryClient.invalidateQueries({ queryKey: ['admin-registrations'] });
      queryClient.invalidateQueries({ queryKey: ['admin-students'] });
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (opts: { id: number; reason: string }) => adminService.rejectRegistration(opts.id, opts.reason),
    onSuccess: () => {
      setRejectTarget(null);
      setRejectReason('');
      setViewTarget(null);
      setBanner({ type: 'success', message: 'Registration rejected.' });
      queryClient.invalidateQueries({ queryKey: ['admin-registrations'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminService.deleteRegistration(id),
    onSuccess: (_res, id) => {
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setBanner({ type: 'success', message: 'Registration deleted.' });
      queryClient.invalidateQueries({ queryKey: ['admin-registrations'] });
    },
  });

  const createOptionMutation = useMutation({
    mutationFn: (opts: { kind: OptionKind; name: string }) =>
      adminService.createRegistrationOption(opts.kind, { name: opts.name }),
    onSuccess: (_res, vars) => {
      if (vars.kind === 'departments') setNewDept('');
      if (vars.kind === 'years') setNewYear('');
      if (vars.kind === 'hostels') setNewHostel('');
      queryClient.invalidateQueries({ queryKey: ['admin-registration-options'] });
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: { message?: string } } } };
      setBanner({ type: 'error', message: e?.response?.data?.error?.message || 'Unable to add option.' });
    },
  });

  const updateOptionMutation = useMutation({
    mutationFn: (opts: { kind: OptionKind; id: number; name?: string; is_active?: boolean }) =>
      adminService.updateRegistrationOption(opts.kind, opts.id, {
        name: opts.name,
        is_active: opts.is_active,
      }),
    onSuccess: () => {
      setEditingOption(null);
      queryClient.invalidateQueries({ queryKey: ['admin-registration-options'] });
    },
  });

  const deleteOptionMutation = useMutation({
    mutationFn: (opts: { kind: OptionKind; id: number }) =>
      adminService.deleteRegistrationOption(opts.kind, opts.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-registration-options'] }),
  });

  const registerUrl = activeLink ? `${window.location.origin}/register/${activeLink.token}` : '';
  const pendingRows = useMemo(() => registrations.filter((r) => r.status === 'PENDING'), [registrations]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allPendingSelected = pendingRows.length > 0 && pendingRows.every((r) => selectedSet.has(r.id));

  const handleCopy = async () => {
    if (!registerUrl) return;
    await navigator.clipboard.writeText(registerUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsAppShare = () => {
    if (!registerUrl) return;
    const msg = `Fastavel Hostel Student Registration: Please complete your hostel dining registration and upload your photo here: ${registerUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const renderOptionCard = (
    title: string,
    kind: OptionKind,
    items: DropdownOptionItem[],
    inputValue: string,
    setInputValue: (v: string) => void,
    placeholder: string
  ) => (
    <div className="bg-[#151D27] border border-[#263442] rounded-3xl p-5 space-y-4 shadow-lg">
      <h3 className="text-base font-extrabold text-[#F9FAFB]">{title}</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!inputValue.trim()) return;
          createOptionMutation.mutate({ kind, name: inputValue.trim() });
        }}
        className="flex gap-2"
      >
        <input
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={placeholder}
          className="fv-input flex-1"
        />
        <button
          type="submit"
          disabled={!inputValue.trim() || createOptionMutation.isPending}
          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </form>
      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {items.map((item) => {
          const isEditing = editingOption?.kind === kind && editingOption.id === item.id;
          return (
            <div
              key={item.id}
              className="px-3 py-2.5 rounded-xl bg-[#111820] border border-[#263442] flex items-center justify-between gap-2"
            >
              {isEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editingOption.name.trim()) return;
                    updateOptionMutation.mutate({ kind, id: item.id, name: editingOption.name.trim() });
                  }}
                  className="flex-1 flex gap-2"
                >
                  <input
                    value={editingOption.name}
                    onChange={(e) => setEditingOption({ ...editingOption, name: e.target.value })}
                    className="fv-input py-1 text-xs flex-1"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-[#10B981] text-slate-950 text-xs font-bold"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingOption(null)}
                    className="px-2 py-1 rounded-lg bg-[#1B2633] text-xs text-[#9CA3AF]"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <span className={`text-xs font-semibold truncate ${item.is_active ? 'text-[#F9FAFB]' : 'text-[#6B7280] line-through'}`}>
                    {item.name}
                  </span>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      title={item.is_active ? 'Deactivate' : 'Activate'}
                      onClick={() =>
                        updateOptionMutation.mutate({ kind, id: item.id, is_active: !item.is_active })
                      }
                      className="p-1.5 rounded-lg bg-[#1B2633] text-[#9CA3AF] hover:text-[#34D399]"
                    >
                      {item.is_active ? (
                        <ToggleRight className="w-4 h-4 text-[#34D399]" />
                      ) : (
                        <ToggleLeft className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      title="Edit"
                      onClick={() => setEditingOption({ kind, id: item.id, name: item.name })}
                      className="p-1.5 rounded-lg bg-[#1B2633] text-[#9CA3AF] hover:text-[#F9FAFB]"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      onClick={() => deleteOptionMutation.mutate({ kind, id: item.id })}
                      className="p-1.5 rounded-lg bg-[#1B2633] text-[#9CA3AF] hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-slide-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#10B981] to-[#34D399] flex items-center justify-center shadow-lg shadow-emerald-950/50">
            <UserPlus className="w-6 h-6 text-slate-950" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F9FAFB]">
              Student Registration Management
            </h1>
            <p className="text-sm text-[#9CA3AF]">
              Share the public registration link, manage dropdown options, and approve new students
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-[#111820] border border-[#263442] p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setActiveTab('registrations')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === 'registrations'
                ? 'bg-emerald-500/15 text-[#34D399] border border-emerald-500/35'
                : 'text-[#9CA3AF] hover:text-[#F9FAFB]'
            }`}
          >
            Registrations
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('options')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              activeTab === 'options'
                ? 'bg-emerald-500/15 text-[#34D399] border border-emerald-500/35'
                : 'text-[#9CA3AF] hover:text-[#F9FAFB]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Dropdown Options
          </button>
        </div>
      </div>

      {/* Common Registration Link Card */}
      <section className="rounded-3xl bg-[#151D27] border border-[#263442] p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[#34D399] flex items-center justify-center flex-shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#F9FAFB]">Public Student Registration Link</h2>
              <p className="text-xs text-[#9CA3AF]">
                One common link for all students to submit registration details and their photo.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={generateLinkMutation.isPending || linksLoading}
            onClick={() => generateLinkMutation.mutate()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-60 flex-shrink-0"
          >
            {generateLinkMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {activeLink ? 'Update Link & Generate' : 'Generate Registration Link'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#9CA3AF] mb-1">
              Example Roll Number (shown on form)
            </label>
            <input
              value={exampleRoll !== '' ? exampleRoll : activeLink?.example_roll_number || ''}
              onChange={(e) => setExampleRoll(e.target.value.toUpperCase())}
              placeholder="e.g. 717825F255 or 24CS001"
              className="fv-input text-xs font-mono uppercase"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#9CA3AF] mb-1">
              Example College Email <span className="text-[#34D399]">(domain: {effectiveDomain})</span>
            </label>
            <input
              type="email"
              value={exampleEmail !== '' ? exampleEmail : activeLink?.example_email || ''}
              onChange={(e) => setExampleEmail(e.target.value.toLowerCase())}
              placeholder="e.g. 717825f255@kce.ac.in"
              className="fv-input text-xs font-mono"
            />
          </div>
        </div>

        {activeLink && (
          <div className="mt-4 p-3.5 rounded-2xl bg-[#111820] border border-[#263442] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm font-mono text-[#F9FAFB] truncate select-all">{registerUrl}</p>
            <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B2633] border border-[#263442] text-xs font-bold text-[#F9FAFB]"
              >
                <Copy className="w-3.5 h-3.5 text-[#34D399]" />
                {copied ? 'Copied!' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={handleWhatsAppShare}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-bold text-[#34D399]"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Share via WhatsApp
              </button>
            </div>
          </div>
        )}
      </section>

      {banner && (
        <div
          className={`px-4 py-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-[#34D399]'
              : 'bg-red-500/10 border-red-500/30 text-red-400'
          }`}
        >
          <span>{banner.message}</span>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeTab === 'options' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {renderOptionCard(
            'Departments',
            'departments',
            optionsData?.departments || [],
            newDept,
            setNewDept,
            'Add department (e.g. AI & DS)'
          )}
          {renderOptionCard(
            'Academic Years',
            'years',
            optionsData?.years || [],
            newYear,
            setNewYear,
            'Add year (e.g. 1st Year)'
          )}
          {renderOptionCard(
            'Hostels',
            'hostels',
            optionsData?.hostels || [],
            newHostel,
            setNewHostel,
            'Add hostel (e.g. Diamond Hostel)'
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filters & Bulk Approve */}
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by Student ID or Name..."
                  className="fv-input pl-10"
                />
              </div>
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-[#263442] bg-[#151D27] text-xs font-semibold text-[#F9FAFB]"
              >
                <option value="">All Departments</option>
                {(optionsData?.departments || []).map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="px-3.5 py-2.5 rounded-xl border border-[#263442] bg-[#151D27] text-xs font-semibold text-[#F9FAFB]"
              >
                <option value="">All Years</option>
                {(optionsData?.years || []).map((y) => (
                  <option key={y.id} value={y.name}>
                    {y.name}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setSelectedIds([]);
                }}
                className="px-3.5 py-2.5 rounded-xl border border-[#263442] bg-[#151D27] text-xs font-semibold text-[#F9FAFB]"
              >
                <option value="PENDING">Pending Only</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="ALL">All Statuses</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  disabled={bulkApproveMutation.isPending}
                  onClick={() => bulkApproveMutation.mutate(selectedIds)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B2633] hover:bg-[#233142] border border-[#263442] text-[#F9FAFB] text-xs font-extrabold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#34D399]" />
                  Bulk Approve Selected ({selectedIds.length})
                </button>
              )}
              {pendingRows.length > 0 && (
                <button
                  type="button"
                  disabled={bulkApproveMutation.isPending}
                  onClick={() => bulkApproveMutation.mutate(pendingRows.map((r) => r.id))}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] hover:brightness-110 text-slate-950 text-xs font-extrabold disabled:opacity-50"
                >
                  {bulkApproveMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  Import All ({pendingRows.length})
                </button>
              )}
            </div>
          </div>

          {/* Registrations Table */}
          <div className="bg-[#151D27] rounded-3xl border border-[#263442] shadow-lg overflow-hidden">
            {regsLoading ? (
              <div className="p-10 text-center text-sm text-[#9CA3AF]">Loading registrations...</div>
            ) : registrations.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#9CA3AF]">
                No student registrations match your filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#111820] border-b border-[#263442]">
                      <th className="px-4 py-3.5 w-10">
                        <input
                          type="checkbox"
                          checked={allPendingSelected}
                          onChange={() =>
                            setSelectedIds(allPendingSelected ? [] : pendingRows.map((r) => r.id))
                          }
                          className="w-4 h-4 rounded accent-[#10B981]"
                        />
                      </th>
                      {[
                        'Photo',
                        'Student ID',
                        'Student Name',
                        'College Email',
                        'Department',
                        'Year',
                        'Food',
                        'Hostel',
                        'Submitted',
                        'Status',
                        'Actions',
                      ].map((h) => (
                        <th
                          key={h}
                          className="text-left px-4 py-3.5 text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#263442]">
                    {registrations.map((r) => {
                      const isPending = r.status === 'PENDING';
                      return (
                        <tr key={r.id} className="hover:bg-[#1B2633]/60">
                          <td className="px-4 py-3">
                            {isPending && (
                              <input
                                type="checkbox"
                                checked={selectedSet.has(r.id)}
                                onChange={() =>
                                  setSelectedIds((prev) =>
                                    prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                                  )
                                }
                                className="w-4 h-4 rounded accent-[#10B981]"
                              />
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="w-10 h-10 rounded-full bg-[#1B2633] border border-[#263442] flex items-center justify-center overflow-hidden">
                              {r.photo_data_url ? (
                                <img
                                  src={r.photo_data_url}
                                  alt={r.student_id}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <User className="w-4 h-4 text-[#9CA3AF]" />
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-[#34D399] whitespace-nowrap">
                            {r.student_id}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#F9FAFB] whitespace-nowrap">{r.name}</td>
                          <td className="px-4 py-3 font-mono text-[#9CA3AF] whitespace-nowrap">{r.email}</td>
                          <td className="px-4 py-3 text-[#F9FAFB]/85 whitespace-nowrap">{r.department}</td>
                          <td className="px-4 py-3 text-[#F9FAFB]/85 whitespace-nowrap">{r.year}</td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <FoodCategoryBadge category={r.food_category} />
                          </td>
                          <td className="px-4 py-3 text-[#F9FAFB]/85 whitespace-nowrap">{r.hostel_name}</td>
                          <td className="px-4 py-3 text-[#9CA3AF] whitespace-nowrap">
                            {new Date(r.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                r.status === 'APPROVED'
                                  ? 'bg-emerald-500/15 text-[#22C55E] border-emerald-500/35'
                                  : r.status === 'REJECTED'
                                  ? 'bg-red-500/15 text-red-400 border-red-500/35'
                                  : 'bg-amber-500/15 text-[#F59E0B] border-amber-500/35'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                title="View full registration"
                                onClick={() => setViewTarget(r)}
                                className="p-1.5 rounded-lg bg-[#1B2633] text-[#9CA3AF] hover:text-[#F9FAFB]"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {isPending && (
                                <>
                                  <button
                                    type="button"
                                    title="Approve registration"
                                    disabled={approveMutation.isPending}
                                    onClick={() => approveMutation.mutate(r.id)}
                                    className="p-1.5 rounded-lg bg-emerald-500/15 text-[#34D399] hover:bg-emerald-500/25"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Reject registration"
                                    onClick={() => {
                                      setRejectTarget(r);
                                      setRejectReason('');
                                    }}
                                    className="p-1.5 rounded-lg bg-amber-500/15 text-[#F59E0B] hover:bg-amber-500/25"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                title="Delete registration"
                                onClick={() => deleteMutation.mutate(r.id)}
                                className="p-1.5 rounded-lg bg-[#1B2633] text-[#9CA3AF] hover:text-red-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* View Full Registration Modal */}
      {viewTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setViewTarget(null)}
        >
          <div
            className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-5 animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-[#F9FAFB]">Registration Details</h3>
              <button
                type="button"
                onClick={() => setViewTarget(null)}
                className="p-1.5 rounded-lg bg-[#1B2633] text-[#9CA3AF] hover:text-[#F9FAFB]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-2xl bg-[#1B2633] border-2 border-[#34D399] flex items-center justify-center overflow-hidden flex-shrink-0">
                {viewTarget.photo_data_url ? (
                  <img
                    src={viewTarget.photo_data_url}
                    alt={viewTarget.student_id}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-8 h-8 text-[#9CA3AF]" />
                )}
              </div>
              <div>
                <p className="font-mono text-sm font-extrabold text-[#34D399]">{viewTarget.student_id}</p>
                <p className="text-base font-bold text-[#F9FAFB]">{viewTarget.name}</p>
                <p className="text-xs font-mono text-[#9CA3AF]">{viewTarget.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs bg-[#111820] border border-[#263442] rounded-2xl p-4">
              <div>
                <p className="text-[#9CA3AF]">Department</p>
                <p className="font-bold text-[#F9FAFB] mt-0.5">{viewTarget.department}</p>
              </div>
              <div>
                <p className="text-[#9CA3AF]">Year</p>
                <p className="font-bold text-[#F9FAFB] mt-0.5">{viewTarget.year}</p>
              </div>
              <div>
                <p className="text-[#9CA3AF]">Hostel Name</p>
                <p className="font-bold text-[#F9FAFB] mt-0.5">{viewTarget.hostel_name}</p>
              </div>
              <div>
                <p className="text-[#9CA3AF]">Food Preference</p>
                <div className="mt-0.5">
                  <FoodCategoryBadge category={viewTarget.food_category} />
                </div>
              </div>
            </div>
            {viewTarget.status === 'PENDING' && (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectTarget(viewTarget);
                    setRejectReason('');
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs font-bold text-[#F59E0B]"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate(viewTarget.id)}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#10B981] to-[#34D399] text-slate-950 text-xs font-extrabold"
                >
                  Approve &amp; Create Student
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0F14]/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <div
            className="w-full max-w-md bg-[#151D27] border border-[#263442] rounded-3xl shadow-2xl p-6 space-y-4 animate-pop-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#F59E0B] flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-extrabold text-[#F9FAFB]">
                  Reject Registration ({rejectTarget.student_id})
                </h3>
                <p className="text-xs text-[#9CA3AF] mt-0.5">Provide an optional reason for rejection.</p>
              </div>
            </div>
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason (optional)"
              className="fv-input"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-xl bg-[#1B2633] text-xs font-bold text-[#9CA3AF]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rejectMutation.isPending}
                onClick={() => rejectMutation.mutate({ id: rejectTarget.id, reason: rejectReason })}
                className="px-4 py-2 rounded-xl bg-red-500 text-white text-xs font-extrabold"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminRegistrationsPage;
