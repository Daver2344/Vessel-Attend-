import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        className="bg-[var(--surface)] rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 border-t sm:border border-[var(--border-subtle)] shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-[var(--border-input)] mx-auto sm:hidden"
        />

        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              variant === 'danger'
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : 'bg-[var(--brand-soft)] text-[var(--brand-soft-text)]'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3
              id="confirm-dialog-title"
              className="font-display text-base font-bold text-[var(--text-primary)]"
            >
              {title}
            </h3>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1 leading-relaxed break-words">
              {message}
            </p>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="tap-press w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-input)] text-[var(--text-primary)] font-semibold text-xs sm:text-sm hover:bg-[var(--surface-hover)]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`tap-press w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl text-white font-semibold text-xs sm:text-sm ${
              variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-deep)]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
