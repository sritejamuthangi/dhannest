# Translating DhanNest

DhanNest uses [next-intl](https://next-intl.dev) with one JSON catalog per language in
`src/i18n/messages/<locale>.json`. `en.json` is the source of truth; every other catalog must have
exactly the same keys and the same ICU placeholders.

| Locale  | Status      | Notes                                                 |
| ------- | ----------- | ----------------------------------------------------- |
| `en`    | complete    | Source language                                       |
| `te`    | complete    | Drafted with AI assistance — native review welcome    |
| `hi`    | complete    | Drafted with AI assistance — native review welcome    |
| `zh-CN` | complete    | Drafted with AI assistance — native review welcome    |
| others  | needsReview | Scaffolded with English fallbacks; translators wanted |

The status lives in `LOCALE_META` in `src/i18n/config.ts`. `needsReview` languages are labelled
in the language picker so people know parts are still in English.

## Workflow

```bash
pnpm i18n:sync    # add missing keys (English fallback) and drop removed keys in every catalog
pnpm i18n:check   # fail on missing/extra keys or placeholder mismatches
pnpm test         # also fails if a "complete" locale is more than 5% English
```

1. Edit `src/i18n/messages/<locale>.json` (keep the key order of `en.json`).
2. Run `pnpm i18n:check` and `pnpm test`.
3. When a language is fully translated, set its `status` to `complete` in `src/i18n/config.ts`.

### Adding a language

1. Add the code to `LOCALES` and a `LOCALE_META` entry (native name, `dir`, `ogLocale`, font
   `script`, region) in `src/i18n/config.ts`.
2. Add a loader line in `src/i18n/messages.ts` so the catalog is bundled and precached offline.
3. Run `pnpm i18n:sync` to scaffold the file, translate, then follow the workflow above.

## Rules

- **ICU MessageFormat.** Keep every `{placeholder}` exactly as in English. Plurals use the
  `{count, plural, one {…} other {…}}` form; add the plural categories your language needs
  (`zero`, `two`, `few`, `many`) — `pnpm i18n:check` only compares argument names.
- **Brand and technical names stay as-is:** DhanNest, Google Drive, GitHub, LinkedIn, MIT,
  IndexedDB, CSV, PDF, ZIP, `drive.appdata`, `drive.file`.
- **`danger.confirmWord`** is the word people type to wipe their data. It may be translated, but
  must be easy to type on a phone keyboard in that language.
- **Smart entry words** (`nlp.*` and `categories.keywords.*`) are comma-separated lists. Keep the
  English words and add local ones, e.g. `"yesterday, कल"`. They are matched as whole words
  anywhere in the text, so scripts written without spaces (Chinese, Japanese) only match when
  the user separates words. Default categories use these words at runtime only; they are never
  written into the user's stored data.
- **No user data is translated.** Default category and account names are stored as keys and
  rendered in the current language, so switching languages never rewrites records.
- **Write for people, not dictionaries.** Short, friendly UI text; use the words people actually
  use for money in your language (loanwords such as “बैलेंस” or “బ్యాలెన్స్” are fine).
- **Avoid gendered phrasing** when the subject is unknown (the user, a friend, the author).

## Scripts, fonts and direction

- `<html>` gets `lang`, `dir` (`rtl` for Arabic) and `data-script`, which selects a per-script font
  stack in `src/app/globals.css` (Telugu, Devanagari, Han, Latin, other). The stacks use Noto and
  common system fonts so text renders offline without downloading web fonts.
- Use logical CSS properties (`ms-*`, `pe-*`, `start-*`) in components so RTL layouts mirror.
- Amounts are formatted with `Intl.NumberFormat` (Indian lakh/crore grouping is a setting) and
  wrapped in bidi isolates, so numbers stay readable inside right-to-left text.
