# Contributing to DhanNest

Thanks for helping make DhanNest better! DhanNest is a local-first money manager: user data
never leaves the device unless the user opts into Google Drive backup/sync. Please keep that
promise in every change.

## Quick start

1. **Fork** the repository and clone your fork.
2. Create a branch: `git checkout -b feat/short-description` (or `fix/...`, `docs/...`).
3. Install and run:

   ```bash
   corepack enable            # or: npm i -g pnpm
   pnpm install
   cp .env.example .env.local # optional; defaults work for local dev
   pnpm dev                   # http://localhost:3000
   ```

4. Before pushing, run the same checks as CI:

   ```bash
   pnpm lint && pnpm typecheck && pnpm i18n:check && pnpm test && pnpm build
   pnpm test:e2e              # Playwright (first run: pnpm exec playwright install chromium)
   ```

5. Commit using [Conventional Commits](https://www.conventionalcommits.org/):
   `feat: add recurring income`, `fix: rounding in percent splits`, `docs: ...`, `test: ...`,
   `chore: ...`. A pre-commit hook (Husky + lint-staged) formats and lints staged files.
6. Open a **pull request** against `main` and fill in the template.

## Ground rules

- Read [`AGENTS.md`](./AGENTS.md) and [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).
- Money is always integer minor units + currency code. No floats.
- UI never imports Dexie or infrastructure; go through services (`src/lib/services.ts`).
- No hardcoded user-facing strings: add keys to `src/i18n/messages/en.json` and run
  `pnpm i18n:sync` to copy them (as English fallbacks) to other locales. See
  [`docs/TRANSLATING.md`](./docs/TRANSLATING.md).
- No analytics, trackers, or network calls carrying user data.
- Business logic in `src/core/**` should be pure and covered by unit tests.
- Keep accessibility in mind: labels, keyboard support, focus states, 44px touch targets.

## Translations

Translators are very welcome! See [`docs/TRANSLATING.md`](./docs/TRANSLATING.md).

## Reporting bugs and requesting features

Use the GitHub issue templates. Never paste real financial data into an issue — the in-app
"Copy feedback text" button only includes app version and browser info.

## Code of Conduct

This project follows the [Contributor Covenant](./CODE_OF_CONDUCT.md).
