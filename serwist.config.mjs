// @ts-check
// Builds public/sw.js after `next build` (Serwist configurator mode), so every prerendered page
// can be precached. See src/app/sw.ts and docs/ARCHITECTURE.md.
import { readFileSync } from 'node:fs';
import { serwist } from '@serwist/next/config';

// The offline launcher is a route handler, not a hashed file: version it with the build id.
const buildId = readFileSync('.next/BUILD_ID', 'utf8').trim();

/**
 * Next also emits generic shells for dynamic segments (`[locale].html`) and each locale's
 * catch-all 404 page (`[...rest].html`). They aren't real URLs (they redirect or return 404),
 * and a single failing entry would abort the whole precache install.
 * @type {import('@serwist/build').ManifestTransform}
 */
const dropDynamicSegments = async (entries) => ({
  manifest: entries.filter((entry) => !/\[|%5B/i.test(entry.url)),
  warnings: [],
});

export default serwist({
  swSrc: 'src/app/sw.ts',
  swDest: 'public/sw.js',
  additionalPrecacheEntries: [{ url: '/launcher.html', revision: buildId }],
  manifestTransforms: [dropDynamicSegments],
  // Every language's pages and message chunks are precached; keep single files bounded.
  maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
});
