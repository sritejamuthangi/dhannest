import { z } from 'zod';
import {
  accountSchema,
  budgetSchema,
  categorySchema,
  groupSchema,
  personSchema,
  recurringRuleSchema,
  settingsSchema,
  settlementSchema,
  sharedExpenseSchema,
  statementSchema,
  templateSchema,
  timestampSchema,
  transactionSchema,
} from '@/core/domain';

export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;
export const MAX_DATA_BYTES = 64 * 1024 * 1024;
export const MAX_RECORDS = 100_000;

/** An allowlist of portable records. Device IDs, tokens, cache and sync cursors are excluded. */
export const backupDataSchema = z.strictObject({
  accounts: z.array(accountSchema.strict()).max(MAX_RECORDS),
  categories: z.array(categorySchema.strict()).max(MAX_RECORDS),
  transactions: z.array(transactionSchema.strict()).max(MAX_RECORDS),
  budgets: z.array(budgetSchema.strict()).max(MAX_RECORDS),
  recurringRules: z.array(recurringRuleSchema.strict()).max(MAX_RECORDS),
  templates: z.array(templateSchema.strict()).max(MAX_RECORDS),
  people: z.array(personSchema.strict()).max(MAX_RECORDS),
  groups: z.array(groupSchema.strict()).max(MAX_RECORDS),
  sharedExpenses: z.array(sharedExpenseSchema.strict()).max(MAX_RECORDS),
  settlements: z.array(settlementSchema.strict()).max(MAX_RECORDS),
  // Absent in schema 3 and older backups; migrated to an empty archive on import.
  statements: z.array(statementSchema.strict()).max(MAX_RECORDS).default([]),
  settings: z.array(settingsSchema.strict()).max(1),
});
export type BackupData = z.infer<typeof backupDataSchema>;

export const COLLECTIONS = [
  'accounts',
  'categories',
  'transactions',
  'budgets',
  'recurringRules',
  'templates',
  'people',
  'groups',
  'sharedExpenses',
  'settlements',
  'statements',
] as const;

export const documentSchema = z.strictObject({
  // Migrations read older documents; `migrateDocument` rejects newer ones before this parse.
  schemaVersion: z.int().positive(),
  appVersion: z.string().min(1).max(80),
  exportedAt: timestampSchema,
  data: backupDataSchema,
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
});
export type BackupDocument = z.infer<typeof documentSchema>;

export const KDF_ITERATIONS = 600_000;
export const cipherSchema = z.strictObject({
  algorithm: z.literal('AES-256-GCM'),
  kdf: z.literal('PBKDF2-SHA-256'),
  iterations: z.literal(KDF_ITERATIONS),
  salt: z.string().regex(/^[A-Za-z0-9+/]{22}==$/),
  iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
});
export type CipherInfo = z.infer<typeof cipherSchema>;

export const metaSchema = z.discriminatedUnion('encrypted', [
  z.strictObject({
    format: z.literal('dhannest-backup'),
    formatVersion: z.literal(1),
    encrypted: z.literal(false),
    dataFile: z.literal('data.json'),
  }),
  z.strictObject({
    format: z.literal('dhannest-backup'),
    formatVersion: z.literal(1),
    encrypted: z.literal(true),
    dataFile: z.literal('data.enc'),
    cipher: cipherSchema,
  }),
]);
export type BackupMeta = z.infer<typeof metaSchema>;

export type RestoreMode = 'merge' | 'replace';
export interface BackupExportOptions {
  appVersion: string;
  password?: string;
}

/** Stable JSON for checksums and deterministic ties. Arrays retain their semantic order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
    .join(',')}}`;
}
