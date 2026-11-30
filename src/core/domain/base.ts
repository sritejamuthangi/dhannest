import { z } from 'zod';

/**
 * Current record schema version. Bump when the shape of any persisted entity changes, add a
 * Dexie version in storage-local/db.ts and a migration in core/backup/migrations.ts.
 */
export const CURRENT_SCHEMA_VERSION = 1;

export interface BaseEntity {
  /** UUID */
  readonly id: string;
  /** ISO 8601 UTC timestamp */
  createdAt: string;
  updatedAt: string;
  /** Soft-delete tombstone; null while the record is alive. */
  deletedAt: string | null;
  schemaVersion: number;
}

export const idSchema = z.guid();
export const timestampSchema = z.iso.datetime({ offset: true });

export const baseEntitySchema = z.object({
  id: idSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
  schemaVersion: z.int().min(1),
});

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

export function newBase(id: string, now: Date): BaseEntity {
  const iso = now.toISOString();
  return {
    id,
    createdAt: iso,
    updatedAt: iso,
    deletedAt: null,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

export function isAlive(entity: Pick<BaseEntity, 'deletedAt'>): boolean {
  return entity.deletedAt === null;
}

/** Strips base fields so a record can be compared/edited as plain data. */
export type EntityData<T extends BaseEntity> = Omit<T, keyof BaseEntity>;
