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

The manifest uses `start_url: '/app'` and standalone display, so an installed app (including the
Play Store TWA built by PWABuilder) opens the app home, never the landing page. Online the proxy
adds the user's language; offline the launcher keeps the path. An old home-screen icon that still
opens the landing page is redirected to the app home when the app runs in standalone display mode.
About and Privacy remain accessible from Settings, both online and offline, with localized links
back into the app.
Icons are 192/512px plus a maskable 512px icon. Settings and the last onboarding step show
platform-specific instructions (Android Chrome ⋮ → Add to Home screen, iPhone Share → Add to Home
Screen, desktop install icon) and offer the browser's install prompt when it is available.
Regenerate icons with `pnpm icons` after editing `public/icons/icon.svg` (requires Playwright
Chromium).

An updated worker waits until the user presses Update in the notification. The accepting
tab reloads after activation. Other tabs should be reloaded before using new features.

Settings shows offline readiness, persistent-storage status, origin usage and live record
count. Persistence is requested on the first app visit and can be requested again from
Settings. A browser may decline; export backups remain important even with persistence.

## Reminders

Reminders are opt-in and completely local (Settings → Reminders). Three daily slots (morning,
afternoon, night) are wall-clock times stored per device; they never sync, never enter backups and
never contain amounts.

- While the app is open, `ReminderRunner` shows one in-app toast per slot and day. The announced
  slot is kept in the Cache API and shared with the service worker, so a reload does not repeat it.
- On installed Chromium, the page registers Periodic Background Sync (`dhannest-reminders`) and
  mirrors the localized notification copy into the Cache API. The browser decides the real
  frequency (often once a day), so background notifications are best-effort.
- Settings exports `dhannest-reminders.ics`: three daily recurring events with display alarms.
  Calendar alarms are the exact-time channel while DhanNest is closed, and the only channel on
  iPhone.
- Notification permission is requested only after the user turns reminders on. Declining leaves
  in-app reminders and the calendar file working.

## Verification

`pnpm test:e2e` builds and serves the production app on port 3100. The offline spec checks
unvisited pages, actual navigation links, detail reloads, offline writes, other languages,
the root launcher and manifest assets. Tracing is disabled for these tests because it
interferes with offline service-worker navigation in the installed Chromium/Playwright pair.
Use a fresh browser context to verify a first install.
