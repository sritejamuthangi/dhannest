'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useEffect, type ReactNode } from 'react';
import { AppDataProvider, useAppData } from '@/components/providers/app-data';
import { FastEntrySheet } from '@/features/entry/fast-entry-sheet';
import { OnboardingOverlay } from '@/features/onboarding/onboarding-overlay';
import { SharedRecordOverlay } from '@/features/people/shared-record-overlay';
import { ReminderRunner } from '@/features/reminders/reminder-runner';
import { RetentionRunner } from '@/features/settings/retention-runner';
import { SharedLinkOverlay } from '@/features/sharing/shared-link-overlay';
import { MonthlyStatements } from '@/features/statements/monthly-statements';
import { GuidedTour, TourGate } from '@/features/tour/guided-tour';
import { useHotkeys } from '@/hooks/use-hotkeys';
import { useServices } from '@/hooks/use-live-query';
import type { AppLocale } from '@/i18n/config';
import { useRouter } from '@/i18n/navigation';
import { useUiStore } from '@/lib/stores/ui';
import { cn } from '@/lib/utils';
import { AppSkeleton } from './app-skeleton';
import { BottomTabBar } from './bottom-tab-bar';
import { CommandPalette } from './command-palette';
import { rememberLocale } from './preference-menus';
import { Sidebar } from './sidebar';
import { QuickAddButton } from './quick-add-button';

const PERSIST_CHECK_KEY = 'dhannest:persist-checked';

/** Keeps device preferences (stored in IndexedDB settings) applied to the document. */
function PreferenceSync() {
  const { settings } = useAppData();
  const services = useServices();
  const locale = useLocale() as AppLocale;
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = settings.accent;
    if (settings.motion === 'system') delete root.dataset.motion;
    else root.dataset.motion = settings.motion;
    try {
      localStorage.setItem('dhannest:accent', settings.accent);
      localStorage.setItem('dhannest:motion', settings.motion);
    } catch {
      /* ignore */
    }
  }, [settings.accent, settings.motion]);

  useEffect(() => {
    if (theme && theme !== settings.theme && settings.updatedAt !== settings.createdAt)
      setTheme(settings.theme);
    // Only react to stored-setting changes (e.g. restore from backup).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.theme]);

  useEffect(() => {
    rememberLocale(locale);
    if (settings.locale !== locale) void services.settings.update({ locale });
  }, [locale, settings.locale, services]);

  return null;
}

/** Ask the browser to keep IndexedDB data (at most once a day; silent on most browsers). */
function StoragePersistence() {
  const services = useServices();
  const { settings } = useAppData();
  useEffect(() => {
    if (!settings.onboardingCompleted) return;
    const last = Number(localStorage.getItem(PERSIST_CHECK_KEY) ?? 0);
    if (Date.now() - last < 86_400_000) return;
    localStorage.setItem(PERSIST_CHECK_KEY, String(Date.now()));
    void services.storage.isPersisted().then((persisted) => {
      if (persisted === false) void services.storage.requestPersistence();
    });
  }, [services, settings.onboardingCompleted]);
  return null;
}

function ShellChrome({ children }: { children: ReactNode }) {
  const t = useTranslations('nav');
  const router = useRouter();
  const services = useServices();
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const openEntry = useUiStore((state) => state.openEntry);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const requestSearchFocus = useUiStore((state) => state.requestSearchFocus);

  useHotkeys([
    {
      combo: 'mod+k',
      handler: () => setPaletteOpen(!useUiStore.getState().paletteOpen),
      allowInInputs: true,
    },
    { combo: 'n', handler: () => openEntry({}) },
    {
      combo: '/',
      handler: () => {
        router.push('/app/transactions');
        requestSearchFocus();
      },
    },
  ]);

  const widthClass =
    collapsed === null
      ? 'md:[--sidebar-w:88px] lg:[--sidebar-w:268px]'
      : collapsed
        ? 'md:[--sidebar-w:88px]'
        : 'md:[--sidebar-w:268px]';

  return (
    <div className={cn('min-h-dvh [--sidebar-w:0px]', widthClass)}>
      <a
        href="#main"
        className="sr-only z-[60] rounded-xl bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
      >
        {t('skipToContent')}
      </a>
      <div className="app-backdrop" />
      <Sidebar
        onThemeChange={(theme) => void services.settings.update({ theme })}
        onLocaleChange={(locale) => void services.settings.update({ locale })}
      />
      <div className="transition-[padding] duration-300 ease-[var(--ease-spring)] md:ps-[var(--sidebar-w)]">
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl min-w-0 px-4 pb-[calc(10rem+env(safe-area-inset-bottom))] outline-none md:px-6 md:pb-28 lg:px-8"
        >
          {children}
        </main>
      </div>
      <BottomTabBar />
      <CommandPalette />
      <FastEntrySheet />
      <SharedRecordOverlay />
      <SharedLinkOverlay />
      <QuickAddButton />
      <OnboardingGate />
      <GuidedTour />
      <TourGate />
      <ReminderRunner />
      <MonthlyStatements />
      <RetentionRunner />
      <PreferenceSync />
      <StoragePersistence />
    </div>
  );
}

function OnboardingGate() {
  const { settings } = useAppData();
  return settings.onboardingCompleted ? null : <OnboardingOverlay />;
}

/** Client-side app frame: data providers, navigation, global shortcuts and dialogs. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <AppDataProvider fallback={<AppSkeleton />}>
      <ShellChrome>{children}</ShellChrome>
    </AppDataProvider>
  );
}
