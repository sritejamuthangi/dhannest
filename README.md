# DhanNest

**Free offline money manager. Your data stays on your device.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/sritejamuthangi/dhannest/actions/workflows/ci.yml/badge.svg)](https://github.com/sritejamuthangi/dhannest/actions/workflows/ci.yml)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

DhanNest is an open-source, local-first, multilingual personal finance app with
Splitwise-style shared expenses. It is an installable PWA that works 100% offline. There is no
server database, no analytics and no tracking.

**Live demo:** https://dhannest.sritejam.com

> 🚧 Under active development. See [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) for the plan.

## Scripts

| Command           | What it does                                     |
| ----------------- | ------------------------------------------------ |
| `pnpm dev`        | Start the dev server on http://localhost:3000    |
| `pnpm build`      | Production build (+ service worker)              |
| `pnpm start`      | Serve the production build                       |
| `pnpm lint`       | ESLint                                           |
| `pnpm typecheck`  | Route types + TypeScript                         |
| `pnpm test`       | Unit and component tests (Vitest)                |
| `pnpm test:e2e`   | End-to-end tests (Playwright)                    |
| `pnpm i18n:check` | Verify every locale has every key + placeholders |

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Please follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Privacy

All data is stored in your browser (IndexedDB). Nothing is sent anywhere unless you explicitly
turn on Google Drive backup or sync, which stores files in your own Google Drive.

## License

[MIT](./LICENSE) © 2026 Sri Teja Muthangi
