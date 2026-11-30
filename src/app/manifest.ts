import type { MetadataRoute } from 'next';
import { getTranslations } from 'next-intl/server';
import { SITE } from '@/config/site';
import { DEFAULT_LOCALE } from '@/i18n/config';

/**
 * Web app manifest. `start_url` is `/`: online, the proxy redirects to the user's language;
 * offline, the service worker serves the launcher, which opens the last used language.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: 'meta' });
  const tNav = await getTranslations({ locale: DEFAULT_LOCALE, namespace: 'nav' });
  return {
    id: '/',
    name: SITE.name,
    short_name: SITE.name,
    description: t('appDescription'),
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#f3f3f9',
    theme_color: '#f3f3f9',
    categories: ['finance', 'productivity', 'utilities'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
    shortcuts: [
      { name: tNav('transactions'), url: '/app/transactions' },
      { name: tNav('people'), url: '/app/people' },
      { name: tNav('reports'), url: '/app/reports' },
    ],
  };
}
