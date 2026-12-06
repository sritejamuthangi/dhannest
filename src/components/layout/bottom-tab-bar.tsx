'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils';
import { isActive, TAB_ITEMS } from './nav';

/** Phone navigation: Home, Transactions, Add, People, More (safe-area aware). */
export function BottomTabBar() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const openEntry = useUiStore((state) => state.openEntry);
  const activeIndex = TAB_ITEMS.findIndex(
    (item) => item !== 'add' && isActive(pathname, item.href),
  );

  return (
    <nav
      aria-label={t('mainNavigation')}
      data-testid="tab-bar"
      data-active-index={activeIndex}
      className="fixed inset-x-0 bottom-0 z-40 rounded-none border-x-0 border-b-0 glass-strong pb-[max(env(safe-area-inset-bottom),0.375rem)] md:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5 items-end px-1 pt-1">
        {TAB_ITEMS.map((item) => {
          if (item === 'add') {
            return (
              <li key="add" className="flex justify-center">
                <button
                  type="button"
                  onClick={() => openEntry({})}
                  aria-label={t('quickAdd')}
                  data-tour="add"
                  className={cn(
                    'relative -mt-5 mb-1 grid size-14 place-items-center overflow-hidden rounded-full text-white transition-transform duration-200 ease-[var(--ease-spring)] active:scale-90',
                    'bg-[linear-gradient(135deg,var(--primary),var(--primary-2))] shadow-[0_10px_24px_-8px_var(--primary),inset_0_1px_0_oklch(1_0_0/0.35)]',
                    'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                    'platform-android:rounded-2xl',
                  )}
                >
                  <Plus className="size-7" strokeWidth={2.5} aria-hidden="true" />
                </button>
              </li>
            );
          }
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
