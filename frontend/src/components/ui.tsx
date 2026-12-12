import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

// ---------- Brand ----------

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="var(--accent)" />
      <circle cx="26" cy="32" r="12" fill="var(--on-accent)" />
      <circle cx="38" cy="32" r="12" fill="var(--on-accent)" fillOpacity=".55" />
    </svg>
  );
}

export function Brand({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="brand" aria-label="CommuteX home">
      <BrandMark />
      <span>CommuteX</span>
    </Link>
  );
}

// ---------- Buttons ----------

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  loading?: boolean;
  icon?: IconName;
}

export function Button({
  variant = 'primary',
  size = 'md',
  block,
  loading,
  icon,
  children,
  className,
  disabled,
  ...rest
}: ButtonProps) {
  const cls = ['btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="spinner" aria-hidden="true" /> : icon ? <Icon name={icon} size={18} /> : null}
      <span>{children}</span>
    </button>
  );
}

export function ButtonLink({
  to,
  variant = 'primary',
  size = 'md',
  block,
  icon,
  children,
}: {
  to: string;
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  icon?: IconName;
  children: ReactNode;
}) {
  const cls = ['btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, block && 'btn-block'].filter(Boolean).join(' ');
  return (
    <Link to={to} className={cls}>
      {icon ? <Icon name={icon} size={18} /> : null}
      <span>{children}</span>
    </Link>
  );
}

// ---------- Fields ----------

interface FieldShellProps {
  id: string;
  label: string;
  help?: ReactNode;
  error?: string | null;
  children: ReactNode;
}

function FieldShell({ id, label, help, error, children }: FieldShellProps) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {error ? (
        <span className="field-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : help ? (
        <span className="field-help" id={`${id}-help`}>
          {help}
        </span>
      ) : null}
    </div>
  );
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  help?: ReactNode;
  error?: string | null;
  name: string;
}

export function TextField({ label, help, error, name, ...rest }: TextFieldProps) {
  const id = `${name}-${useId()}`;
  return (
    <FieldShell id={id} label={label} help={help} error={error}>
      <input
        id={id}
        name={name}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
        {...rest}
      />
    </FieldShell>
  );
}

export function PasswordField({ label, help, error, name, ...rest }: TextFieldProps) {
  const id = `${name}-${useId()}`;
  const [shown, setShown] = useState(false);
  return (
    <FieldShell id={id} label={label} help={help} error={error}>
      <div className="input-wrap">
        <input
          id={id}
          name={name}
          type={shown ? 'text' : 'password'}
          className="input"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
          {...rest}
        />
        <button
          type="button"
          className="icon-btn"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? 'Hide password' : 'Show password'}
        >
          <Icon name={shown ? 'eyeOff' : 'eye'} size={18} />
        </button>
      </div>
    </FieldShell>
  );
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string;
  help?: ReactNode;
  error?: string | null;
  name: string;
  children: ReactNode;
}

export function SelectField({ label, help, error, name, children, ...rest }: SelectFieldProps) {
  const id = `${name}-${useId()}`;
  return (
    <FieldShell id={id} label={label} help={help} error={error}>
      <select id={id} name={name} className="select" aria-invalid={error ? true : undefined} {...rest}>
        {children}
      </select>
    </FieldShell>
  );
}

interface TextAreaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  label: string;
  help?: ReactNode;
  error?: string | null;
  name: string;
}

export function TextAreaField({ label, help, error, name, ...rest }: TextAreaFieldProps) {
  const id = `${name}-${useId()}`;
  return (
    <FieldShell id={id} label={label} help={help} error={error}>
      <textarea id={id} name={name} className="textarea" aria-invalid={error ? true : undefined} {...rest} />
    </FieldShell>
  );
}

/** One choice out of a few, shown as cards with a title and a line of explanation. */
export function ChoiceGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  error,
}: {
  label: string;
  value: T | null;
  options: { value: NoInfer<T>; title: string; description?: string }[];
  onChange(v: NoInfer<T>): void;
  error?: string | null;
}) {
  return (
    <div className="field" role="radiogroup" aria-label={label}>
      <span className="field-label">{label}</span>
      <div className="choice-grid">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            className="choice"
            onClick={() => onChange(o.value)}
          >
            <span className="choice-dot" aria-hidden="true" />
            <span>
              <strong>{o.title}</strong>
              {o.description ? (
                <span className="muted small" style={{ display: 'block' }}>
                  {o.description}
                </span>
              ) : null}
            </span>
          </button>
        ))}
      </div>
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: NoInfer<T>; label: string; disabled?: boolean }[];
  onChange(v: NoInfer<T>): void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange(v: number): void;
  label: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label={`Fewer ${label.toLowerCase()}`}
      >
        <span aria-hidden="true">−</span>
      </button>
      <output className="stepper-value" aria-live="polite" aria-label={`${label}: ${value}`}>
        {value}
      </output>
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(value + 1)}
        disabled={value >= max}
        aria-label={`More ${label.toLowerCase()}`}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

// ---------- Feedback ----------

type Tone = 'info' | 'success' | 'warning' | 'error';
const toneIcon: Record<Tone, IconName> = { info: 'info', success: 'checkCircle', warning: 'alert', error: 'alert' };

export function Banner({ tone = 'info', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <div className={`banner banner-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={toneIcon[tone]} size={18} className="banner-icon" />
      <div>
        {title ? <strong style={{ display: 'block' }}>{title}</strong> : null}
        {children}
      </div>
    </div>
  );
}

export function Chip({
  tone,
  icon,
  children,
}: {
  tone?: 'success' | 'warning' | 'danger' | 'info';
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <span className={`chip ${tone ? `chip-${tone}` : ''}`}>
      {icon ? <Icon name={icon} size={14} /> : null}
      {children}
    </span>
  );
}

export function Skeleton({
  height = 16,
  width = '100%',
  style,
}: {
  height?: number;
  width?: number | string;
  style?: React.CSSProperties;
}) {
  return <div className="skeleton" style={{ height, width, ...style }} aria-hidden="true" />;
}

export function CardSkeleton({ count = 3, height = 120 }: { count?: number; height?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={height} style={{ borderRadius: 'var(--radius-lg)' }} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card state">
      <div className="state-icon">
        <Icon name={icon} size={26} />
      </div>
      <h3>{title}</h3>
      {children ? (
        <p className="muted" style={{ maxWidth: 420 }}>
          {children}
        </p>
      ) : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card state state-error" role="alert">
      <div className="state-icon">
        <Icon name="alert" size={26} />
      </div>
      <h3>Something went wrong</h3>
      <p className="muted">{message}</p>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

// ---------- People ----------

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function Avatar({
  name,
  photoUrl,
  size = 40,
  approved = false,
}: {
  name: string;
  photoUrl?: string | null;
  size?: number;
  approved?: boolean;
}) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      role="img"
      aria-label={approved ? `${name}, approved by company` : name}
    >
      {photoUrl ? <img src={photoUrl} alt="" /> : <span aria-hidden="true">{initials(name)}</span>}
      {approved ? (
        <span className="avatar-badge" aria-hidden="true">
          <Icon name="verified" size={Math.max(12, size * 0.32)} />
        </span>
      ) : null}
    </span>
  );
}

// ---------- Dialog ----------

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Keep',
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm(): void;
  onCancel(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Held in a ref: callers pass a new function each render, and re-running the effect would pull focus out of the fields.
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancelRef.current();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        ref={ref}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="dialog-title">{title}</h3>
        {children ? <div className="muted">{children}</div> : null}
        <div className="modal-actions">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
