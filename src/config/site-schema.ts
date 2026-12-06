import { z } from 'zod';
import type { SiteConfig } from './site';

const httpUrl = (label: string) =>
  z
    .string()
    .trim()
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
      } catch {
        return false;
      }
    }, `${label} must be an absolute http(s) URL`)
    .refine((value) => !/[<>\s]/.test(value), `${label} still contains a placeholder or spaces`);

/** Zod schema for SITE. Runs at build time (next.config.ts) and in unit tests. */
export const siteConfigSchema = z.object({
  name: z.string().trim().min(1, 'name is required'),
  tagline: z.string().trim().min(1, 'tagline is required'),
  url: httpUrl('NEXT_PUBLIC_SITE_URL')
    .refine((value) => !value.endsWith('/'), 'NEXT_PUBLIC_SITE_URL must not end with a slash')
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.pathname === '/' && !url.search && !url.hash;
      } catch {
        return false;
      }
    }, 'NEXT_PUBLIC_SITE_URL must be an origin such as https://example.com (no path, query or hash)'),
  author: z.string().trim().min(1, 'author is required'),
  linkedin: httpUrl('NEXT_PUBLIC_LINKEDIN_URL'),
  github: httpUrl('NEXT_PUBLIC_GITHUB_URL'),
  googleSiteVerification: z
    .string()
    .regex(/^[\w-]*$/, 'NEXT_PUBLIC_GSC_VERIFICATION may only contain letters, digits, _ and -'),
  googleClientId: z.string().optional(),
  googleApiKey: z
    .string()
    .regex(/^[\w-]*$/, 'NEXT_PUBLIC_GOOGLE_API_KEY may only contain letters, digits, _ and -'),
  googleAppId: z
    .string()
    .regex(/^\d*$/, 'NEXT_PUBLIC_GOOGLE_APP_ID must be the numeric Google Cloud project number'),
});

export type SiteValidationResult = { ok: true } | { ok: false; message: string };

export function validateSiteConfig(site: SiteConfig): SiteValidationResult {
  const parsed = siteConfigSchema.safeParse(site);
  if (parsed.success) return { ok: true };
  const message = parsed.error.issues
    .map((issue) => `  • ${issue.path.join('.') || 'site'}: ${issue.message}`)
    .join('\n');
  return { ok: false, message };
}

/** Throws a readable error (fails `next build`) when SITE is invalid. */
export function assertValidSiteConfig(site: SiteConfig): void {
  const result = validateSiteConfig(site);
  if (!result.ok) {
    throw new Error(
      `\n[DhanNest] Invalid site configuration (src/config/site.ts):\n${result.message}\n` +
        'Fix the NEXT_PUBLIC_* environment variables (see .env.example) and rebuild.\n',
    );
  }
}
