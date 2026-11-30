'use client';

import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps, PointerEvent } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-2 overflow-hidden whitespace-nowrap select-none',
    'rounded-xl text-sm font-semibold transition-[transform,background-color,box-shadow,opacity,filter] duration-200 ease-[var(--ease-spring)]',
    'active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
    'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[1.15em]",
    'platform-android:rounded-[0.875rem]',
  ],
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-[0_8px_20px_-8px_var(--primary)] hover:brightness-110',
        gradient:
          'bg-[linear-gradient(135deg,var(--primary),var(--primary-2))] text-white shadow-[0_10px_24px_-10px_var(--primary)] hover:brightness-110 dark:text-primary-foreground',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-accent',
        glass: 'glass text-foreground hover:bg-[var(--glass-bg-strong)]',
        outline: 'border border-border bg-transparent hover:bg-accent',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        destructive: 'bg-destructive text-destructive-foreground hover:brightness-110',
        'destructive-soft': 'bg-destructive/10 text-destructive hover:bg-destructive/15',
        link: 'h-auto px-0 text-primary underline-offset-4 hover:underline active:scale-100',
      },
      size: {
        sm: 'h-10 px-3.5 text-[13px] pointer-coarse:h-11',
        md: 'h-11 px-5',
        lg: 'h-13 rounded-2xl px-6 text-base',
        icon: 'size-11',
        'icon-sm': 'size-10 rounded-lg pointer-coarse:size-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
);

function addRipple(event: PointerEvent<HTMLElement>) {
  if (document.documentElement.dataset.platform !== 'android') return;
  const target = event.currentTarget;
  const rect = target.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height);
  const ink = document.createElement('span');
  ink.className = 'ripple-ink';
  ink.style.width = ink.style.height = `${size}px`;
  ink.style.left = `${event.clientX - rect.left - size / 2}px`;
  ink.style.top = `${event.clientY - rect.top - size / 2}px`;
  target.appendChild(ink);
  ink.addEventListener('animationend', () => ink.remove(), { once: true });
}

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  onPointerDown,
  type,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        addRipple(event);
        onPointerDown?.(event);
      }}
      {...(asChild ? {} : { type: type ?? 'button' })}
      {...props}
    />
  );
}
