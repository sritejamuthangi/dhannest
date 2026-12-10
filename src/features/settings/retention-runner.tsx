'use client';

import { useEffect } from 'react';
import { todayIsoDate } from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { useServices } from '@/hooks/use-live-query';

const LAST_PURGE_KEY = 'dhannest:trash-purged';

/**
 * At most once a day, permanently removes tombstones older than the retention window. The
 * adapter keeps anything a live record still references, so history never breaks.
 */
export function RetentionRunner() {
  const { settings } = useAppData();
  const services = useServices();

  useEffect(() => {
    if (!settings.onboardingCompleted) return;
    const today = todayIsoDate();
    try {
      if (localStorage.getItem(LAST_PURGE_KEY) === today) return;
      localStorage.setItem(LAST_PURGE_KEY, today);
    } catch {
      /* private mode: skip the daily marker, the purge is idempotent */
    }
    void services.trash.purgeExpired().catch(() => {
      try {
        localStorage.removeItem(LAST_PURGE_KEY);
      } catch {
        /* ignore */
      }
    });
  }, [settings.onboardingCompleted, services]);

  return null;
}
