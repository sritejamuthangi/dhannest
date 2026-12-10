# DhanNest architecture

DhanNest is a local-first PWA. The browser is the database; the (optional) cloud is the user's
own Google Drive. There is no DhanNest server that stores user data.

## Layers (ports and adapters)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ UI  src/app/[locale]/**, src/features/**, src/components/**, src/hooks/** │
│     React (client components for the app, server components for SEO)     │
└───────────────▲──────────────────────────────────────────────────────────┘
                │ useServices() / useLiveQuery()   (src/lib/services.ts)
┌───────────────┴──────────────────────────────────────────────────────────┐
│ Services  src/core/services/**   pure business rules + orchestration     │
│   money math, splits, balances, budgets, reports, recurring, backup      │
└───────────────▲──────────────────────────────────────────────────────────┘
                │ Repository / UnitOfWork / LiveQuery ports
┌───────────────┴──────────────────────────────────────────────────────────┐
│ Ports  src/core/repositories/**  (interfaces only)                       │
└───────────────▲──────────────────────────────────────────────────────────┘
                │ implements
┌───────────────┴──────────────────────────────────────────────────────────┐
│ Adapters  src/infrastructure/**                                          │
│   storage-local (Dexie/IndexedDB)   storage-cloud (stub for a backend)   │
│   google-drive (GIS + Drive REST)   sync (Drive + mock SyncAdapter)      │
└──────────────────────────────────────────────────────────────────────────┘
```

- `src/core/domain` — entity types and Zod schemas. Every record carries `id`, `createdAt`,
  `updatedAt`, `deletedAt`, `schemaVersion` (currently 4). Money = integer minor units + ISO 4217
  code.
- `src/core/repositories` — repository interfaces (`EntityRepository<T>`), `UnitOfWork`
  (atomic multi-table writes) and `LiveQueryPort` (reactive reads); sync ports
  (`SyncOp`, `SyncStorePort`, `SyncAdapter`, `SyncError`).
- `src/core/services` — framework-free logic. Split/balance/simplify math is pure and fully
  unit tested.
- `src/core/backup` — versioned backup format, checksum, AES-GCM/PBKDF2 encryption, migrations.
- `src/core/sync` — change recorder (repository proxy writing ops to the outbox inside a unit of
  work), hybrid logical clock, per-field LWW merge, conflict resolution; engine loads on demand.
- `src/lib/services.ts` — the **composition root**: the only place that wires adapters to
  services. Swapping IndexedDB for a cloud backend means writing new adapters, not touching
  features.
- ESLint forbids importing `dexie` outside `src/infrastructure/storage-local`.

## Rendering, routing and offline

- Locale-prefixed routes (`/en`, `/te`, `/hi`, `/zh-CN`, …) via next-intl and `src/proxy.ts`.
  All pages are statically prerendered for every locale.
- Public pages (`/[locale]`, `/about`, `/privacy`) are server components with real text for SEO.
- SEO (`/[locale]` layout + pages): `metadataBase`, localized canonical URL, `hreflang` alternates for
  every locale, Open Graph (`website`, `ogLocale`, 1200×630 image) and Twitter (`summary_large_image`)
  metadata, `robots: { index: true, follow: true }` (app shells are `noindex`); JSON-LD
  `SoftwareApplication` is rendered into the layout; `app/robots.ts` (app shells disallowed,
  sitemap advertised) and `app/sitemap.ts` (every locale) are generated; `app/opengraph-image.tsx`
  renders a static 1200×630 PNG with `next/og`. Absolute URLs come only from `SITE.url` via
  `absoluteUrl()`.
- Feedback: Settings opens the dialog in `src/features/feedback`; composes the `feedback` template with app version, locale, browser,
  platform and install state only — never financial data; copies to clipboard; links to the author's
  LinkedIn and the public GitHub repo. Landing-page footer carries attribution (author, MIT license,
  source, LinkedIn/GitHub).
- Phone navigation: Home, Transactions, Reports, People and More. A floating **+** opens quick
  entry for personal or split expenses; Activity, accounts, budgets and Settings live under More.
- The app (`/[locale]/app/**`) is a client-side experience over IndexedDB. Its server HTML is a
  light shell; full locale messages are loaded from a bundled, hashed JS chunk, so HTML stays
  small and every language is precached.
- Detail views use query params (`/app/people?person=<id>`) so they stay static and work
  offline.
- Page changes use React `<ViewTransition>` (`src/components/layout/page-transition.tsx`): the
  outgoing page fades while the incoming one lifts in, and the shell stays anchored. The active
  sidebar/tab pill is one shared element (`nav-active`/`tab-active`) that glides between
  destinations. Browsers without the API, low-end devices and reduced motion switch instantly.
- Serwist (configurator mode) builds `public/sw.js` **after** `next build` and precaches every
  prerendered route plus static assets. Fonts and other runtime assets use runtime caching.
  `/` offline falls back to a precached launcher that forwards to the last used locale.
- RSC navigation requests receive the cached HTML shell. Next then performs a document
  navigation, also from cache, rather than depending on state-specific server payloads. Local
  person/group query parameters therefore stay on the device once the worker controls it.
- Updates install in the background and wait for the Update action. Settings shows storage
  durability, real usage, offline readiness and installation controls. See `docs/PWA.md`.

## State

- Persistent data: Dexie tables (accounts, categories, transactions, budgets, recurring rules,
  templates, people, groups, sharedExpenses, settlements, statements, settings, plus sync
  metadata).
- Activity history: a device-local, append-only `activity` table (newest 1,000 entries). Services
  record `created`, `updated`, `deleted` and `restored` actions for transactions, shared expenses
  and settlements inside the same unit of work, with snapshots of the title, amount, currency and
  date at that moment. It is deliberately **not** backed up, synced or exported, and sample data
  never writes to it. Removing an entry only removes that line, and clearing it asks the user to
  type `clear`; neither action touches accounts, transactions or shared expenses. See
  `src/core/services/activity.ts`.
  Activity dates, times and zone labels use the device's local time zone (independent of currency
  or app language); day grouping uses calendar arithmetic so daylight-saving changes stay correct.
- UI state: Zustand stores (fast-entry sheet, command palette, layout) — never financial data.
- Guided tour: a six-step spotlight tour (`src/features/tour`). It opens once after onboarding via
  a sessionStorage hand-off, remembers completion in the persisted UI store (`tourDone`) and can be
  replayed from Settings. Steps find their target through `data-tour` attributes, so the tour never
  depends on DOM structure. It is device-local UI state and is never backed up or synced.
- Reminders: opt-in daily nudges with device-local times in `localStorage`, an in-app runner, a
  best-effort Periodic Background Sync registration and a `.ics` export with exact alarms. The
  service worker reads only localized reminder copy from the Cache API — never financial data.
  See `docs/PWA.md`.
- Reactive reads: `LiveQueryPort` (Dexie `liveQuery` behind an interface) via `useLiveQuery`.

## Money management

- Home leads with spending from the first of the current local month through today. A separate
  lifetime card shows the first expense date through today; account balances remain running cash
  balances. The date refreshes at local midnight and when the app regains focus.
- Reports default to the current month and support calendar years and inclusive custom dates.
  Summary, category breakdown, trend and CSV use the same range and one currency. Small ranges
  chart daily totals; longer ranges use month buckets. Current-period daily averages use elapsed
  calendar days. Both **My share** and **Cash paid** use the same spending rules as budgets.
- Budgets support anchored seven-day cycles, calendar months, calendar years and one-off custom
  ranges. The full limit applies to each cycle, including a partial final cycle; it is never
  prorated or rolled over. The budgets page selects an active date and shows each cycle's exact
  bounds. Home and entry warnings use the active cycle for today or the entered expense date.
  Existing monthly budgets retain their limits and start/end months (Dexie v6, record schema 3).
- Soft-deleted records are recoverable from **Settings → Recently deleted** for 30 days, with
  their type and deletion date. Restoring a shared expense or settlement also restores its linked
  cash entry. A daily check purges older tombstones; the adapter never removes a tombstone that a
  live record still references, so history and backups stay valid.
- Statements are immutable snapshots of one report range: income/expense trend, category share,
  summary totals, expense totals per category and chronological lines, kept in the device-local
  `statements` table (Dexie v7, record schema 4). Editing or deleting the underlying transactions
  never changes a saved statement. Reports saves the current range with **Save statement**;
  `/app/statements?statement=<id>` reopens it. Once a month the app shell saves the last 12
  completed months that have entries and no statement yet (deleted months stay deleted). **Save as
  PDF** generates a real PDF in the browser with lazily loaded `jspdf` + `html2canvas-pro`, with
  the print stylesheet and `window.print()` as a fallback, so installed and mobile PWAs never
  depend on a server. Category names resolve in the current language at render time; line
  descriptions are stored as text.

## Shared expenses

Pure functions in `src/core/services/splits`: split modes (equal, exact, percent, shares,
adjustment) with deterministic largest-remainder rounding; per-expense net = paid − owed;
pairwise debts allocated proportionally to creditors outside groups; inside a group, balances
follow the group's greedy simplified debts so suggested payments settle everyone; balances per
currency and per context (outside groups / each group). See `docs/SHARED_EXPENSES.md`.

Group sharing lives in `src/core/services/sharing`: a portable, Zod-validated group file
(`dhannest-group`, only that group's records, accounts and contacts stripped), merged with
record-level last-write-wins in one unit of work. Share links carry it compressed in the URL
fragment (never sent to a server; compression loads on demand). The app shell picks up
`#group=` links on any page and previews them once onboarding is done; the guided tour waits
(`src/features/sharing`). Inside a group, "me" is always the group's own member record
(`groupSelfId`). See `docs/SHARED_EXPENSES.md`.

Live groups add a `SharedGroupPort` transport (Google Drive, `drive.file`) with a pull → merge →
push sync over one JSON file per group; the UI lives in `src/features/sharing` (`useLiveGroup`,
`LiveGroupBar`, the **Live** tab of **Share group**).

## Backup and sync

- Zip backup (`fflate`) with `data.json` (schemaVersion, appVersion, SHA-256 checksum) and
  `meta.json`; optional AES-GCM encryption (PBKDF2-SHA-256). Import validates, migrates,
  previews, then replaces or merges in one atomic Dexie transaction. See
  `docs/BACKUP_FORMAT.md`.
- Google Drive backup uses Google Identity Services token flow (`drive.appdata`), tokens in
  memory only. The `GoogleDriveClient` adapter implements the `DriveBackupPort` against the Drive
  REST API (`drive.appDataFolder`); the core service exports a fresh archive on the device and
  uploads it (encrypted when the user set a password). Not configured (no OAuth client id) hides the
  settings section. See `docs/BACKUP_FORMAT.md`.
- Sync is opt-in: every change becomes an operation `{opId, deviceId, hlc, entity, op, payload}`
  written to an IndexedDB outbox inside the same unit of work; pull merges deterministic
  per-field last-write-wins on HLC with tombstones; push uploads numbered gzip batches to the
  user's private Drive app folder, optionally AES-GCM encrypted with a PBKDF2 passphrase kept in
  memory only. Concurrent conflicting edits are preserved for a resolve screen. Shared groups use
  a `drive.file` file per group. See `docs/SYNC.md`.

## Plan (milestones, one Conventional Commit each)

1. Scaffold, tooling, CI, SITE config, license and community files
2. Domain models, Dexie, repositories, services
3. i18n scaffold and string extraction
4. Design system and responsive layouts (glass/3D look, nav, themes)
5. Accounts, transactions, categories UI with fast-entry sheet
6. Budgets and reports
7. People, groups, splits, settle up
8. PWA and offline
9. Zip backup and restore (encryption and migrations)
10. Google Drive backup
11. Danger zone and confirmations
12. Landing page, SEO, sitemap, feedback button, attribution
13. te/hi/zh-CN translations, fonts, RTL
14. Drive sync and shared groups
15. Tests, docs and polish
