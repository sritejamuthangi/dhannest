# Backup format

DhanNest backups are ZIP archives (`fflate`, compression level 6) containing two files:

| File                                          | Contents                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `meta.json`                                   | Envelope: format, version, encryption flag, cipher parameters                                     |
| `data.json` (plain) or `data.enc` (encrypted) | The backup document: schema version, app version, export timestamp, all records, SHA-256 checksum |

Both files use canonical JSON (sorted keys, stable stringification) so checksums are deterministic.

## Envelope (`meta.json`)

```json
{
  "format": "dhannest-backup",
  "formatVersion": 1,
  "encrypted": false,
  "dataFile": "data.json"
}
```

When encrypted:

```json
{
  "format": "dhannest-backup",
  "formatVersion": 1,
  "encrypted": true,
  "dataFile": "data.enc",
  "cipher": {
    "algorithm": "AES-256-GCM",
    "kdf": "PBKDF2-SHA-256",
    "iterations": 600000,
    "salt": "<base64 16 bytes>",
    "iv": "<base64 12 bytes>"
  }
}
```

- `encrypted: false` → payload is `data.json` (plaintext JSON).
- `encrypted: true` → payload is `data.enc` (AES-256-GCM ciphertext), keyed with PBKDF2-SHA-256 (600k iterations, random 16-byte salt, random 12-byte IV per export). Password and derived keys live in memory only.

## Backup document (`data.json` / `data.enc`)

```json
{
  "schemaVersion": 4,
  "appVersion": "0.1.0",
  "exportedAt": "2026-11-30T10:00:00.000Z",
  "data": { ... },
  "checksum": "<sha256 hex>"
}
```

`checksum` is SHA-256 of the canonical JSON of every field except `checksum` itself, computed **before** migration or normalization. `verifyDocument` recomputes it and rejects mismatches as `corrupt`.

## Records (`data.`)

The document's `data` field holds one array per collection. Every record carries `id`, `createdAt`, `updatedAt`, `deletedAt` (soft-delete tombstone, `null` when alive) and `schemaVersion`. Money is always integer minor units plus an ISO 4217 currency code — never floats.

Collections (all soft-delete aware, deleted included so history survives a restore):

`accounts`, `categories`, `transactions`, `budgets`, `recurringRules`, `templates`, `people`, `groups`, `sharedExpenses`, `settlements`, `statements`, `settings` (exactly one row, id `00000000-0000-4000-8000-000000000001`). Statements are saved report snapshots, so they restore as ordinary immutable records.

**Never backed up:** device IDs, access tokens, sync cursors, clocks, IndexedDB metadata. These are device-local and excluded by design.

## Limits

| Limit                  | Value             |
| ---------------------- | ----------------- |
| ZIP archive            | 32 MiB max        |
| Decompressed data      | 64 MiB max        |
| Records per collection | 100,000 max       |
| Lines per statement    | 10,000 max        |
| Password               | 8–1024 characters |

## Restore modes

- **Merge**: newer records and deletions from the backup update matching items on this device; everything else is kept. Soft-delete history is preserved.
- **Replace**: everything on this device is deleted first, then restored from the backup. Settings are also replaced.

Restore is **atomic**: all validation, decompression and (optional) decryption happen before the IndexedDB transaction. If anything fails, no table is touched.

## Legacy dangling people

Older releases could purge a soft-deleted friend even when a live shared expense, settlement, group or quick template still referenced them, which made the backup fail validation (`sharedExpenses.people`). Import and export now heal such data instead of rejecting it: every missing referenced id becomes an anonymous deleted person with no name or contact details. The placeholder keeps history, splits and balances intact, and nothing is renamed or merged.

## Versioning

`schemaVersion` is `4`. Version 2 added an optional `people.phone`; older friends keep `phone: null` until edited. Version 3 adds weekly, yearly and custom budget periods with inclusive `startDate`/`endDate` bounds. Monthly budgets retain `startMonth`/`endMonth` and use null date bounds. Version 4 adds the immutable `statements` archive; a document without it imports with an empty archive. Schema 1–3 documents migrate on import: every record is stamped with the current version and missing new fields receive their schema defaults. Existing monthly limits and tombstones are preserved. Backups from a newer app version (`formatVersion > 1` in `meta.json`) or containing newer records are rejected as `newerVersion` rather than silently losing fields.

When the schema changes, add `this.version(n + 1)` in `src/infrastructure/storage-local/db.ts`, a matching migration in `src/core/backup/migrations.ts`, and stamp incoming sync records in `src/core/sync/engine.ts`.

## Error codes

Only stable codes reach the UI; messages never contain file names or amounts.

| Code               | Meaning                                        |
| ------------------ | ---------------------------------------------- |
| `invalidFile`      | Not a ZIP, wrong files inside, or bad envelope |
| `corrupt`          | SHA-256 checksum mismatch                      |
| `wrongPassword`    | Decryption failed                              |
| `passwordRequired` | Encrypted backup opened without a password     |
| `passwordTooShort` | Password under 8 characters                    |
| `newerVersion`     | Backup made by a newer app version             |
| `validation`       | Record data fails its Zod schema               |
| `tooLarge`         | File exceeds a size limit                      |
| `failed`           | Restore failed; nothing changed                |

## Drive storage

Backups uploaded to Google Drive live in the user's private app-data folder (`drive.appDataFolder`), tagged `kind=backup`. DhanNest can only see files it creates there. Encrypted backups are encrypted in the browser **before** upload, so Google never sees the password or the plaintext data.

## Security notes

- Backups contain all financial data. Treat a backup file like your data itself — share it only intentionally.
- Passwords are never stored; losing the password means losing the backup.
- Restoring replaces or merges live data, so export a backup first before a replace restore.
