# AGENTS.md — DhanNest

DhanNest is an open-source, **local-first**, multilingual personal finance app with
Splitwise-style shared expenses. Next.js (App Router) + TypeScript (strict), pnpm.

Read `docs/ARCHITECTURE.md` before changing structure. Feature docs live in `docs/`.

## Core rules (non-negotiable)

1. **Local-first.** All user data lives in the browser (IndexedDB via Dexie). No backend, no
   analytics, no network calls that contain user data — unless the user explicitly turns on
   Google Drive backup/sync or a shared group.
2. **Offline.** The app works 100% offline after the first load (Serwist service worker).
3. **Money is integer minor units + ISO currency code.** Never floats. Use helpers in
   `src/core/domain/money.ts`. Never mix currencies in a sum; convert only with explicit,
   user-entered manual rates.
4. **Storage durability.** Request `navigator.storage.persist()` and surface storage status and
   usage in Settings.
5. **Ports and adapters.** UI → services → repository interfaces (`src/core/repositories`) →
   adapters (`src/infrastructure/*`). UI code (`src/app`, `src/features`, `src/components`,
   `src/hooks`) must never import `dexie` or infrastructure directly; it goes through
   `src/lib/services.ts` (the composition root). ESLint enforces the Dexie rule. Sync goes through
   the `SyncAdapter` interface so a future backend can replace Drive.
6. **Every record** has `id` (UUID), `createdAt`, `updatedAt`, `deletedAt` (soft delete, `null`
   when alive) and `schemaVersion`. Dexie schema changes go through versioned migrations in
   `src/infrastructure/storage-local/db.ts` + `src/core/backup/migrations.ts`.
7. **Single source of truth for site config.** Domain, name, author and social links come only
   from `src/config/site.ts` (`SITE`, `absoluteUrl()`). Never hardcode the domain elsewhere.
   Backups must never contain the domain or other environment-specific values.
8. **No hardcoded user-facing strings.** Everything goes through next-intl messages in
   `src/i18n/messages/<locale>.json`, namespaced by feature. Every locale must have every key
   (`pnpm i18n:check`). Stored user data is never altered by a language change.
9. **Privacy.** Feedback and diagnostics contain app version + browser info only — never
   financial data. Tokens are kept in memory only.
10. **Destructive actions** always need confirmation; single-item deletes are soft deletes with a
    5-second Undo toast; permanent purge lives in Settings.

## Code style

- TypeScript strict, `noUncheckedIndexedAccess`, **no `any`** (use `unknown` + Zod).
- Validate all external/untrusted input (imports, Drive files, URL params) with Zod.
- Pure functions for business math (`src/core/services/**`), 100% unit tested.
- Components: shadcn/ui-style primitives in `src/components/ui`, feature UI in
  `src/features/<feature>`. Accessible: labels, focus rings, 44px touch targets, keyboard nav.
- Use Tailwind logical properties (`ms-*`, `pe-*`, `start-*`) so RTL works.
- Prefer small files and named exports. Keep the app shell JS small; lazy-load charts, Drive code,
  QR and other heavy modules.

## Commands

```bash
pnpm dev            # dev server
pnpm lint           # ESLint (zero warnings)
pnpm typecheck      # next typegen + tsc --noEmit
pnpm test           # Vitest unit/component tests
pnpm i18n:check     # locale keys + placeholders vs en.json
pnpm build          # next build + serwist build (service worker)
pnpm test:e2e       # Playwright (builds and serves on :3100)
```

## Workflow

- Work in small milestones. After each: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`,
  fix errors, then make a Conventional Commit (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).
- Branch names: `feat/...`, `fix/...`. Update docs when behaviour or formats change
  (`docs/BACKUP_FORMAT.md`, `docs/SYNC.md`, `docs/SHARED_EXPENSES.md`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
