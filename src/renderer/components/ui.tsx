import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Info,
  Loader2,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { percent, statusTone } from '../lib/helpers';

/* --------------------------------- Toggle -------------------------------- */

export function Toggle({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  const [splash, setSplash] = useState(0);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`toggle ${checked ? 'is-on' : ''}`}
      onClick={() => {
        setSplash((value) => value + 1);
        onChange(!checked);
      }}
    >
      {splash > 0 && <span key={splash} className="toggle-splash" aria-hidden="true" />}
      <span className="toggle-knob" />
    </button>
  );
}

/* --------------------------------- Select -------------------------------- */

export interface SelectOption<T extends string> {
  value: T;
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  className = '',
  size = 'md',
  disabled,
  placeholder = '—',
  ariaLabel,
  menuWidth,
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  menuWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
    up: boolean;
    originX: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);

  const place = () => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.max(menuWidth ?? r.width, 160);
    const spaceBelow = window.innerHeight - r.bottom - 8;
    const spaceAbove = r.top - 8;
    const up = spaceBelow < 260 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(96, Math.min(288, up ? spaceAbove : spaceBelow));
    const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - width - 8));
    const originX = Math.min(Math.max(14, r.left + r.width / 2 - left), width - 14);
    setRect({
      left,
      top: up ? Math.max(8, r.top - maxHeight - 6) : r.bottom + 6,
      width,
      maxHeight,
      up,
      originX,
    });
  };

  useLayoutEffect(() => {
    if (open) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onScroll = (event: Event) => {
      // Scrolling inside the menu must never close it. We only close when the
      // page behind the menu scrolls, otherwise long lists are impossible to use.
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`select-trigger select-${size} ${open ? 'is-open' : ''} ${className}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            if (event.key === 'ArrowDown') event.preventDefault();
            if (!open) setOpen(true);
          }
        }}
      >
        <span className="select-value">
          {selected?.icon && <span className="select-option-icon">{selected.icon}</span>}
          <span className="select-label">{selected?.label ?? placeholder}</span>
        </span>
        <ChevronDown size={15} className="select-chevron" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            className={`select-menu ${rect.up ? 'is-up' : ''}`}
            role="listbox"
            style={{
              left: rect.left,
              top: rect.top,
              width: rect.width,
              maxHeight: rect.maxHeight,
              transformOrigin: `${rect.originX}px ${rect.up ? 'calc(100% + 8px)' : '-8px'}`,
            }}
            onWheel={(event) => event.stopPropagation()}
          >
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                className={`select-option ${option.value === value ? 'is-selected' : ''}`}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                {option.icon && <span className="select-option-icon">{option.icon}</span>}
                <span className="select-option-text">
                  <span>{option.label}</span>
                  {option.description && <small>{option.description}</small>}
                </span>
                {option.value === value && <Check size={14} className="select-check" />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

/* ------------------------------- Segmented ------------------------------- */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
}: {
  options: { value: T; label: ReactNode; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div className={`segmented segmented-${size}`} role="tablist">
      {options.map((opt, index) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={opt.value === value}
          className={`segmented-item ${opt.value === value ? 'is-active' : ''}`}
          style={{ '--i': index } as CSSProperties}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------- Progress -------------------------------- */

export function ProgressBar({
  value,
  tone = 'violet',
  height = 8,
  animated,
}: {
  value: number;
  tone?: 'violet' | 'green' | 'amber' | 'red' | 'blue' | 'ember';
  height?: number;
  animated?: boolean;
}) {
  const pct = percent(value);
  return (
    <div className={`progress progress-${tone} ${animated ? 'is-animated' : ''}`} style={{ height }}>
      <div className="progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ------------------------------ StatusBadge ------------------------------ */

export function StatusBadge({ status, label, pulse }: { status: string; label?: string; pulse?: boolean }) {
  const { t } = useApp();
  const tone = statusTone(status);
  const defaultLabel = (t as (k: string) => string)(`status.${status}`);
  return (
    <span className={`badge badge-${tone} ${pulse || status === 'running' ? 'badge-pulse' : ''}`}>
      <span className="badge-dot" />
      {label ?? (defaultLabel.startsWith('status.') ? status : defaultLabel)}
    </span>
  );
}

/* --------------------------------- Badge --------------------------------- */

export function Chip({
  children,
  tone = 'neutral',
  className = '',
  title,
  onClick,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'violet' | 'green' | 'amber' | 'red' | 'blue' | 'pink' | 'ember';
  className?: string;
  title?: string;
  onClick?: () => void;
}) {
  if (onClick) {
    return (
      <button type="button" title={title} onClick={onClick} className={`chip chip-${tone} chip-click ${className}`}>
        {children}
      </button>
    );
  }
  return (
    <span title={title} className={`chip chip-${tone} ${className}`}>
      {children}
    </span>
  );
}

/* -------------------------------- Spinner -------------------------------- */

export function Spinner({ size = 18, className = '' }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={`spin ${className}`} />;
}

/* -------------------------------- Skeleton ------------------------------- */

export function Skeleton({
  className = '',
  style,
  rounded,
}: {
  className?: string;
  style?: CSSProperties;
  rounded?: 'sm' | 'md' | 'lg' | 'full';
}) {
  return (
    <span
      className={`skeleton ${rounded ? `skeleton-${rounded}` : ''} ${className}`}
      style={style}
      aria-hidden="true"
    />
  );
}

/* ------------------------------- HoldButton ------------------------------ */

export function HoldButton({
  children,
  holdChildren,
  onComplete,
  holdMs = 900,
  className = '',
  disabled,
  title,
  ariaLabel,
}: {
  children: ReactNode;
  holdChildren?: ReactNode;
  onComplete: () => void;
  holdMs?: number;
  className?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef(0);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const cancelFrame = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const stop = () => {
    holdingRef.current = false;
    cancelFrame();
    setHolding(false);
    if (!completedRef.current) setProgress(0);
    completedRef.current = false;
  };

  const tick = () => {
    if (!holdingRef.current) return;
    const elapsed = performance.now() - startRef.current;
    const next = Math.min(1, elapsed / holdMs);
    setProgress(next);
    if (next >= 1) {
      holdingRef.current = false;
      completedRef.current = true;
      cancelFrame();
      setHolding(false);
      setProgress(0);
      onCompleteRef.current();
      completedRef.current = false;
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  };

  const start = () => {
    if (disabled || holdingRef.current) return;
    completedRef.current = false;
    holdingRef.current = true;
    startRef.current = performance.now();
    setHolding(true);
    setProgress(0);
    cancelFrame();
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(
    () => () => {
      holdingRef.current = false;
      cancelFrame();
    },
    [],
  );

  return (
    <button
      type="button"
      className={`hold-btn ${holding ? 'is-holding' : ''} ${progress > 0 ? 'has-hold-progress' : ''} ${className}`}
      style={{ '--hold': progress } as CSSProperties}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        start();
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        stop();
      }}
      onPointerCancel={stop}
      onPointerLeave={() => {
        if (holdingRef.current) stop();
      }}
      onKeyDown={(event) => {
        if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
          event.preventDefault();
          start();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          stop();
        }
      }}
      onBlur={stop}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="hold-btn-fill" aria-hidden="true" />
      <span className="hold-btn-content">{holding && holdChildren ? holdChildren : children}</span>
    </button>
  );
}

/* ------------------------------ ScrollBubble ----------------------------- */

export function ScrollBubble() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>('.app-scroll');
    const node = ref.current;
    if (!scroller || !node) return;
    let lastTop = scroller.scrollTop;
    let lastTime = performance.now();
    let angle = 0;
    let raf: number | null = null;

    const apply = () => {
      node.style.setProperty('--bubble-tilt', `${angle.toFixed(2)}deg`);
      node.style.setProperty('--bubble-stretch', `${(1 + Math.min(0.22, Math.abs(angle) / 110)).toFixed(3)}`);
    };

    const decay = () => {
      angle *= 0.9;
      if (Math.abs(angle) < 0.08) {
        angle = 0;
        apply();
        raf = null;
        return;
      }
      apply();
      raf = requestAnimationFrame(decay);
    };

    const onScroll = () => {
      const now = performance.now();
      const top = scroller.scrollTop;
      const delta = top - lastTop;
      lastTop = top;
      const dt = Math.max(8, now - lastTime);
      lastTime = now;
      const velocity = (delta / dt) * 16;
      const target = Math.max(-30, Math.min(30, velocity * 1.6));
      angle = angle * 0.45 + target * 0.55;
      apply();
      if (raf === null) raf = requestAnimationFrame(decay);
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={ref} className="scroll-bubble" aria-hidden="true">
      <div className="scroll-bubble-body">
        <span className="scroll-bubble-ring" />
        <span className="scroll-bubble-core" />
        <span className="scroll-bubble-spark" />
      </div>
    </div>
  );
}

/* --------------------------------- Modal --------------------------------- */

export function Modal({
  open,
  title,
  subtitle,
  icon,
  onClose,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  bodyClassName,
}: {
  open: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
  bodyClassName?: string;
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
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          {icon && <div className="modal-head-icon">{icon}</div>}
          <div className="modal-head-text">
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>
        <div className={`modal-body ${bodyClassName ?? ''}`}>{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ----------------------------- ConfirmDialog ----------------------------- */

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useApp();
  return (
    <Modal
      open={open}
      title={title}
      subtitle={message}
      icon={danger ? <AlertTriangle size={20} /> : <Info size={20} />}
      onClose={busy ? () => undefined : onCancel}
      size="sm"
      closeOnBackdrop={!busy}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel ?? t('common.cancel')}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy && <Spinner size={16} />}
            {confirmLabel ?? t('common.confirm')}
          </button>
        </>
      }
    >
      <div className="confirm-spacer" />
    </Modal>
  );
}

/* ------------------------------- EmptyState ------------------------------ */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

/* ------------------------------- StepPills ------------------------------- */

export function StepPills({ step, failed, compact }: { step: number; failed?: boolean; compact?: boolean }) {
  const { t } = useApp();
  const steps = [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <div className={`step-pills ${compact ? 'step-pills-compact' : ''}`}>
      {steps.map((s) => {
        const state = s < step ? 'done' : s === step ? (failed ? 'error' : 'active') : 'todo';
        return (
          <div key={s} className={`step-pill step-${state}`} title={(t as (k: string) => string)(`step.${s}`)}>
            <span className="step-pill-num">{state === 'done' ? <Check size={12} strokeWidth={3} /> : s + 1}</span>
            {!compact && <span className="step-pill-label">{(t as (k: string) => string)(`step.${s}`)}</span>}
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------- Toasts -------------------------------- */

export function ToastStack() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="toast-stack">
      {toasts.map((toast) => {
        const Icon =
          toast.kind === 'success'
            ? CheckCircle2
            : toast.kind === 'error'
              ? XCircle
              : toast.kind === 'warning'
                ? AlertTriangle
                : Info;
        return (
          <div key={toast.id} className={`toast toast-${toast.kind}`}>
            <div className="toast-icon">
              <Icon size={19} />
            </div>
            <div className="toast-body">
              <div className="toast-title">{toast.title}</div>
              {toast.message && <div className="toast-message">{toast.message}</div>}
            </div>
            <button type="button" className="icon-btn toast-close" onClick={() => dismissToast(toast.id)}>
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------- Thumbnail ------------------------------- */

export function Thumb({
  src,
  alt,
  className,
  style,
  rounded = true,
}: {
  src?: string | null;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  rounded?: boolean;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={alt ?? ''}
        className={`thumb ${rounded ? 'thumb-rounded' : ''} ${className ?? ''}`}
        style={style}
        loading="lazy"
        draggable={false}
      />
    );
  }
  return (
    <div className={`thumb thumb-placeholder ${rounded ? 'thumb-rounded' : ''} ${className ?? ''}`} style={style}>
      <div className="thumb-placeholder-glow" />
    </div>
  );
}

/* ------------------------------ SectionTitle ----------------------------- */

export function Card({
  children,
  className = '',
  onClick,
  style,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  style?: CSSProperties;
}) {
  return (
    <div className={`card ${onClick ? 'card-clickable' : ''} ${className}`} onClick={onClick} style={style}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
