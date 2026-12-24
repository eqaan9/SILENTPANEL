import React, { useEffect } from 'react';
import { X, AlertTriangle, CheckCircle2, Info, AlertCircle } from 'lucide-react';
import { ToastMessage } from '../../types/panel';

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  return `${(bytes / Math.pow(k, i)).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1.5 text-xs gap-1.5'
      : size === 'lg'
        ? 'px-5 py-2.5 text-sm gap-2'
        : 'px-4 py-2 text-[13px] gap-2';

  const variantStyle: Record<string, React.CSSProperties> = {
    primary: {
      backgroundColor: 'var(--sp-accent)',
      color: 'var(--sp-accent-fg)',
      border: '1px solid transparent',
    },
    secondary: {
      backgroundColor: 'var(--sp-surface)',
      color: 'var(--sp-text)',
      border: '1px solid var(--sp-border-strong)',
    },
    outline: {
      backgroundColor: 'transparent',
      color: 'var(--sp-text)',
      border: '1px solid var(--sp-border-strong)',
    },
    ghost: {
      backgroundColor: 'transparent',
      color: 'var(--sp-text-muted)',
      border: '1px solid transparent',
    },
    danger: {
      backgroundColor: 'var(--sp-danger-soft)',
      color: 'var(--sp-danger)',
      border: '1px solid color-mix(in srgb, var(--sp-danger) 30%, transparent)',
    },
  };

  return (
    <button
      style={variantStyle[variant]}
      className={`inline-flex items-center justify-center font-medium rounded-lg whitespace-nowrap shrink-0 transition-all duration-150 hover:brightness-110 active:scale-[0.985] disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sp-accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--sp-bg)] ${sizeClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
}

export function Input({ label, hint, className = '', id, ...props }: InputProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-[13px] font-medium" style={{ color: 'var(--sp-text-muted)' }}>
          {label}
        </label>
      )}
      <input
        id={id}
        style={{
          backgroundColor: 'var(--sp-bg-elevated)',
          borderColor: 'var(--sp-border-strong)',
          color: 'var(--sp-text)',
        }}
        className={`w-full rounded-lg border px-3 py-2 text-[13px] placeholder:opacity-50 focus:outline-none focus:border-[var(--sp-accent)] transition-colors ${className}`}
        {...props}
      />
      {hint && (
        <span className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>
          {hint}
        </span>
      )}
    </div>
  );
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export function Select({ label, className = '', id, children, ...props }: SelectProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-[13px] font-medium" style={{ color: 'var(--sp-text-muted)' }}>
          {label}
        </label>
      )}
      <select
        id={id}
        style={{
          backgroundColor: 'var(--sp-bg-elevated)',
          borderColor: 'var(--sp-border-strong)',
          color: 'var(--sp-text)',
        }}
        className={`w-full rounded-lg border px-3 py-2 text-[13px] focus:outline-none focus:border-[var(--sp-accent)] transition-colors ${className}`}
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
}

export function Toggle({ checked, onChange, label, description }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-start justify-between gap-4 text-left w-full group focus-visible:outline-none"
    >
      {(label || description) && (
        <span className="flex flex-col gap-0.5">
          {label && (
            <span className="text-[13px] font-medium" style={{ color: 'var(--sp-text)' }}>
              {label}
            </span>
          )}
          {description && (
            <span className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>
              {description}
            </span>
          )}
        </span>
      )}
      <span
        className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 mt-0.5"
        style={{
          backgroundColor: checked ? 'var(--sp-accent)' : 'var(--sp-surface-active)',
          border: '1px solid var(--sp-border-strong)',
        }}
      >
        <span
          className="inline-block h-3.5 w-3.5 rounded-full transition-transform duration-150"
          style={{
            backgroundColor: checked ? 'var(--sp-accent-fg)' : 'var(--sp-text-muted)',
            transform: checked ? 'translateX(17px)' : 'translateX(2px)',
          }}
        />
      </span>
    </button>
  );
}

/**
 * Accessible paired indicator: uses color AND explicit text label (zero decorative pulsing).
 */
export function StatusLabel({
  tone,
  text,
  live = false,
}: {
  tone: 'success' | 'warning' | 'danger' | 'neutral' | 'accent';
  text: string;
  live?: boolean;
}) {
  const colorMap: Record<string, string> = {
    success: '#10b981',
    warning: '#f59e0b',
    danger: '#ef4444',
    neutral: '#697386',
    accent: 'var(--sp-accent)',
  };
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap" style={{ color: tone === 'neutral' ? 'var(--sp-text-muted)' : colorMap[tone] }}>
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${live ? 'opacity-100' : 'opacity-85'}`}
        style={{ backgroundColor: colorMap[tone] }}
        aria-hidden="true"
      />
      <span>{text}</span>
    </span>
  );
}

export function ResourceBar({
  value,
  max,
  tone,
  label,
  sublabel,
}: {
  value: number;
  max: number;
  tone?: 'accent' | 'warning' | 'danger' | 'secondary';
  label?: string;
  sublabel?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const computedTone =
    tone ?? (pct >= 85 ? 'danger' : pct >= 70 ? 'warning' : 'accent');
  const barColor =
    computedTone === 'danger'
      ? 'var(--sp-danger)'
      : computedTone === 'warning'
        ? 'var(--sp-warning)'
        : computedTone === 'secondary'
          ? 'var(--sp-secondary)'
          : 'var(--sp-accent)';

  return (
    <div className="flex flex-col gap-1 w-full">
      {(label || sublabel) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span style={{ color: 'var(--sp-text-muted)' }}>{label}</span>
          <span className="font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>
            {sublabel}
          </span>
        </div>
      )}
      <div
        className="h-1.5 w-full rounded-full overflow-hidden"
        style={{ backgroundColor: 'var(--sp-surface-active)' }}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
      </div>
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b" style={{ borderColor: 'var(--sp-border)' }}>
      <div className="flex flex-col gap-1 max-w-2xl">
        <h1 className="font-display text-2xl font-bold tracking-tight" style={{ color: 'var(--sp-text)', textWrap: 'balance' }}>
          {title}
        </h1>
        {description && (
          <p className="text-[14px] leading-relaxed" style={{ color: 'var(--sp-text-muted)' }}>
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-xl border border-dashed"
      style={{ borderColor: 'var(--sp-border-strong)', backgroundColor: 'var(--sp-bg-elevated)' }}
    >
      <div className="mb-3" style={{ color: 'var(--sp-text-subtle)' }}>
        {icon}
      </div>
      <h3 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
        {title}
      </h3>
      <p className="text-[13px] max-w-md mt-1.5 mb-5" style={{ color: 'var(--sp-text-muted)' }}>
        {description}
      </p>
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[88vh] flex flex-col rounded-xl shadow-2xl sp-enter overflow-hidden`}
        style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border-strong)' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b shrink-0" style={{ borderColor: 'var(--sp-border)' }}>
          <div>
            <h2 className="font-display text-lg font-semibold" style={{ color: 'var(--sp-text)' }}>
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg transition-colors hover:bg-[var(--sp-surface-hover)]"
            style={{ color: 'var(--sp-text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto flex-1">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 px-6 py-3.5 border-t shrink-0" style={{ borderColor: 'var(--sp-border)', backgroundColor: 'var(--sp-bg-elevated)' }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  danger = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  danger?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="w-5 h-5 shrink-0 mt-0.5"
          style={{ color: danger ? 'var(--sp-danger)' : 'var(--sp-warning)' }}
        />
        <p className="text-[13px] leading-relaxed" style={{ color: 'var(--sp-text-muted)' }}>
          {message}
        </p>
      </div>
    </Modal>
  );
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const icon =
          t.variant === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#10b981' }} />
          ) : t.variant === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-danger)' }} />
          ) : t.variant === 'warning' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-warning)' }} />
          ) : (
            <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-secondary)' }} />
          );

        return (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 rounded-lg px-4 py-3 shadow-xl sp-enter"
            style={{
              backgroundColor: 'var(--sp-surface)',
              border: '1px solid var(--sp-border-strong)',
            }}
          >
            <div className="mt-0.5">{icon}</div>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] font-medium" style={{ color: 'var(--sp-text)' }}>
                {t.title}
              </div>
              {t.description && (
                <div className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>
                  {t.description}
                </div>
              )}
            </div>
            <button
              onClick={() => onDismiss(t.id)}
              className="p-0.5 rounded hover:bg-[var(--sp-surface-hover)]"
              style={{ color: 'var(--sp-text-subtle)' }}
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
