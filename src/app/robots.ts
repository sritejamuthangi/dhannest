import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { absoluteUrl } from '@/config/site';

/**
 * robots.txt — allow all public pages, keep the client-side app shells out of the index.
 * The sitemap lists the localized landing pages.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: routing.locales.flatMap((locale) => [`/${locale}/app`, `/${locale}/app/`]),
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
