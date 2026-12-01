import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from '@/core/domain';
import { BackupError } from './errors';
import { documentSchema, type BackupDocument } from './format';

/**
 * v1 is the first portable format. Future schema bumps must add a sequential migration here
 * together with the Dexie migration. Verify the original checksum BEFORE calling this.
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
  return result.data;
}
