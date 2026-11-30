/// <reference lib="esnext" />
/// <reference lib="webworker" />
/**
 * DhanNest service worker (built by `serwist build` after `next build`).
 *
 * - Precaches every prerendered page (all languages) plus static assets, so the app works
 *   100% offline after the first visit.
 * - Pages are app shells; financial data lives in IndexedDB and never passes through here.
 * - Cross-origin requests (Google sign-in and Drive) are never cached: they can carry tokens or
 *   private data.
 * - Updates wait until the user accepts them (the app posts `SKIP_WAITING`), so an open tab
 *   never mixes files from two builds.
 */
import {
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
  type PrecacheEntry,
  type RuntimeCaching,
  type SerwistGlobalConfig,
} from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const DAY = 24 * 60 * 60;
const LAUNCHER_URL = '/launcher.html';

const runtimeCaching: RuntimeCaching[] = [
  {
    // Google Identity / Drive and anything else off-origin: network only, never stored.
    matcher: ({ sameOrigin }) => !sameOrigin,
    handler: new NetworkOnly(),
  },
  {
    // Content-hashed build output is immutable.
    matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/_next/static/'),
    handler: new CacheFirst({
      cacheName: 'next-static',
      plugins: [new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 60 * DAY })],
    }),
  },
  {
    matcher: ({ sameOrigin, url }) => sameOrigin && /\.(?:woff2?|ttf|otf)$/i.test(url.pathname),
    handler: new CacheFirst({
      cacheName: 'fonts',
      plugins: [new ExpirationPlugin({ maxEntries: 40, maxAgeSeconds: 365 * DAY })],
    }),
  },
  {
    matcher: ({ sameOrigin, url }) =>
      sameOrigin && /\.(?:png|jpe?g|gif|svg|ico|webp|avif)$/i.test(url.pathname),
    handler: new StaleWhileRevalidate({
      cacheName: 'images',
      plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 30 * DAY })],
    }),
  },
  {
    // Next's per-segment RSC requests depend on router state and cannot be precached by URL.
    // A successful HTML response tells Next to load the cached document instead. Rewrap it
    // so the response URL remains the requested URL (including local detail query params).
    // This also keeps person/group IDs and router state out of network requests.
    matcher: ({ request, sameOrigin }) => sameOrigin && request.headers.get('RSC') === '1',
    handler: async ({ url }) => {
      const page = await serwist.matchPrecache(url.pathname);
      return new Response(page?.body ?? null, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
  },
  {
    // Pages that aren't precached (e.g. `/`, which redirects by language when online).
    matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
    handler: new NetworkFirst({
      cacheName: 'pages',
      networkTimeoutSeconds: 5,
      plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 14 * DAY })],
    }),
  },
  {
    // Manifest and other same-origin GETs.
    matcher: ({ sameOrigin }) => sameOrigin,
    handler: new NetworkFirst({
      cacheName: 'others',
      networkTimeoutSeconds: 5,
      plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 30 * DAY })],
    }),
  },
];

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    cleanupOutdatedCaches: true,
    // Detail views use query params (`/app/people?person=…`); serve the precached page for
    // any of them. `_rsc` stays significant so RSC payloads never match an HTML page.
    ignoreURLParametersMatching: [/^(?!_rsc$).+$/],
  },
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching,
  fallbacks: {
    entries: [
      {
        url: LAUNCHER_URL,
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();
