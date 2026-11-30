'use client';

import { useRef, type ComponentProps, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';

const MAX_TILT = 5;

function tiltAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  const root = document.documentElement;
  if (root.dataset.motion === 'reduced' || root.dataset.perf === 'low') return false;
  if (
    root.dataset.motion !== 'full' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/** Card with a subtle 3D tilt and light sheen on hover (pointer devices only). */
export function TiltCard({
  className,
  children,
  onPointerMove,
  onPointerLeave,
  ...props
}: ComponentProps<'div'>) {
  const ref = useRef<HTMLDivElement>(null);

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    onPointerMove?.(event);
    const node = ref.current;
    if (!node || event.pointerType !== 'mouse' || !tiltAllowed()) return;
    const rect = node.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    node.style.transform = `perspective(900px) rotateX(${(-y * MAX_TILT).toFixed(2)}deg) rotateY(${(x * MAX_TILT).toFixed(2)}deg) translateZ(0)`;
    node.style.setProperty('--sheen-x', `${(x + 0.5) * 100}%`);
    node.style.setProperty('--sheen-y', `${(y + 0.5) * 100}%`);
  }

  function handleLeave(event: PointerEvent<HTMLDivElement>) {
    onPointerLeave?.(event);
    if (ref.current) ref.current.style.transform = '';
  }

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={cn(
        'group/tilt relative rounded-3xl glass transition-transform duration-300 ease-[var(--ease-spring)] will-change-transform',
        "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:opacity-0 after:transition-opacity after:content-['']",
        'after:bg-[radial-gradient(28rem_circle_at_var(--sheen-x,50%)_var(--sheen-y,0%),oklch(1_0_0/0.16),transparent_45%)] hover:after:opacity-100',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
