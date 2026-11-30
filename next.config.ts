import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { SITE } from './src/config/site';
import { assertValidSiteConfig } from './src/config/site-schema';
import { securityHeaders } from './src/config/security';

// Fail the build early with a readable message if SITE (NEXT_PUBLIC_* env) is invalid.
assertValidSiteConfig(SITE);

const isDev = process.env.NODE_ENV === 'development';

/** The app version shown in Settings, diagnostics and backups comes from package.json. */
const { version: appVersion } = JSON.parse(
  readFileSync(join(process.cwd(), 'package.json'), 'utf8'),
) as { version: string };

type RedirectList = NonNullable<Awaited<ReturnType<NonNullable<NextConfig['redirects']>>>>;

/** Optional: 301-redirect an old domain (e.g. after a rename) to SITE.url. */
function oldDomainRedirects(): RedirectList {
  const raw = process.env.OLD_SITE_URL?.trim();
  if (!raw) return [];
  let oldHost: string;
  try {
    oldHost = new URL(raw).host;
  } catch {
    throw new Error(`[DhanNest] OLD_SITE_URL is not a valid URL: ${raw}`);
  }
  if (oldHost === new URL(SITE.url).host) return [];
  return [
    {
      source: '/:path*',
      has: [{ type: 'host', value: oldHost }],
      destination: `${SITE.url}/:path*`,
      statusCode: 301,
    },
  ];
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    globalNotFound: true,
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders({ isDev }) },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
  async redirects() {
    return oldDomainRedirects();
  },
};

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

export default withNextIntl(nextConfig);
