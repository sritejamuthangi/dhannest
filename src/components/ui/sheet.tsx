'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dialog as DialogPrimitive, VisuallyHidden } from 'radix-ui';
import {
  createContext,
  useContext,
  useRef,
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';

const SheetContext = createContext<{ close: () => void }>({ close: () => {} });

/**
 * Responsive modal: an iOS-style bottom sheet with drag-to-dismiss on phones, a centered
 * glass dialog from `sm` up. Purely CSS-driven, so there is no layout flash on hydration.
 */
export function Sheet({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <SheetContext.Provider value={{ close: () => onOpenChange(false) }}>
        {children}
      </SheetContext.Provider>
    </DialogPrimitive.Root>
  );
}

export const SheetTrigger = DialogPrimitive.Trigger;

export function SheetContent({
  title,
  description,
  hideHeader = false,
  size = 'md',
  className,
  bodyClassName,
  footer,
  children,
  ...props
}: Omit<ComponentProps<typeof DialogPrimitive.Content>, 'title'> & {
  title: ReactNode;
  description?: ReactNode;
  hideHeader?: boolean;
  size?: 'md' | 'lg' | 'xl';
  bodyClassName?: string;
  footer?: ReactNode;
}) {
  const t = useTranslations('a11y');
  const { close } = useContext(SheetContext);
  const contentRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; startTime: number; dy: number } | null>(null);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (window.innerWidth >= 640 || event.button !== 0) return;
    drag.current = { startY: event.clientY, startTime: performance.now(), dy: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    const node = contentRef.current;
    if (!state || !node) return;
    state.dy = Math.max(0, event.clientY - state.startY);
    node.style.transition = 'none';
    node.style.transform = `translateY(${state.dy}px)`;
  }

  function onPointerUp() {
    const state = drag.current;
    const node = contentRef.current;
    drag.current = null;
    if (!state || !node) return;
    const velocity = state.dy / Math.max(1, performance.now() - state.startTime);
    node.style.transition = 'transform 220ms cubic-bezier(0.32, 0.72, 0, 1)';
    if (state.dy > 110 || (state.dy > 30 && velocity > 0.55)) {
      node.style.transform = 'translateY(100%)';
      window.setTimeout(() => {
        node.style.animation = 'none';
        close();
      }, 200);
    } else {
      node.style.transform = '';
    }
  }

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        ref={contentRef}
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 flex max-h-[94dvh] flex-col rounded-t-[28px] glass-strong pb-safe depth-float outline-none',
          'duration-300 ease-[var(--ease-spring)] data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom',
          'sm:inset-x-auto sm:start-1/2 sm:top-1/2 sm:bottom-auto sm:max-h-[88dvh] sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:pb-0 rtl:sm:translate-x-1/2',
          'sm:data-[state=closed]:zoom-out-95 sm:data-[state=closed]:slide-out-to-bottom-4 sm:data-[state=open]:zoom-in-95 sm:data-[state=open]:slide-in-from-bottom-4',
          size === 'md' && 'sm:max-w-lg',
          size === 'lg' && 'sm:max-w-2xl',
          size === 'xl' && 'sm:max-w-4xl',
          className,
        )}
        {...props}
      >
        <div
          className="shrink-0 touch-none px-5 pt-2.5 sm:pt-5"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-muted-foreground/30 sm:hidden"
          />
          {hideHeader ? (
            <VisuallyHidden.Root>
              <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description>{description}</DialogPrimitive.Description>
              ) : null}
            </VisuallyHidden.Root>
          ) : (
            <div className="flex items-start gap-3 pb-3">
              <div className="min-w-0 flex-1">
                <DialogPrimitive.Title className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
                  {title}
                </DialogPrimitive.Title>
                {description ? (
                  <DialogPrimitive.Description className="mt-0.5 text-sm [overflow-wrap:anywhere] text-muted-foreground">
                    {description}
                  </DialogPrimitive.Description>
                ) : null}
              </div>
              <DialogPrimitive.Close
                className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
                aria-label={t('closeDialog')}
              >
                <X className="size-5" />
              </DialogPrimitive.Close>
            </div>
          )}
        </div>
        <div
          className={cn(
            'min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 [overflow-wrap:anywhere]',
            bodyClassName,
          )}
        >
          {children}
        </div>
        {footer ? (
          <div className="shrink-0 border-t border-border/60 px-5 py-3">{footer}</div>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const SheetClose = DialogPrimitive.Close;
