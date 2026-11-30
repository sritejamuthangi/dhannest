# Offline app and installation

`pnpm build` runs Next.js, then Serwist in configurator mode. The generated `public/sw.js`
precaches all concrete locale routes, client message catalogs, code, styles, icons and the
offline launcher. Dynamic route templates and catch-all 404 shells are excluded: a single
404 would abort service-worker installation. Generated workers are ignored by Git.

The worker registers in production, after the page loads. Activation only happens after the
precache completes; the first successful install shows “Ready to work offline”. It works
from a normal browser tab as well as an installed app. HTTPS (or localhost) is required.

## Navigation

Detail query parameters use the same precached HTML shell as the overview. Next.js RSC
requests are answered with HTML, which instructs its router to navigate to the cached
document. This avoids caching state-dependent RSC payloads and keeps local IDs out of those
network requests. IndexedDB remains the only store for financial records.

Unprefixed offline URLs, including `/` and manifest shortcuts, use `/launcher.html`. It
chooses the last language from localStorage/cookie, then the browser language, and preserves
the path, query and fragment. A destination-specific guard prevents redirect loops without
blocking successive valid navigations.

Cross-origin requests, including Google Identity and Drive, are network-only. They are never
written to the service-worker cache. Files for all languages are precached, so changing
language also works offline.

## Installation and updates

The manifest uses standalone display, 192/512px icons and a maskable 512px icon. Settings
offers the browser's install prompt when supported, iOS home-screen instructions otherwise,
and installed status in standalone mode. Regenerate icons with `pnpm icons` after editing
`public/icons/icon.svg` (requires Playwright Chromium).

An updated worker waits until the user presses Update in the notification. The accepting
tab reloads after activation. Other tabs should be reloaded before using new features.

Settings shows offline readiness, persistent-storage status, origin usage and live record
count. Persistence is requested on the first app visit and can be requested again from
Settings. A browser may decline; export backups remain important even with persistence.

## Verification

`pnpm test:e2e` builds and serves the production app on port 3100. The offline spec checks
unvisited pages, actual navigation links, detail reloads, offline writes, other languages,
the root launcher and manifest assets. Tracing is disabled for these tests because it
interferes with offline service-worker navigation in the installed Chromium/Playwright pair.
Use a fresh browser context to verify a first install.
