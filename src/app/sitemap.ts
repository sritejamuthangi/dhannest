import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { absoluteUrl } from '@/config/site';

/** Localized landing pages for every supported locale (the app shells are not indexable). */
export default function sitemap(): MetadataRoute.Sitemap {
  return routing.locales.map((locale) => ({
    url: absoluteUrl(`/${locale}`),
    changeFrequency: 'monthly',
    priority: 0.8,
  }));
}
