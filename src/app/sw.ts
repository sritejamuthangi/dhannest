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
import { dueReminderSlot, reminderKey } from '@/core/services/reminders';
import {
  readReminderConfig,
  readReminderState,
  REMINDER_NOTIFICATION_TAG,
  writeReminderState,
} from '@/lib/reminder-channel';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }

  /** Periodic Background Sync is Chromium-only and not in the TypeScript DOM lib. */
  interface ServiceWorkerGlobalScopeEventMap {
    periodicsync: ExtendableEvent & { readonly tag: string };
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

/* ---------------------------------------------------------------- reminders */

/**
 * Background reminders are best-effort: the browser decides when (and whether) to wake the
 * worker. In-app reminders and the exported calendar cover the rest. The config comes from the
 * Cache API, so no financial data is involved and nothing is fetched from the network.
 */
self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'dhannest-reminders') return;
  event.waitUntil(showDueReminder());
});

async function showDueReminder(): Promise<void> {
  const config = await readReminderConfig();
  if (!config?.enabled) return;
  const now = new Date();
  const slot = dueReminderSlot(now, config.times);
  if (!slot) return;
  const key = reminderKey(now, slot);
  const state = await readReminderState();
  if (state.lastNotified === key) return;
  await self.registration.showNotification(config.labels[slot].title, {
    body: config.labels[slot].body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: REMINDER_NOTIFICATION_TAG,
    data: { url: config.url },
  });
  await writeReminderState({ lastNotified: key });
}

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data as { url?: string } | undefined;
  const url = data?.url ?? '/app';
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (client.type === 'window') {
          const windowClient = client as WindowClient;
          await windowClient.navigate(url).catch(() => {});
          return windowClient.focus();
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
