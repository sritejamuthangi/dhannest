'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { isActive, TAB_ITEMS } from './nav';

/** Phone navigation keeps money management and shared expenses one tap away. */
export function BottomTabBar() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const activeIndex = TAB_ITEMS.findIndex((item) => isActive(pathname, item.href));

  return (
    <nav
      aria-label={t('mainNavigation')}
      data-testid="tab-bar"
      data-active-index={activeIndex}
      className="fixed inset-x-0 bottom-0 z-40 rounded-none border-x-0 border-b-0 glass-strong pb-[max(env(safe-area-inset-bottom),0.375rem)] md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5 items-end px-1 pt-1">
        {TAB_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                data-tour={`nav-${item.key}`}
                className={cn(
                  'relative isolate flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10.5px] font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                  active ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    data-testid="tab-pill"
                    className="pointer-events-none absolute inset-1 -z-10 rounded-xl bg-primary-soft shadow-[inset_0_1px_0_oklch(1_0_0/0.18)]"
                    style={{ viewTransitionName: 'tab-active' }}
                  />
                ) : null}
                <item.icon
                  className={cn('size-6 transition-transform', active && 'scale-105')}
                  strokeWidth={active ? 2.3 : 1.9}
                  aria-hidden="true"
                />
                <span className="max-w-full truncate">{t(item.key)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
