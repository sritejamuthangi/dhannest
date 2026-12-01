import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { AppSkeleton } from '@/components/layout/app-skeleton';
import { AppIntlProvider } from '@/components/providers/app-intl-provider';
import { routing } from '@/i18n/routing';

export async function generateMetadata({
  params,
}: LayoutProps<'/[locale]/app'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'meta' });
  return {
    title: t('appTitle'),
    description: t('appDescription'),
    // Private, client-rendered UI over local data: keep it out of search results.
    robots: { index: false, follow: true },
    // No canonical/hreflang inheritance from the localized landing layout.
    alternates: null,
  };
}

export default async function AppLayout({ children, params }: LayoutProps<'/[locale]/app'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  return (
    <AppIntlProvider locale={locale} fallback={<AppSkeleton />}>
      <AppShell>{children}</AppShell>
    </AppIntlProvider>
  );
}
