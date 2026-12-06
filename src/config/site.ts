/**
 * Single source of truth for site-wide configuration.
 *
 * Nothing else in the codebase may hardcode the domain, product name, author or social links.
 * Anything that needs an absolute URL (metadataBase, canonical, hreflang, sitemap, robots,
 * Open Graph, Twitter, JSON-LD, manifest) must call `absoluteUrl()`.
 *
 * Values are read with literal `process.env.NEXT_PUBLIC_*` accesses so Next.js can inline them
 * into client bundles. Validation (Zod) runs at build time from `next.config.ts` via
 * `src/config/site-schema.ts`, which keeps Zod out of this tiny module.
 */

export interface SiteConfig {
  readonly name: string;
  readonly tagline: string;
  /** Canonical origin, e.g. `https://dhannest.sritejam.com` (never a trailing slash). */
  readonly url: string;
  readonly author: string;
  readonly linkedin: string;
  readonly github: string;
  /** Google OAuth client id for the Drive backup; empty when the deployment has none. */
  readonly googleClientId: string;
  /**
   * Google Picker keys for live shared groups (friends grant access to the group file with the
   * Picker). Both empty = live groups are hidden; share links still work.
   */
  readonly googleApiKey: string;
  /** Numeric Google Cloud project number used by the Picker. */
  readonly googleAppId: string;
  /** Google Search Console verification token; empty string disables the meta tag. */
  readonly googleSiteVerification: string;
}

export interface SiteEnv {
  NEXT_PUBLIC_SITE_URL?: string | undefined;
  NEXT_PUBLIC_LINKEDIN_URL?: string | undefined;
  NEXT_PUBLIC_GITHUB_URL?: string | undefined;
  NEXT_PUBLIC_GSC_VERIFICATION?: string | undefined;
  /** Google OAuth 2.0 Web client ID for the Drive backup (empty disables Drive features). */
  NEXT_PUBLIC_GOOGLE_CLIENT_ID?: string | undefined;
  /** Google Picker API key and Cloud project number (live shared groups). */
  NEXT_PUBLIC_GOOGLE_API_KEY?: string | undefined;
  NEXT_PUBLIC_GOOGLE_APP_ID?: string | undefined;
}

export const DEFAULT_SITE_URL = 'https://dhannest.sritejam.com';
export const DEFAULT_LINKEDIN_URL = 'https://www.linkedin.com/in/sritejamuthangi';
export const DEFAULT_GITHUB_URL = 'https://github.com/sritejamuthangi/dhannest';
export const DEFAULT_GOOGLE_CLIENT_ID = '';

/** Removes every trailing slash (`https://a.com///` → `https://a.com`). */
export function stripTrailingSlashes(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** Builds a normalized site config from an env-like object. Pure; used by tests and SITE. */
export function createSiteConfig(env: SiteEnv): SiteConfig {
  return {
    name: 'DhanNest',
    tagline: 'Free offline money manager. Your data stays on your device.',
    url: stripTrailingSlashes(nonEmpty(env.NEXT_PUBLIC_SITE_URL) ?? DEFAULT_SITE_URL),
    author: 'Sri Teja Muthangi',
    linkedin: stripTrailingSlashes(nonEmpty(env.NEXT_PUBLIC_LINKEDIN_URL) ?? DEFAULT_LINKEDIN_URL),
    github: stripTrailingSlashes(nonEmpty(env.NEXT_PUBLIC_GITHUB_URL) ?? DEFAULT_GITHUB_URL),
    googleClientId: nonEmpty(env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) ?? DEFAULT_GOOGLE_CLIENT_ID,
    googleApiKey: nonEmpty(env.NEXT_PUBLIC_GOOGLE_API_KEY) ?? '',
    googleAppId: nonEmpty(env.NEXT_PUBLIC_GOOGLE_APP_ID) ?? '',
    googleSiteVerification: nonEmpty(env.NEXT_PUBLIC_GSC_VERIFICATION) ?? '',
  };
}

export const SITE: SiteConfig = createSiteConfig({
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_LINKEDIN_URL: process.env.NEXT_PUBLIC_LINKEDIN_URL,
  NEXT_PUBLIC_GITHUB_URL: process.env.NEXT_PUBLIC_GITHUB_URL,
  NEXT_PUBLIC_GSC_VERIFICATION: process.env.NEXT_PUBLIC_GSC_VERIFICATION,
  NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
  NEXT_PUBLIC_GOOGLE_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_API_KEY,
  NEXT_PUBLIC_GOOGLE_APP_ID: process.env.NEXT_PUBLIC_GOOGLE_APP_ID,
});

/**
 * Creates an `absoluteUrl` function bound to a specific origin. Exposed for tests; app code
 * should use the `absoluteUrl` export below.
 */
export function createAbsoluteUrl(siteUrl: string) {
  const origin = stripTrailingSlashes(siteUrl);
  return function absolute(path = '/', locale?: string): string {
    const raw = path.trim() === '' ? '/' : path.trim();
    const normalized = raw.startsWith('/') ? raw : `/${raw}`;
    // Split off query/hash so locale prefixing only touches the pathname.
    const match = /^([^?#]*)(.*)$/.exec(normalized);
    const pathname = match?.[1] ?? '/';
    const suffix = match?.[2] ?? '';
    const localized = locale ? `/${locale}${pathname === '/' ? '' : pathname}` : pathname;
    return `${origin}${localized}${suffix}`;
  };
}

/**
 * Absolute URL for a path on the canonical site.
 *
 * absoluteUrl()               → https://dhannest.sritejam.com/
 * absoluteUrl('/', 'en')      → https://dhannest.sritejam.com/en
 * absoluteUrl('/about', 'te') → https://dhannest.sritejam.com/te/about
 */
export const absoluteUrl = createAbsoluteUrl(SITE.url);

/** GitHub "new issue" URL derived from SITE.github. */
export function githubNewIssueUrl(params?: { title?: string; body?: string; labels?: string }) {
  const url = new URL(`${SITE.github}/issues/new`);
  if (params?.title) url.searchParams.set('title', params.title);
  if (params?.body) url.searchParams.set('body', params.body);
  if (params?.labels) url.searchParams.set('labels', params.labels);
  return url.toString();
}
