'use client';

import { BellRing } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { useAppData } from '@/components/providers/app-data';
import { dueReminderSlot, reminderKey } from '@/core/services/reminders';
import { useHydrated } from '@/hooks/use-media';
import { readReminderState, writeReminderConfig, writeReminderState } from '@/lib/reminder-channel';
import { useReminderStore } from '@/lib/stores/reminders';
import { useUiStore } from '@/lib/stores/ui';
import { syncPeriodicReminders } from './periodic-sync';

const CHECK_MS = 30_000;
const CHECK_THROTTLE_MS = 15_000;

/**
 * Runs on every app page. Mirrors reminder settings for the service worker and shows one in-app
 * reminder per slot and day while the app is open. It never writes financial data anywhere.
 */
export function ReminderRunner() {
  const hydrated = useHydrated();
  const enabled = useReminderStore((state) => state.enabled);
  const times = useReminderStore((state) => state.times);
  const locale = useLocale();
  const t = useTranslations('reminders');
  const openEntry = useUiStore((state) => state.openEntry);
  const { settings } = useAppData();

  useEffect(() => {
    if (!hydrated) return;
    void writeReminderConfig({
      enabled,
      times,
      locale,
      url: `/${locale}/app`,
      labels: {
        morning: { title: t('slots.morning.title'), body: t('slots.morning.body') },
        afternoon: { title: t('slots.afternoon.title'), body: t('slots.afternoon.body') },
        night: { title: t('slots.night.title'), body: t('slots.night.body') },
      },
    });
    void syncPeriodicReminders(enabled);
  }, [hydrated, enabled, times, locale, t]);

  useEffect(() => {
    if (!hydrated || !enabled || !settings.onboardingCompleted) return;
    let cancelled = false;
    let lastCheck = 0;

    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const now = new Date();
      if (now.getTime() - lastCheck < CHECK_THROTTLE_MS) return;
      lastCheck = now.getTime();
      const slot = dueReminderSlot(now, times);
      if (!slot) return;
      const key = reminderKey(now, slot);
      const state = await readReminderState();
      if (cancelled || state.lastNotified === key) return;
      await writeReminderState({ lastNotified: key });
      if (cancelled) return;
      toast(t(`slots.${slot}.title`), {
        description: t(`slots.${slot}.body`),
        icon: <BellRing className="size-4" aria-hidden="true" />,
        duration: 12_000,
        action: {
          label: t('addTransaction'),
          onClick: () => openEntry({}),
        },
      });
    };

    void check();
    const timer = window.setInterval(() => void check(), CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [hydrated, enabled, times, t, openEntry, settings.onboardingCompleted]);

  return null;
}
