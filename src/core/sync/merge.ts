/**
 * Deterministic per-field last-write-wins merge of one remote op into one local record.
 * Pure: the caller loads the record, its field clocks and pending local values, and persists the
 * result. Applying the same ops in any order (and more than once) converges to the same state.
 */
import type { SyncOp } from '@/core/repositories';
import { hlcToIso } from './hlc';
import { META_FIELDS, opVersion, sameValue, type PlainRecord } from './ops';

export interface FieldConflict {
  field: string;
  localValue: unknown;
  remoteValue: unknown;
  winner: 'local' | 'remote';
}

export interface MergeInput {
  record: PlainRecord | undefined;
  clocks: Record<string, string> | undefined;
  /** Version assumed for fields without a clock (see `implicitVersion`). */
  implicit: string;
  /** Latest local value per field that has not been uploaded yet (conflict detection). */
  pending?: ReadonlyMap<string, unknown>;
}

export type MergeResult =
  | {
      kind: 'write';
      record: PlainRecord;
      clocks: Record<string, string>;
      conflicts: FieldConflict[];
    }
  /** Only the field clocks change (e.g. a delete for a record purged here). */
  | { kind: 'clocks'; clocks: Record<string, string>; conflicts: FieldConflict[] }
  | { kind: 'none'; conflicts: FieldConflict[] };

const later = (a: unknown, b: string): string => (typeof a === 'string' && a > b ? a : b);

export function mergeOp(op: SyncOp, input: MergeInput): MergeResult {
  const version = opVersion(op);
  const clocks: Record<string, string> = { ...(input.clocks ?? {}) };
  const clockOf = (field: string) => clocks[field] ?? input.implicit;
  const { record } = input;

  if (op.op === 'delete') {
    if (clockOf('deletedAt') >= version) return { kind: 'none', conflicts: [] };
    clocks.deletedAt = version;
    if (!record || record.deletedAt) return { kind: 'clocks', clocks, conflicts: [] };
    const at = hlcToIso(op.hlc);
    if (clockOf('updatedAt') < version) clocks.updatedAt = version;
    return {
      kind: 'write',
      record: { ...record, deletedAt: at, updatedAt: later(record.updatedAt, at) },
      clocks,
      conflicts: [],
    };
  }

  const fields = op.fields.filter((field) => field !== 'id');

  if (!record) {
    // Known here but gone (purged, hard-deleted or cleared): only a newer restore brings it back.
    if (input.clocks) {
      const restores =
        fields.includes('deletedAt') &&
        op.payload.deletedAt == null &&
        version > clockOf('deletedAt');
      if (!restores) return { kind: 'none', conflicts: [] };
    }
    // Put ops carry the whole record, so a record can be built even if its creation op was
    // missed; fields this op did not change rank lowest until their real versions arrive.
    for (const field of Object.keys(op.payload)) {
      clocks[field] = op.create || fields.includes(field) ? version : (clocks[field] ?? '0');
    }
    return { kind: 'write', record: { ...op.payload, id: op.id }, clocks, conflicts: [] };
  }

  const next: PlainRecord = { ...record };
  const conflicts: FieldConflict[] = [];
  let wrote = false;
  let advanced = false;
  for (const field of fields) {
    const present = Object.hasOwn(op.payload, field);
    const value = present ? op.payload[field] : undefined;
    const remoteWins = version > clockOf(field);
    const pending = input.pending;
    if (!op.create && pending?.has(field) && !META_FIELDS.has(field)) {
      const mine = pending.get(field);
      if (!sameValue(mine, value)) {
        conflicts.push({
          field,
          localValue: mine,
          remoteValue: value,
          winner: remoteWins ? 'remote' : 'local',
        });
      }
    }
    if (!remoteWins) continue;
    clocks[field] = version;
    advanced = true;
    if (sameValue(next[field], value)) continue;
    wrote = true;
    if (present) next[field] = value;
    else delete next[field];
  }
  if (wrote) return { kind: 'write', record: next, clocks, conflicts };
  if (advanced) return { kind: 'clocks', clocks, conflicts };
  return { kind: 'none', conflicts };
}
