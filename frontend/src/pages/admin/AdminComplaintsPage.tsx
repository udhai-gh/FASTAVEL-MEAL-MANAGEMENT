import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminService } from '../../services';
import {
  AnimatedModal,
  EmptyState,
  PageHeader,
  StaggerGroup,
  StaggerItem,
  TableSkeleton,
} from '../../components/ui';
import { FoodCategoryBadge } from '../../components/FoodCategoryBadge';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  MessageSquareWarning,
  Search,
  X,
} from 'lucide-react';
import type { ComplaintMealType, ComplaintStatus, FoodComplaintItem } from '../../types';

const MEAL_LABELS: Record<ComplaintMealType, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  SNACKS: 'Snacks',
  DINNER: 'Dinner',
  GENERAL: 'General',
};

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

const AdminComplaintsPage: React.FC = () => {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [mealFilter, setMealFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [previewItem, setPreviewItem] = useState<FoodComplaintItem | null>(null);
  const [editStatus, setEditStatus] = useState<ComplaintStatus>('OPEN');
  const [editReply, setEditReply] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const { data: complaints = [], isLoading } = useQuery<FoodComplaintItem[]>({
    queryKey: ['admin-complaints', statusFilter, mealFilter],
    queryFn: async () =>
      (
        await adminService.listComplaints({
          status: statusFilter || undefined,
          meal_type: mealFilter || undefined,
        })
      ).data.data,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return complaints;
    return complaints.filter(
      (c) =>
        (c.student_roll_no || '').toLowerCase().includes(q) ||
        (c.student_name || '').toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [complaints, search]);

  const counts = useMemo(() => {
    let open = 0;
    let inReview = 0;
    let resolved = 0;
    for (const c of complaints) {
      if (c.status === 'OPEN') open++;
      else if (c.status === 'IN_REVIEW') inReview++;
      else if (c.status === 'RESOLVED') resolved++;
    }
    return { open, inReview, resolved };
  }, [complaints]);

  const updateMut = useMutation({
    mutationFn: () =>
      adminService.updateComplaint(previewItem!.id, {
        status: editStatus,
        admin_reply: editReply.trim(),
      }),
    onSuccess: (res) => {
      setBanner({ type: 'ok', text: res.data?.message || 'Complaint updated.' });
      setPreviewItem(null);
      qc.invalidateQueries({ queryKey: ['admin-complaints'] });
    },
    onError: (err: { response?: { data?: { error?: { message?: string } } } }) => {
      setBanner({
        type: 'err',
        text: err?.response?.data?.error?.message || 'Failed to update complaint.',
      });
    },
  });

  const openPreview = (item: FoodComplaintItem) => {
    setPreviewItem(item);
    setEditStatus(item.status);
    setEditReply(item.admin_reply || '');
  };

  return (
    <StaggerGroup className="space-y-6">
      <StaggerItem>
        <PageHeader
          title="Student Food Complaints"
          description="Preview food quality complaints from students in your catering and post responses."
        />
      </StaggerItem>

      {/* Summary Pills */}
      <StaggerItem>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="fv-card p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[#5F6E68]">Open Complaints</p>
              <p className="text-2xl font-bold text-[#B45309] mt-1 tabular-nums">{counts.open}</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="fv-card p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[#5F6E68]">In Review</p>
              <p className="text-2xl font-bold text-[#0369A1] mt-1 tabular-nums">{counts.inReview}</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD] flex items-center justify-center">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="fv-card p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[#5F6E68]">Resolved</p>
              <p className="text-2xl font-bold text-[#173D30] mt-1 tabular-nums">{counts.resolved}</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3] flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
        </div>
      </StaggerItem>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'bg-[#E8F3EE] border-[#C5DFD3] text-[#173D30]'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="p-0.5">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <StaggerItem>
        <div className="fv-card p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5F6E68] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Student ID, name, or complaint subject..."
              className="fv-input pl-9"
            />
          </div>
          <select
            value={mealFilter}
            onChange={(e) => setMealFilter(e.target.value)}
            className="fv-input sm:w-44"
          >
            <option value="">All Meals</option>
            <option value="BREAKFAST">Breakfast</option>
            <option value="LUNCH">Lunch</option>
            <option value="SNACKS">Snacks</option>
            <option value="DINNER">Dinner</option>
            <option value="GENERAL">General</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="fv-input sm:w-44"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_REVIEW">In Review</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </StaggerItem>

      {/* Complaints Table */}
      <StaggerItem>
        {isLoading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : filtered.length === 0 ? (
          <div className="fv-card">
            <EmptyState
              icon={<MessageSquareWarning className="w-5 h-5" />}
              title="No food complaints found"
              description="Student food complaints for your catering will appear here."
            />
          </div>
        ) : (
          <div className="fv-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="fv-table-head">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-5 py-3">Meal &amp; Date</th>
                    <th className="px-5 py-3">Complaint</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Submitted</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7E4]">
                  {filtered.map((c) => {
                    const meta = STATUS_META[c.status] || STATUS_META.OPEN;
                    return (
                      <tr key={c.id} className="hover:bg-[#FAF9F5] transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            {c.profile_photo_url ? (
                              <img
                                src={c.profile_photo_url}
                                alt={c.student_name || 'Student'}
                                className="w-8 h-8 rounded-full object-cover border border-[#E5E7E4] shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-[#E8F3EE] text-[#173D30] text-xs font-bold flex items-center justify-center shrink-0">
                                {(c.student_name || 'S').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-[#172B25] truncate">{c.student_name}</p>
                              <p className="text-[11px] font-mono text-[#5F6E68]">{c.student_roll_no}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <p className="text-xs font-semibold text-[#172B25]">
                            {MEAL_LABELS[c.meal_type] || c.meal_type}
                          </p>
                          <p className="text-[11px] font-mono text-[#5F6E68]">{c.meal_date}</p>
                        </td>
                        <td className="px-5 py-3.5 max-w-xs">
                          <div className="flex items-center gap-2.5">
                            {c.photo_url && (
                              <img
                                src={c.photo_url}
                                alt="Attachment"
                                className="w-9 h-9 rounded-lg object-cover border border-[#E5E7E4] shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-[#172B25] truncate">{c.subject}</p>
                              <p className="text-xs text-[#5F6E68] truncate">{c.description}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${meta.badge}`}
                          >
                            {meta.icon}
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-[#5F6E68] whitespace-nowrap">
                          {formatKolkataDateTime(c.created_at)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openPreview(c)}
                            className="fv-btn-secondary px-3 py-1.5 text-xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </StaggerItem>

      {/* Complaint Preview & Response Modal */}
      <AnimatedModal
        open={!!previewItem}
        onClose={() => !updateMut.isPending && setPreviewItem(null)}
        maxWidthClass="max-w-lg"
      >
        {previewItem && (
          <div className="bg-white border border-[#E5E7E4] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E5E7E4]">
              <div className="flex items-center gap-3">
                {previewItem.profile_photo_url ? (
                  <img
                    src={previewItem.profile_photo_url}
                    alt={previewItem.student_name || 'Student'}
                    className="w-11 h-11 rounded-full object-cover border border-[#E5E7E4]"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-[#E8F3EE] text-[#173D30] font-bold flex items-center justify-center">
                    {(previewItem.student_name || 'S').charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-[#172B25]">{previewItem.student_name}</h3>
                    {previewItem.food_category && (
                      <FoodCategoryBadge category={previewItem.food_category} size="sm" variant="light" />
                    )}
                  </div>
                  <p className="text-xs font-mono text-[#5F6E68]">
                    {previewItem.student_roll_no}
                    {previewItem.department ? ` • ${previewItem.department}` : ''}
                    {previewItem.hostel_name ? ` • ${previewItem.hostel_name}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg text-[#5F6E68] hover:text-[#172B25] hover:bg-[#F6F5F0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#FAF9F5] border border-[#E5E7E4] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#173D30]">
                  {MEAL_LABELS[previewItem.meal_type] || previewItem.meal_type} • {previewItem.meal_date}
                </span>
                <span className="text-[#5F6E68]">{formatKolkataDateTime(previewItem.created_at)}</span>
              </div>
              <p className="text-sm font-semibold text-[#172B25]">{previewItem.subject}</p>
              <p className="text-xs text-[#5F6E68] leading-relaxed whitespace-pre-line">
                {previewItem.description}
              </p>
              {previewItem.photo_url && (
                <div className="pt-2">
                  <img
                    src={previewItem.photo_url}
                    alt="Student complaint attachment"
                    className="w-full max-h-64 rounded-xl object-contain bg-white border border-[#E5E7E4]"
                  />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="fv-label">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ComplaintStatus)}
                  className="fv-input"
                >
                  <option value="OPEN">Open</option>
                  <option value="IN_REVIEW">In Review</option>
                  <option value="RESOLVED">Resolved</option>
                </select>
              </div>
              <div>
                <label className="fv-label">Admin Response (visible to student)</label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={editReply}
                  onChange={(e) => setEditReply(e.target.value)}
                  placeholder="Write an action taken or reply for the student..."
                  className="fv-input"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7E4]">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                disabled={updateMut.isPending}
                className="fv-btn-secondary"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => updateMut.mutate()}
                disabled={updateMut.isPending}
                className="fv-btn-primary"
              >
                {updateMut.isPending ? 'Saving...' : 'Save Update'}
              </button>
            </div>
          </div>
        )}
      </AnimatedModal>
    </StaggerGroup>
  );
};

export default AdminComplaintsPage;
