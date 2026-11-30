'use client';

import { NextIntlClientProvider } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import type { AppLocale } from '@/i18n/config';
import { getCachedMessages, loadMessages, type Messages } from '@/i18n/messages';

function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * Provides the full message catalog for the client-side app. Catalogs are loaded from a
 * per-locale chunk (precached by the service worker), so page HTML stays small and every
 * language works offline. Renders `fallback` until the catalog is ready (normally instant).
 */
export function AppIntlProvider({
  locale,
  children,
  fallback = null,
}: {
  locale: AppLocale;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const [state, setState] = useState<{ locale: AppLocale; messages: Messages } | null>(() => {
    const cached = getCachedMessages(locale);
    return cached ? { locale, messages: cached } : null;
  });
  const [timeZone] = useState(deviceTimeZone);

  useEffect(() => {
    let active = true;
    loadMessages(locale).then(
      (messages) => {
        if (active) setState({ locale, messages });
      },
      (error: unknown) => console.error('Failed to load messages', error),
    );
    return () => {
      active = false;
    };
  }, [locale]);

  if (!state || state.locale !== locale) return <>{fallback}</>;
  return (
    <NextIntlClientProvider locale={locale} messages={state.messages} timeZone={timeZone}>
      {children}
    </NextIntlClientProvider>
  );
}
