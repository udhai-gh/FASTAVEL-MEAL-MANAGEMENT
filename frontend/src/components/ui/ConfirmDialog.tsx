import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AnimatedModal } from './Motion';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) => (
  <AnimatedModal open={open} onClose={loading ? undefined : onCancel} maxWidthClass="max-w-md">
    <div className="bg-white border border-[#E5E7E4] rounded-2xl shadow-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
              variant === 'danger'
                ? 'bg-red-50 text-red-600 border border-red-200'
                : 'bg-[#E8F3EE] text-[#173D30] border border-[#C5DFD3]'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-[#172B25]">{title}</h3>
            <p className="text-sm text-[#5F6E68] mt-1">{description}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-[#64746E] hover:text-[#172B25] p-1 rounded-md"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E7E4]">
        <button type="button" onClick={onCancel} disabled={loading} className="fv-btn-secondary">
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={variant === 'danger' ? 'fv-btn-danger' : 'fv-btn-primary'}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </div>
  </AnimatedModal>
);
