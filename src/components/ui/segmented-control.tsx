'use client';

import { m } from 'motion/react';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
}

/** iOS-style segmented control (radio group) with a spring-animated thumb. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  label,
  size = 'md',
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentOption<T>[];
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const layoutId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = options.findIndex((option) => option.value === value);
    const rtl = document.documentElement.dir === 'rtl';
    let next = index;
    if (event.key === 'ArrowRight') next = index + (rtl ? -1 : 1);
    else if (event.key === 'ArrowLeft') next = index + (rtl ? 1 : -1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    else return;
    event.preventDefault();
    const wrapped = (next + options.length) % options.length;
    const option = options[wrapped];
    if (option) {
      onChange(option.value);
      refs.current[wrapped]?.focus();
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('relative grid auto-cols-fr grid-flow-col rounded-xl bg-muted p-1', className)}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              refs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative z-0 flex items-center justify-center gap-1.5 rounded-lg px-3 font-medium whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
              size === 'md' ? 'h-9 text-sm pointer-coarse:h-10' : 'h-8 text-[13px]',
              selected ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {selected ? (
              <m.span
                layoutId={layoutId}
                className="absolute inset-0 -z-10 rounded-lg bg-surface shadow-[0_1px_3px_oklch(0_0_0/0.12),0_1px_1px_oklch(0_0_0/0.06)] dark:bg-accent"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            ) : null}
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
