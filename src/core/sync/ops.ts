/**
 * Pure helpers for building and comparing sync operations. Kept free of compression and crypto so
 * the change recorder (on every write) stays tiny; the transport codec lives in `codec.ts`.
 */
import { DEVICE_LOCAL_SETTINGS, type EntityName } from '@/core/domain';
import type { SyncOp } from '@/core/repositories';
import { hlcAt } from './hlc';

/** Fields that change on every edit; never reported as conflicts. */
export const META_FIELDS: ReadonlySet<string> = new Set([
  'createdAt',
  'updatedAt',
  'schemaVersion',
]);
const DEVICE_LOCAL: ReadonlySet<string> = new Set<string>(DEVICE_LOCAL_SETTINGS);

export type PlainRecord = Record<string, unknown>;

export const asRecord = (value: object): PlainRecord => value as PlainRecord;

export function isSyncedField(entity: EntityName, field: string): boolean {
  if (field === 'id') return false;
  return entity !== 'settings' || !DEVICE_LOCAL.has(field);
}

/** The record as it travels: no `id` (it is on the op), no device-local settings. */
export function snapshot(entity: EntityName, record: PlainRecord): PlainRecord {
  const out: PlainRecord = {};
  for (const [field, value] of Object.entries(record)) {
    if (value !== undefined && isSyncedField(entity, field)) out[field] = value;
  }
  return out;
}

/** JSON with sorted keys, so equal values compare equal regardless of key order. */
export function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as PlainRecord)
    .filter(([, child]) => child !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${stableStringify(child)}`).join(',')}}`;
}

export function sameValue(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

export function changedFields(
  entity: EntityName,
  before: PlainRecord | undefined,
  after: PlainRecord,
): string[] {
  const fields = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
  return [...fields]
    .filter((field) => isSyncedField(entity, field) && !sameValue(before?.[field], after[field]))
    .sort();
}

/**
 * Last-write-wins version of an op. Creations sort below every edit ('0…' < '1…'): when two
 * devices create the same id (default categories, recurring occurrences, sample data) the
 * creations compete only with each other, and any real edit or delete wins.
 */
export function opVersion(op: Pick<SyncOp, 'create' | 'hlc' | 'opId'>): string {
  return `${op.create ? '0' : '1'}${op.hlc}#${op.opId}`;
}

/**
 * Version assumed for fields that have no clock yet — data that predates sync on this device.
 * Untouched records rank as creations; edited ones by their `updatedAt`. Settings rank lowest so
 * a fresh device adopts the synced preferences (currency, rates…) instead of its defaults.
 */
export function implicitVersion(
  entity: EntityName,
  record: PlainRecord | undefined,
  node: string,
): string {
  if (!record || entity === 'settings') return '';
  const { createdAt, updatedAt } = record;
  if (typeof updatedAt !== 'string' || createdAt === updatedAt) return '0';
  return `1${hlcAt(updatedAt, node)}#`;
}

export function recordKey(entity: EntityName, id: string): string {
  return `${entity}:${id}`;
}

export const MIN_PASSPHRASE_LENGTH = 8;

export function isValidPassphrase(passphrase: string): boolean {
  return passphrase.length >= MIN_PASSPHRASE_LENGTH && passphrase.length <= 1024;
}
