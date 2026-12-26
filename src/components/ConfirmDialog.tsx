import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  detail,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  const confirmBtnRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 10);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="helium-confirm-title"
      className="fixed inset-0 z-[120] bg-black/60 flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md bg-[#252526] border border-[#3C3C3C] shadow-[0_16px_48px_rgba(0,0,0,0.65)] text-[#CCCCCC] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#2B2B2B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${danger ? 'text-[#F48771]' : 'text-[#3794FF]'}`}
            />
            <h2 id="helium-confirm-title" className="text-[13px] font-semibold text-white truncate">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="p-1 text-[#9D9D9D] hover:text-white hover:bg-[#313131] rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-4 py-4 space-y-2 text-[12.5px] leading-relaxed">
          <p className="text-[#E6E6E6] break-words">{message}</p>
          {detail && <p className="text-[11.5px] text-[#9D9D9D] break-words">{detail}</p>}
        </div>

        <div className="px-4 py-3 bg-[#1E1E1E] border-t border-[#2B2B2B] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 bg-[#313131] hover:bg-[#3E3E42] text-xs text-[#CCCCCC] hover:text-white cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            onClick={onConfirm}
            className={`px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer ${
              danger
                ? 'bg-[#C73838] hover:bg-[#D94444]'
                : 'bg-[#0078D4] hover:bg-[#1F8AD2]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
