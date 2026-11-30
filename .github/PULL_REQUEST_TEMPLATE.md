## What does this PR do?

<!-- A short description and the motivation. Link issues with "Closes #123". -->

## Type of change

- [ ] feat — new feature
- [ ] fix — bug fix
- [ ] docs / test / chore

## Checklist

- [ ] `pnpm lint && pnpm typecheck && pnpm i18n:check && pnpm test && pnpm build` pass
- [ ] E2E tests pass or were updated (`pnpm test:e2e`)
- [ ] Money stays integer minor units; no currency mixing
- [ ] No hardcoded user-facing strings (messages added to `en.json`, `pnpm i18n:sync` run)
- [ ] UI does not import Dexie/infrastructure directly
- [ ] No network calls with user data; works offline
- [ ] Accessible (labels, keyboard, focus, contrast) and responsive (360 → 1440px)
- [ ] Docs updated if formats/behaviour changed (`docs/*.md`)

## Screenshots (UI changes)
