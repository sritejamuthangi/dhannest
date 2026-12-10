import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION, ENTITY_NAMES } from '@/core/domain';
import { BackupError } from './errors';
import { documentSchema, type BackupDocument } from './format';

/**
 * Upgrades portable documents to the current record schema. Verify the original checksum
 * BEFORE calling this. Newer documents and newer records are rejected instead of silently
 * losing fields written by a newer app version.
 *
 * v2: people gain an optional phone number (`null` for existing friends).
 * v3: budgets gain weekly/yearly/custom periods and nullable date bounds; old budgets stay monthly.
 */
export function migrateDocument(input: unknown): BackupDocument {
  const header = z.object({ schemaVersion: z.int().positive() }).safeParse(input);
  if (!header.success) throw new BackupError('invalidFile');
  if (header.data.schemaVersion > CURRENT_SCHEMA_VERSION) throw new BackupError('newerVersion');
  const result = documentSchema.safeParse(input);
  if (!result.success) {
    // Paths only: validation diagnostics must not contain financial values or notes.
    const paths = result.error.issues
      .slice(0, 3)
      .map((issue) => issue.path.join('.'))
      .join(', ');
    throw new BackupError('validation', paths);
  }
  const document = result.data;
  for (const name of ENTITY_NAMES) {
    for (const record of document.data[name]) {
      if (record.schemaVersion > CURRENT_SCHEMA_VERSION) throw new BackupError('newerVersion');
    }
  }
  // Zod defaults fill new fields (people.phone, budget date bounds); stamp the version so
  // `validateData` and the restored database agree on the current schema.
  for (const name of ENTITY_NAMES) {
    for (const record of document.data[name]) record.schemaVersion = CURRENT_SCHEMA_VERSION;
  }
  document.schemaVersion = CURRENT_SCHEMA_VERSION;
  return document;
}
