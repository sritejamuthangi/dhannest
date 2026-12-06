import { describe, expect, it } from 'vitest';
import {
  createAbsoluteUrl,
  createSiteConfig,
  DEFAULT_SITE_URL,
  stripTrailingSlashes,
} from '@/config/site';
import { validateSiteConfig } from '@/config/site-schema';

describe('site config', () => {
  it('uses the production defaults when env is empty', () => {
    const site = createSiteConfig({});
    expect(site.url).toBe(DEFAULT_SITE_URL);
    expect(site.name).toBe('DhanNest');
    expect(site.author).toBe('Sri Teja Muthangi');
    expect(validateSiteConfig(site)).toEqual({ ok: true });
  });

  it('strips trailing slashes from every URL', () => {
    const site = createSiteConfig({
      NEXT_PUBLIC_SITE_URL: 'https://money.example.com///',
      NEXT_PUBLIC_LINKEDIN_URL: 'https://www.linkedin.com/in/someone/',
      NEXT_PUBLIC_GITHUB_URL: 'https://github.com/someone/dhannest/',
    });
    expect(site.url).toBe('https://money.example.com');
    expect(site.linkedin).toBe('https://www.linkedin.com/in/someone');
    expect(site.github).toBe('https://github.com/someone/dhannest');
    expect(stripTrailingSlashes(' https://a.test/ ')).toBe('https://a.test');
  });

  it('treats blank env values as unset', () => {
    expect(createSiteConfig({ NEXT_PUBLIC_SITE_URL: '   ' }).url).toBe(DEFAULT_SITE_URL);
  });

  it('rejects invalid URLs and placeholders with readable messages', () => {
    const bad = createSiteConfig({
      NEXT_PUBLIC_SITE_URL: 'not a url',
      NEXT_PUBLIC_LINKEDIN_URL: 'https://www.linkedin.com/in/<MY-LINKEDIN-USERNAME>',
    });
    const result = validateSiteConfig(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('NEXT_PUBLIC_SITE_URL');
      expect(result.message).toContain('NEXT_PUBLIC_LINKEDIN_URL');
    }
  });

  it('rejects a site URL with a path', () => {
    const result = validateSiteConfig(
      createSiteConfig({ NEXT_PUBLIC_SITE_URL: 'https://example.com/app' }),
    );
    expect(result.ok).toBe(false);
  });

  it('reads the optional Google Picker keys for live shared groups', () => {
    const site = createSiteConfig({
      NEXT_PUBLIC_GOOGLE_API_KEY: ' AIzaSy-example_key ',
      NEXT_PUBLIC_GOOGLE_APP_ID: '551216617776',
    });
    expect(site.googleApiKey).toBe('AIzaSy-example_key');
    expect(site.googleAppId).toBe('551216617776');
    expect(validateSiteConfig(site)).toEqual({ ok: true });
    expect(createSiteConfig({}).googleApiKey).toBe('');

    const bad = validateSiteConfig(
      createSiteConfig({ NEXT_PUBLIC_GOOGLE_API_KEY: 'a key', NEXT_PUBLIC_GOOGLE_APP_ID: 'app' }),
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.message).toContain('NEXT_PUBLIC_GOOGLE_API_KEY');
      expect(bad.message).toContain('NEXT_PUBLIC_GOOGLE_APP_ID');
    }
  });
});

describe('absoluteUrl', () => {
  const absoluteUrl = createAbsoluteUrl('https://example.test/');

  it('builds root and locale URLs', () => {
    expect(absoluteUrl()).toBe('https://example.test/');
    expect(absoluteUrl('/', 'en')).toBe('https://example.test/en');
    expect(absoluteUrl('/about', 'te')).toBe('https://example.test/te/about');
    expect(absoluteUrl('privacy', 'zh-CN')).toBe('https://example.test/zh-CN/privacy');
  });

  it('keeps query strings and hashes after the localized path', () => {
    expect(absoluteUrl('/app/people?person=1#top', 'hi')).toBe(
      'https://example.test/hi/app/people?person=1#top',
    );
  });
});
