'use client';

import { useEffect } from 'react';
import { addMonthsToKey, monthKey, todayIsoDate } from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { useFormat } from '@/hooks/use-format';
import { useServices } from '@/hooks/use-live-query';

const LAST_RUN_KEY = 'dhannest:monthly-statements';

/**
 * After a month ends, keep one statement for it (up to the last 12 completed months). Runs once
 * per month per device, skips empty months and never recreates a statement the user deleted.
 */
export function MonthlyStatements() {
  const { settings } = useAppData();
  const services = useServices();
  const format = useFormat();

  useEffect(() => {
    if (!settings.onboardingCompleted) return;
    const current = monthKey(todayIsoDate());
    try {
      if (localStorage.getItem(LAST_RUN_KEY) === current) return;
      localStorage.setItem(LAST_RUN_KEY, current);
    } catch {
      /* private mode: the service still deduplicates, so at worst it runs again */
    }
    const months = Array.from({ length: 12 }, (_, index) => {
      const month = addMonthsToKey(current, -(index + 1));
      return { month, title: format.month(month) };
    });
    void services.statements
      .createMonthly({
        months,
        currency: settings.primaryCurrency,
        mode: settings.reportsMode,
      })
      .catch(() => {
        // Retry on the next launch: the month marker must not hide a failed write.
        try {
          localStorage.removeItem(LAST_RUN_KEY);
        } catch {
          /* ignore */
        }
      });
  }, [
    settings.onboardingCompleted,
    settings.primaryCurrency,
    settings.reportsMode,
    services,
    format,
  ]);

  return null;
}
