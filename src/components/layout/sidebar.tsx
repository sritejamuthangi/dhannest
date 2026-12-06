'use client';

import { PanelLeftClose, PanelLeftOpen, Plus, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Wordmark, LogoMark } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/display';
import { Tooltip } from '@/components/ui/overlays';
import { SITE } from '@/config/site';
import { Link, usePathname } from '@/i18n/navigation';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils';
import { isActive, NAV_ITEMS } from './nav';
import { OfflinePill } from './offline-pill';
import { LanguageMenu, ThemeMenu } from './preference-menus';

/** Label visibility per collapse mode: auto = icons on tablets, labels on laptops. */
export function sidebarLabelClass(collapsed: boolean | null): string {
  if (collapsed === null) return 'hidden lg:inline';
  return collapsed ? 'hidden' : 'inline';
}

export function Sidebar({
  onThemeChange,
  onLocaleChange,
}: {
  onThemeChange?: (theme: 'light' | 'dark' | 'system') => void;
  onLocaleChange?: Parameters<typeof LanguageMenu>[0]['onChange'];
}) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const setCollapsed = useUiStore((state) => state.setSidebarCollapsed);
  const openEntry = useUiStore((state) => state.openEntry);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const label = sidebarLabelClass(collapsed);
  const activeIndex = NAV_ITEMS.findIndex((item) => isActive(pathname, item.href));
  const isCollapsedNow = () =>
    collapsed === null ? !window.matchMedia('(min-width: 1024px)').matches : collapsed;

  return (
    <aside
      aria-label={t('mainNavigation')}
      className="fixed inset-y-3 start-3 z-30 hidden w-[calc(var(--sidebar-w)-12px)] flex-col overflow-hidden rounded-3xl glass py-4 transition-[width] duration-300 ease-[var(--ease-spring)] md:flex"
    >
      <div className="flex items-center justify-between gap-2 px-4 pb-4">
        <Link
          href="/app"
          className="rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
          aria-label={SITE.name}
        >
          <span className={label}>
            <Wordmark />
          </span>
          <span className={cn(collapsed === null ? 'lg:hidden' : collapsed ? '' : 'hidden')}>
            <LogoMark className="size-9" />
          </span>
        </Link>
      </div>

      <div className="grid gap-2 px-3">
        <Button
          variant="gradient"
          className="w-full justify-center"
          onClick={() => openEntry({})}
          aria-label={t('quickAdd')}
          data-tour="add"
        >
          <Plus className="size-5" />
          <span className={label}>{t('quickAdd')}</span>
        </Button>
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex h-10 items-center gap-2 rounded-xl border border-border/70 bg-surface/50 px-3 text-sm text-muted-foreground transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
          aria-label={t('commandPalette')}
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className={cn('flex-1 text-start', label)}>{t('commandPalette')}</span>
          <span className={label}>
            <Kbd>⌘K</Kbd>
          </span>
        </button>
      </div>

      <nav
        className="mt-4 flex-1 overflow-y-auto px-3"
        data-testid="sidebar-nav"
        data-active-index={activeIndex}
      >
        <ul className="grid gap-1">
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            const link = (
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                data-tour={`nav-${item.key}`}
                className={cn(
                  'group relative isolate flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                  active
                    ? 'text-primary'
                    : 'text-foreground/80 hover:bg-accent hover:text-foreground',
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    data-testid="nav-pill"
                    className="pointer-events-none absolute inset-0 -z-10 rounded-xl bg-primary-soft shadow-[inset_0_1px_0_oklch(1_0_0/0.18)]"
                    style={{ viewTransitionName: 'nav-active' }}
                  />
                ) : null}
                <item.icon className="size-5 shrink-0" aria-hidden="true" />
                <span className={cn('truncate', label)}>{t(item.key)}</span>
              </Link>
            );
            return (
              <li key={item.key}>
                {collapsed === false ? (
                  link
                ) : (
                  <Tooltip content={t(item.key)} side="right">
                    {link}
                  </Tooltip>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="grid gap-2 px-3 pt-2">
        <OfflinePill className="mx-auto" />
        <div
          className={cn(
            'flex items-center gap-1',
            collapsed === false ? 'justify-between' : 'flex-col lg:flex-row lg:justify-between',
            collapsed === true && 'lg:flex-col',
          )}
        >
          <LanguageMenu compact onChange={onLocaleChange} />
          <ThemeMenu onChange={onThemeChange} />
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed === true ? t('expandSidebar') : t('collapseSidebar')}
            onClick={() => setCollapsed(!isCollapsedNow())}
          >
            {collapsed === true ? (
              <PanelLeftOpen className="rtl:rotate-180" />
            ) : (
              <PanelLeftClose className="rtl:rotate-180" />
            )}
          </Button>
        </div>
      </div>
    </aside>
  );
}
