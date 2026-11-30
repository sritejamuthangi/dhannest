import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { RootProviders } from '@/components/providers/root-providers';
import { SITE } from '@/config/site';
import { LOCALE_META } from '@/i18n/config';
import { pickMessages, SHELL_NAMESPACES } from '@/i18n/messages';
import { routing } from '@/i18n/routing';
import { PREPAINT_SCRIPT } from '@/lib/platform';
import '../globals.css';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f3f9' },
    { media: '(prefers-color-scheme: dark)', color: '#101018' },
  ],
};

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'meta' });
  return {
    metadataBase: new URL(SITE.url),
    title: { default: t('title'), template: `%s · ${SITE.name}` },
    description: t('description'),
    applicationName: SITE.name,
    authors: [{ name: SITE.author, url: SITE.linkedin }],
    creator: SITE.author,
    formatDetection: { telephone: false, address: false, email: false },
    appleWebApp: { capable: true, title: SITE.name, statusBarStyle: 'default' },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const messages = await getMessages();
  const dir = LOCALE_META[locale].dir;

  return (
    <html lang={locale} dir={dir} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREPAINT_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <NextIntlClientProvider messages={pickMessages(messages, SHELL_NAMESPACES)}>
          <RootProviders dir={dir}>{children}</RootProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
