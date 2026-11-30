import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { toneStyle } from '@/lib/colors';
import { cn, initials } from '@/lib/utils';
import { Icon } from './icon';

export function Badge({
  className,
  variant = 'neutral',
  ...props
}: ComponentProps<'span'> & {
  variant?: 'neutral' | 'positive' | 'negative' | 'warning' | 'primary' | 'outline';
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full px-2.5 tabular text-xs font-semibold whitespace-nowrap',
        variant === 'neutral' && 'bg-muted text-muted-foreground',
        variant === 'positive' && 'bg-positive/12 text-positive',
        variant === 'negative' && 'bg-negative/12 text-negative',
        variant === 'warning' && 'bg-warning/15 text-warning',
        variant === 'primary' && 'bg-primary-soft text-primary',
        variant === 'outline' && 'border border-border text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function Progress({
  value,
  status = 'ok',
  label,
  className,
}: {
  /** 0–1 (values above 1 are clamped visually). */
  value: number;
  status?: 'ok' | 'warning' | 'over';
  label: string;
  className?: string;
}) {
  const percent = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      className={cn('h-2.5 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-700 ease-[var(--ease-spring)]',
          status === 'ok' && 'bg-[linear-gradient(90deg,var(--primary),var(--primary-2))]',
          status === 'warning' && 'bg-warning',
          status === 'over' && 'bg-negative',
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative overflow-hidden rounded-xl bg-muted/80',
        'after:absolute after:inset-0 after:-translate-x-full after:animate-[shimmer_1.6s_infinite] after:bg-[linear-gradient(90deg,transparent,oklch(1_0_0/0.35),transparent)] dark:after:bg-[linear-gradient(90deg,transparent,oklch(1_0_0/0.06),transparent)]',
        className,
      )}
      {...props}
    />
  );
}

export function Separator({ className, ...props }: ComponentProps<'hr'>) {
  return <hr className={cn('border-0 border-t border-border/70', className)} {...props} />;
}

export function Avatar({
  name,
  color,
  size = 'md',
  label,
  className,
}: {
  name: string;
  color: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  label?: string;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label ?? name}
      style={toneStyle(color)}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full tone-solid font-semibold shadow-[inset_0_-2px_6px_oklch(0_0_0/0.15),0_2px_6px_-2px_var(--tone)]',
        size === 'sm' && 'size-8 text-xs',
        size === 'md' && 'size-10 text-sm',
        size === 'lg' && 'size-12 text-base',
        size === 'xl' && 'size-16 text-xl',
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Rounded colored icon tile (categories, accounts). */
export function IconTile({
  icon,
  color,
  size = 'md',
  className,
}: {
  icon: string | null | undefined;
  color: string | null | undefined;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={toneStyle(color) as CSSProperties}
      className={cn(
        'inline-grid shrink-0 place-items-center tone',
        size === 'sm' && 'size-8 rounded-lg [&_svg]:size-4',
        size === 'md' && 'size-10 rounded-xl [&_svg]:size-5',
        size === 'lg' && 'size-12 rounded-2xl [&_svg]:size-6',
        className,
      )}
    >
      <Icon name={icon} />
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-12 text-center', className)}>
      {icon ? (
        <div className="grid size-16 place-items-center rounded-3xl bg-primary-soft text-primary [&_svg]:size-7">
          {icon}
        </div>
      ) : null}
      <div className="grid gap-1">
        <p className="text-base font-semibold">{title}</p>
        {body ? <p className="mx-auto max-w-sm text-sm text-muted-foreground">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      dir="ltr"
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-muted px-1 font-sans text-[11px] font-medium text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function Spinner({ className, label }: { className?: string; label: string }) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        'inline-block size-5 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
    />
  );
}
