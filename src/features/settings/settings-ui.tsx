import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Grouped list section in the iOS Settings style. */
export function SettingsSection({
  id,
  title,
  footer,
  children,
  className,
}: {
  id: string;
  title: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn('grid min-w-0 grid-cols-1 gap-2', className)}>
      <h2
        id={id}
        className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
      >
        {title}
      </h2>
      <div className="min-w-0 divide-y divide-border/60 overflow-hidden rounded-3xl glass">
        {children}
      </div>
      {footer ? <div className="px-1 text-xs text-muted-foreground">{footer}</div> : null}
    </section>
  );
}

/** Label (+ hint) on the start side, control on the end side; wraps on narrow screens. */
export function SettingsRow({
  label,
  hint,
  htmlFor,
  children,
  stacked = false,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** Id of the control, so the label is announced with it. */
  htmlFor?: string;
  children?: ReactNode;
  /** Put the control under the label (wide controls). */
  stacked?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 gap-x-4 gap-y-2 px-4 py-3',
        stacked ? 'flex-col' : 'flex-wrap items-center justify-between',
      )}
    >
      <div className={cn('min-w-0', !stacked && 'flex-1 basis-48')}>
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[15px] font-medium">
            {label}
          </label>
        ) : (
          <p className="text-[15px] font-medium">{label}</p>
        )}
        {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
      </div>
      {children ? <div className="min-w-0 shrink-0">{children}</div> : null}
    </div>
  );
}
