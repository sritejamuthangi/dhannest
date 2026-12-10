# Multi-device sync

DhanNest keeps working entirely offline, and your financial data never leaves your device unless you turn sync on. When it is on, changes are exchanged through **your own** Google Drive: one private app folder shared by every device you sign in to, never a DhanNest server.

## What syncs

Every record that supports `deletedAt` — accounts, categories, transactions, budgets, recurring rules, templates, people, groups, shared expenses, settlements, saved statements — plus data settings (manual exchange rates). Device-local settings (theme, accent, language, locale, reports mode, last account, `showFeedbackButton`) never sync; they describe this device, not your data. Backup document, onboarding history and sync bookkeeping itself are never uploaded.

## Design

- **Opt-in.** Sync is off until the user signs in with Google and explicitly enables it. Turning it on uploads nothing until the first merge is finished; turning it off clears local bookkeeping.
- **One in-memory token.** A single Google Identity Services token is shared by backup and sync across both scopes: `drive.appdata` for sync batches (private app folder) and `drive.file` for shared groups. Tokens live in memory only and are revoked on disconnect.
- **Immutable, numbered batches.** Each device writes its own batch files (`dhannest-sync-<deviceId>-<seq>.json`) to Drive. No file is ever rewritten by another device, so there are no write races; older batches are never deleted by sync itself.
- **Gzip + optional encryption.** Every batch is gzip-compressed and, when a passphrase is set, encrypted with AES-256-GCM derived via PBKDF2-SHA-256 (600,000 iterations, per-session key cache, fresh IV per batch). The passphrase is kept in memory only.
- **Hybrid logical clock.** Every op carries a deterministic HLC (`wall.counter.deviceId`) so string comparison orders events exactly as they happened, even across devices without synchronized clocks.
- **Per-field last-write-wins.** Only fields that actually changed are uploaded. Merge picks the latest version per field, with ties broken deterministically. Deletes are tombstones (`deletedAt`), never hard deletions during sync.
- **Creations.** If two devices create the same id (default categories, recurring occurrences), creations compete only with each other; any real edit or delete from another device wins.
- **Conflict resolution.** Concurrent edits of the same field are kept locally until you pick mine/theirs on a conflict screen; the kept value becomes a new edit and wins everywhere. Unresolved conflicts don't block further sync.
- **Offline tolerance.** Local changes go into a Dexie outbox and upload when online; remote batches download when batches are contiguous per device (missing ones are retried next run).
- **Deterministic merge.** Applying the same ops in any order, more than once, converges to the same state. Validation happens after merge, so ops from newer app versions are deferred and retried after you update. Records written by an older app version are parsed with the current schema and stamped with its version before they are stored. Legacy monthly budgets gain null date bounds; weekly/yearly/custom budget bounds are synchronized as ordinary record fields. Saved statements sync as immutable snapshot records, so editing the transactions they summarize never rewrites an existing statement, and backups older than schema 4 import with an empty statement archive.

## Security boundaries

- Confidentiality: the passphrase protects batch contents; Google cannot read them without it (they can only see file metadata: names, sizes, times). Financial data never appears in sync error codes.
- Authenticity: batches are delivered over Google's TLS; there is no per-batch signature, so a compromised Drive could serve crafted batches (out of scope — keep your Drive account secure).
- Availability: batch storage counts against your Drive quota; batches older than your retention policy are not cleaned up automatically.

## Contents of docs/BACKUP_FORMAT.md vs docs/SYNC.md

Backups are point-in-time exports of your whole database you control; sync is a continuous, convergent merge between your devices. Backups can be encrypted or not; sync batches are either plaintext or encrypted with a session passphrase. Restoring a backup replaces or merges local data regardless of sync state.
