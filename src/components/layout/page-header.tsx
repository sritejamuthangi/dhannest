'use client';

import { ChevronLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/**
 * iOS-style large title. On phones a compact glass bar fades in once the large title scrolls
 * away; on larger screens it is a regular page heading with actions.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  backHref,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  backHref?: string;
  className?: string;
}) {
  const t = useTranslations('common');
  const sentinel = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setCompact(!entry?.isIntersecting), {
      rootMargin: '-56px 0px 0px 0px',
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        aria-hidden={!compact}
        className={cn(
          'fixed inset-x-0 top-0 z-30 flex h-[calc(48px+env(safe-area-inset-top))] items-end justify-center border-x-0 border-t-0 glass-strong px-14 pt-safe pb-3 text-[15px] font-semibold transition-opacity duration-200 md:hidden',
          compact ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <span className="truncate">{title}</span>
      </div>
      <header
        className={cn(
          'flex flex-wrap items-end justify-between gap-3 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4 md:pt-8',
          className,
        )}
      >
        <div className="min-w-0">
          {backHref ? (
            <Link
              href={backHref}
              className="-ms-2 mb-1 inline-flex h-9 items-center gap-0.5 rounded-lg pe-2 text-[15px] font-medium text-primary hover:bg-accent"
            >
              <ChevronLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
              {t('back')}
            </Link>
          ) : null}
          <h1 className="text-[32px] leading-tight font-bold tracking-tight text-balance md:text-[28px]">
            {title}
          </h1>
          {subtitle ? <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div> : null}
          <div ref={sentinel} aria-hidden="true" />
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>
    </>
  );
}
