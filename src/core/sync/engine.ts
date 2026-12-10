/**
 * Sync engine: pull remote batches, merge them field by field, then push the local outbox.
 * Loaded on demand (compression + crypto stay out of the app shell). Network and crypto work
 * happens outside IndexedDB transactions; each apply/upload bookkeeping step is one unit of work.
 */
import {
  CURRENT_SCHEMA_VERSION,
  ENTITY_NAMES,
  ENTITY_SCHEMAS,
  SETTINGS_ID,
  type Clock,
  type EntityName,
  type IdGenerator,
} from '@/core/domain';
import {
  DriveError,
  INITIAL_SYNC_STATE,
  repositoryFor,
  SyncError,
  type Repositories,
  type SyncAdapter,
  type SyncConflict,
  type SyncOp,
  type SyncStorePort,
  type UnitOfWork,
} from '@/core/repositories';
import {
  createSyncCipher,
  decodeBatch,
  encodeBatch,
  MAX_BATCH_OPS,
  type SyncCipher,
} from './codec';
import { formatHlc, hlcAt, parseHlc, receiveHlc, zeroHlc, type Hlc } from './hlc';
import { mergeOp } from './merge';
import { asRecord, implicitVersion, opVersion, recordKey, snapshot, type PlainRecord } from './ops';

export interface SyncRunResult {
  /** Remote changes written on this device. */
  applied: number;
  /** Local changes uploaded. */
  pushed: number;
  /** New conflicts that need a decision. */
  conflicts: number;
  /** Data from other devices already existed when sync was turned on. */
  joined: boolean;
}

export interface SyncEngineDeps {
  store: SyncStorePort;
  adapter: SyncAdapter;
  /** Plain repositories: changes coming from other devices must not be recorded again. */
  rawRepos: Repositories;
  /** Recording repositories, for local decisions (resolving a conflict). */
  repos: Repositories;
  uow: UnitOfWork;
  clock: Clock;
  ids: IdGenerator;
  passphrase: () => string | null;
}

const MAX_DEFERRED = 5000;
const MAX_PUSH_ROUNDS = 100;

export function toSyncError(error: unknown): SyncError {
  if (error instanceof SyncError) return error;
  if (error instanceof DriveError) {
    switch (error.code) {
      case 'offline':
        return new SyncError('offline');
      case 'expired':
      case 'denied':
      case 'popupBlocked':
        return new SyncError('signedOut');
      case 'quota':
        return new SyncError('quota');
      case 'rateLimit':
        return new SyncError('rateLimit');
      default:
        return new SyncError('generic');
    }
  }
  return new SyncError('generic');
}

const compareOps = (a: SyncOp, b: SyncOp) =>
  a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : a.opId < b.opId ? -1 : a.opId > b.opId ? 1 : 0;

export function createSyncEngine(deps: SyncEngineDeps) {
  const { store, adapter, rawRepos, repos, uow, clock, ids } = deps;
  let cached: { passphrase: string; cipher: SyncCipher } | null = null;

  function cipher(): SyncCipher | null {
    const passphrase = deps.passphrase();
    if (!passphrase) return null;
    if (cached?.passphrase !== passphrase)
      cached = { passphrase, cipher: createSyncCipher(passphrase) };
    return cached.cipher;
  }

  const now = () => clock.now().toISOString();

  async function getRecord(repoSet: Repositories, entity: EntityName, id: string) {
    if (entity === 'settings') return id === SETTINGS_ID ? repoSet.settings.get() : undefined;
    return repositoryFor(repoSet, entity).get(id);
  }

  async function putRecord(
    repoSet: Repositories,
    entity: EntityName,
    value: PlainRecord,
    schemaVersion?: number,
  ) {
    // Values were validated with the entity's Zod schema by the caller.
    const record = schemaVersion === undefined ? value : { ...value, schemaVersion };
    if (entity === 'settings') await repoSet.settings.put(record as never);
    else await repositoryFor(repoSet, entity).put(record as never);
  }

  /** Downloads every batch this device has not applied yet, contiguous per device. */
  async function download(ownDeviceId: string, cursors: Record<string, number>) {
    const refs = (await adapter.listBatches()).filter((ref) => ref.deviceId !== ownDeviceId);
    const byDevice = new Map<string, typeof refs>();
    for (const ref of refs)
      byDevice.set(ref.deviceId, [...(byDevice.get(ref.deviceId) ?? []), ref]);
    const nextCursors = { ...cursors };
    const ops: SyncOp[] = [];
    let batches = 0;
    const activeCipher = cipher();
    for (const [device, list] of byDevice) {
      list.sort((a, b) => a.seq - b.seq);
      let expected = (nextCursors[device] ?? 0) + 1;
      for (const ref of list) {
        if (ref.seq < expected) continue;
        if (ref.seq > expected) break; // wait for the missing batch
        const batch = await decodeBatch(await adapter.readBatch(ref), activeCipher);
        if (batch.deviceId !== device || batch.seq !== ref.seq) break;
        ops.push(...batch.ops.filter((op) => op.deviceId === device));
        nextCursors[device] = ref.seq;
        expected = ref.seq + 1;
        batches++;
      }
    }
    return { ops, cursors: nextCursors, batches };
  }

  /** Pending local values per record, so concurrent edits of the same field are reported. */
  async function pendingValues(): Promise<Map<string, Map<string, unknown>>> {
    const pending = new Map<string, Map<string, unknown>>();
    for (const op of await store.listOutbox()) {
      if (op.op !== 'put') continue;
      const key = recordKey(op.entity, op.id);
      const fields = pending.get(key) ?? new Map<string, unknown>();
      for (const field of op.fields) fields.set(field, op.payload[field]);
      pending.set(key, fields);
    }
    return pending;
  }

  async function pull(): Promise<{ applied: number; conflicts: number; batches: number }> {
    const state = await store.getState();
    const deviceId = state.deviceId;
    if (!deviceId) throw new SyncError('notEnabled');
    const downloaded = await download(deviceId, state.cursors);
    const pending = await pendingValues();
    let applied = 0;
    let conflictCount = 0;

    await uow.run(async () => {
      const byId = new Map<string, SyncOp>();
      for (const op of [...(await store.listDeferred()), ...downloaded.ops]) byId.set(op.opId, op);
      const ops = [...byId.values()].sort(compareOps);
      const deferred: SyncOp[] = [];
      const conflicts: SyncConflict[] = [];
      let hlc: Hlc = (state.hlc ? parseHlc(state.hlc) : null) ?? zeroHlc(deviceId);
      const nowMs = clock.now().getTime();

      for (const op of ops) {
        const remote = parseHlc(op.hlc);
        if (remote) hlc = receiveHlc(hlc, remote, nowMs);
        if (op.entity === 'settings' && op.id !== SETTINGS_ID) continue;
        const current = await getRecord(rawRepos, op.entity, op.id);
        const record = current ? asRecord(current) : undefined;
        const result = mergeOp(op, {
          record,
          clocks: await store.getClocks(op.entity, op.id),
          implicit: implicitVersion(op.entity, record, deviceId),
          pending: pending.get(recordKey(op.entity, op.id)),
        });
        for (const conflict of result.conflicts) {
          conflicts.push({
            id: `${op.entity}:${op.id}:${conflict.field}`,
            entity: op.entity,
            recordId: op.id,
            field: conflict.field,
            localValue: conflict.localValue,
            remoteValue: conflict.remoteValue,
            winner: conflict.winner,
            detectedAt: now(),
          });
        }
        if (result.kind === 'none') continue;
        if (result.kind === 'clocks') {
          await store.putClocks(op.entity, op.id, result.clocks);
          continue;
        }
        const candidate =
          op.entity === 'settings' ? { ...result.record, id: SETTINGS_ID } : result.record;
        const parsed = ENTITY_SCHEMAS[op.entity].safeParse(candidate);
        if (!parsed.success) {
          // Usually written by a newer app version; retried after every update.
          deferred.push(op);
          continue;
        }
        // Older devices omit phone or budget date bounds: schema defaults normalize on write.
        await putRecord(rawRepos, op.entity, asRecord(parsed.data), CURRENT_SCHEMA_VERSION);
        await store.putClocks(op.entity, op.id, result.clocks);
        applied++;
      }

      await store.replaceDeferred(deferred.slice(-MAX_DEFERRED));
      if (conflicts.length > 0) await store.addConflicts(conflicts);
      conflictCount = conflicts.length;
      await store.patchState({ cursors: downloaded.cursors, hlc: formatHlc(hlc) });
    });

    return { applied, conflicts: conflictCount, batches: downloaded.batches };
  }

  /**
   * After joining: uploads every local value that the other devices do not have yet — records
   * created here, and fields edited here more recently than the synced copy.
   */
  async function baseline(): Promise<number> {
    let count = 0;
    await uow.run(async () => {
      const state = await store.getState();
      const deviceId = state.deviceId;
      if (!deviceId) throw new SyncError('notEnabled');
      let hlc: Hlc = (state.hlc ? parseHlc(state.hlc) : null) ?? zeroHlc(deviceId);
      const nowMs = clock.now().getTime();
      const ops: SyncOp[] = [];
      for (const entity of ENTITY_NAMES) {
        const rows: object[] =
          entity === 'settings'
            ? [await rawRepos.settings.get()].filter((row): row is NonNullable<typeof row> => !!row)
            : await repositoryFor(rawRepos, entity).list({ includeDeleted: true });
        for (const row of rows) {
          const record = asRecord(row);
          const id = String(record.id);
          const clocks = { ...((await store.getClocks(entity, id)) ?? {}) };
          const payload = snapshot(entity, record);
          const missing = Object.keys(payload).filter((field) => clocks[field] === undefined);
          if (missing.length === 0) continue;
          const pristine = entity !== 'settings' && record.createdAt === record.updatedAt;
          const create = pristine && Object.keys(clocks).length === 0;
          const at = String((pristine ? record.createdAt : record.updatedAt) ?? '');
          const op: SyncOp = {
            opId: ids.newId(),
            deviceId,
            hlc: hlcAt(at, deviceId),
            entity,
            id,
            op: 'put',
            create,
            fields: missing.sort(),
            payload,
          };
          const version = opVersion(op);
          for (const field of missing) clocks[field] = version;
          await store.putClocks(entity, id, clocks);
          ops.push(op);
          const opHlc = parseHlc(op.hlc);
          if (opHlc) hlc = receiveHlc(hlc, opHlc, nowMs);
        }
      }
      if (ops.length > 0) await store.appendOutbox(ops);
      await store.patchState({ hlc: formatHlc(hlc) });
      count = ops.length;
    });
    return count;
  }

  async function push(): Promise<number> {
    let pushed = 0;
    for (let round = 0; round < MAX_PUSH_ROUNDS; round++) {
      const state = await store.getState();
      if (!state.deviceId) throw new SyncError('notEnabled');
      const ops = await store.listOutbox(MAX_BATCH_OPS);
      if (ops.length === 0) break;
      const activeCipher = cipher();
      if (state.encrypted && !activeCipher) throw new SyncError('passphraseRequired');
      const seq = state.seq + 1;
      const bytes = await encodeBatch({
        deviceId: state.deviceId,
        seq,
        createdAt: now(),
        ops,
        cipher: state.encrypted ? activeCipher : null,
      });
      await adapter.writeBatch({ deviceId: state.deviceId, seq, bytes });
      await uow.run(async () => {
        await store.removeOutbox(ops.map((op) => op.opId));
        await store.patchState({ seq });
      });
      pushed += ops.length;
    }
    return pushed;
  }

  return {
    /** Turns sync on: pull what exists, upload what is new here, then upload the outbox. */
    async enable(options: { encrypted: boolean }): Promise<SyncRunResult> {
      if (!adapter.isConfigured()) throw new SyncError('notConfigured');
      if (!adapter.isConnected()) throw new SyncError('signedOut');
      if (options.encrypted && !cipher()) throw new SyncError('passphraseRequired');
      await store.reset();
      const deviceId = ids.newId();
      await store.patchState({
        ...INITIAL_SYNC_STATE,
        enabled: true,
        deviceId,
        hlc: formatHlc(zeroHlc(deviceId)),
        encrypted: options.encrypted,
      });
      try {
        const pulled = await pull();
        await baseline();
        const pushed = await push();
        await store.patchState({ lastSyncedAt: now(), lastError: null });
        return {
          applied: pulled.applied,
          pushed,
          conflicts: pulled.conflicts,
          joined: pulled.batches > 0,
        };
      } catch (error) {
        // Never leave a half-joined device behind: nothing was uploaded for its own data yet.
        await store.reset();
        throw toSyncError(error);
      }
    },

    async disable(): Promise<void> {
      await store.reset();
    },

    async syncNow(): Promise<SyncRunResult> {
      const state = await store.getState();
      if (!state.enabled) throw new SyncError('notEnabled');
      try {
        if (!adapter.isConnected()) throw new SyncError('signedOut');
        if (state.encrypted && !cipher()) throw new SyncError('passphraseRequired');
        const pulled = await pull();
        const pushed = await push();
        await store.patchState({ lastSyncedAt: now(), lastError: null });
        return { applied: pulled.applied, pushed, conflicts: pulled.conflicts, joined: false };
      } catch (error) {
        const syncError = toSyncError(error);
        await store.patchState({ lastError: syncError.code });
        throw syncError;
      }
    },

    /** Keeps one side of a conflict; the kept value is recorded as a new edit so it wins everywhere. */
    async resolveConflict(conflictId: string, choice: 'mine' | 'theirs'): Promise<void> {
      const conflict = (await store.listConflicts()).find((row) => row.id === conflictId);
      if (!conflict) return;
      const alreadyApplied = (choice === 'mine') === (conflict.winner === 'local');
      await uow.run(async () => {
        if (!alreadyApplied) {
          const current = await getRecord(repos, conflict.entity, conflict.recordId);
          if (current) {
            const value = choice === 'mine' ? conflict.localValue : conflict.remoteValue;
            const next: PlainRecord = { ...asRecord(current), updatedAt: now() };
            if (value === undefined) delete next[conflict.field];
            else next[conflict.field] = value;
            const parsed = ENTITY_SCHEMAS[conflict.entity].safeParse(next);
            if (parsed.success)
              await putRecord(
                repos,
                conflict.entity,
                asRecord(parsed.data),
                CURRENT_SCHEMA_VERSION,
              );
          }
        }
        await store.removeConflict(conflictId);
      });
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
