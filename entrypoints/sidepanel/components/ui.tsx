import { CircleCheck, CircleX, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

export function Toast({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }): ReactNode {
  const Icon = toast.tone === 'success' ? CircleCheck : toast.tone === 'error' ? CircleX : Info;
  return (
    <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite">
      <span className="toast-icon" aria-hidden="true">
        <Icon size={16} strokeWidth={2.3} />
      </span>
      <span className="toast-text">{toast.message}</span>
      <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={onDismiss}>
        <X size={14} />
      </button>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}): ReactNode {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`switch ${checked ? 'switch-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  );
}
