import type { Metadata, Viewport } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { RootProviders } from '@/components/providers/root-providers';
import { StandaloneRedirect } from '@/components/pwa/standalone-redirect';
import { SITE, absoluteUrl } from '@/config/site';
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
  const title = t('title');
  const description = t('description');
  const url = absoluteUrl(`/${locale}`);
  const languages: Record<string, string> = {};
  for (const code of routing.locales) languages[code] = absoluteUrl(`/${code}`);

  return {
    metadataBase: new URL(SITE.url),
    title: { default: title, template: `%s · ${SITE.name}` },
    description,
    applicationName: SITE.name,
    authors: [{ name: SITE.author, url: SITE.linkedin }],
    creator: SITE.author,
    formatDetection: { telephone: false, address: false, email: false },
    appleWebApp: { capable: true, title: SITE.name, statusBarStyle: 'default' },
    alternates: {
      canonical: url,
      languages,
    },
    openGraph: {
      type: 'website',
      url,
      siteName: SITE.name,
      title,
      description,
      locale: LOCALE_META[locale]?.ogLocale ?? locale,
      images: [
        {
          url: absoluteUrl('/opengraph-image'),
          width: 1200,
          height: 630,
          alt: t('ogAlt'),
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [
        {
          url: absoluteUrl('/opengraph-image'),
          width: 1200,
          height: 630,
          alt: t('ogAlt'),
        },
      ],
    },
    robots: { index: true, follow: true },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const messages = await getMessages();
  const dir = LOCALE_META[locale].dir;
  const tMeta = await getTranslations({ locale, namespace: 'meta' });
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE.name,
    description: tMeta('description'),
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Any',
    url: SITE.url,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@type': 'Person', name: SITE.author, url: SITE.linkedin },
  };

  return (
    <html
      lang={locale}
      dir={dir}
      data-script={LOCALE_META[locale].script}
      data-locale={locale}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREPAINT_SCRIPT }} />
        {SITE.googleSiteVerification && (
          <meta name="google-site-verification" content={SITE.googleSiteVerification} />
        )}
      </head>
      <body className="min-h-dvh antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <NextIntlClientProvider messages={pickMessages(messages, SHELL_NAMESPACES)}>
          <RootProviders dir={dir}>
            <StandaloneRedirect />
            {children}
          </RootProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
