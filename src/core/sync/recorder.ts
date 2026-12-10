/**
 * Change recording: wraps the repository ports so that, while sync is on, every write becomes an
 * operation in the outbox — inside the same unit of work as the write itself. Services and UI
 * never know sync exists. While sync is off the wrappers are a straight pass-through.
 */
import {
  SETTINGS_ID,
  type BaseEntity,
  type Clock,
  type EntityName,
  type IdGenerator,
} from '@/core/domain';
import type {
  EntityRepository,
  Repositories,
  SettingsRepository,
  SyncOp,
  SyncStorePort,
  UnitOfWork,
} from '@/core/repositories';
import { formatHlc, parseHlc, tickHlc, zeroHlc } from './hlc';
import { asRecord, changedFields, opVersion, snapshot, type PlainRecord } from './ops';

export interface RecordedChange {
  entity: EntityName;
  id: string;
  before: PlainRecord | undefined;
  /** `undefined` = the record was removed for good (hard delete or clear). */
  after: PlainRecord | undefined;
}

export interface SyncRecorder {
  isEnabled(): Promise<boolean>;
  /** Appends ops for real changes; returns how many were recorded. Call inside a unit of work. */
  record(changes: readonly RecordedChange[]): Promise<number>;
}

export function buildOp(
  change: RecordedChange,
  deviceId: string,
  hlc: string,
  opId: string,
): SyncOp | null {
  const base = { opId, deviceId, hlc, entity: change.entity, id: change.id };
  if (!change.after) {
    return change.before ? { ...base, op: 'delete', create: false, fields: [], payload: {} } : null;
  }
  const fields = changedFields(change.entity, change.before, change.after);
  if (fields.length === 0) return null;
  return {
    ...base,
    op: 'put',
    create: change.before === undefined,
    fields,
    payload: snapshot(change.entity, change.after),
  };
}

export function createSyncRecorder(deps: {
  store: SyncStorePort;
  clock: Clock;
  ids: IdGenerator;
}): SyncRecorder {
  const { store, clock, ids } = deps;
  return {
    async isEnabled() {
      return (await store.getState()).enabled;
    },
    async record(changes) {
      const state = await store.getState();
      if (!state.enabled || !state.deviceId) return 0;
      const parsed = state.hlc ? parseHlc(state.hlc) : null;
      let hlc = parsed ? { ...parsed, node: state.deviceId } : zeroHlc(state.deviceId);
      const ops: SyncOp[] = [];
      for (const change of changes) {
        hlc = tickHlc(hlc, clock.now().getTime());
        const op = buildOp(change, state.deviceId, formatHlc(hlc), ids.newId());
        if (!op) continue;
        const clocks = { ...((await store.getClocks(op.entity, op.id)) ?? {}) };
        const version = opVersion(op);
        if (op.op === 'delete') clocks.deletedAt = version;
        else for (const field of op.fields) clocks[field] = version;
        await store.putClocks(op.entity, op.id, clocks);
        ops.push(op);
      }
      if (ops.length > 0) {
        await store.appendOutbox(ops);
        await store.patchState({ hlc: formatHlc(hlc) });
      }
      return ops.length;
    },
  };
}

type WritableKeys = 'put' | 'bulkPut' | 'softDelete' | 'restore' | 'hardDelete' | 'clear';

function wrapRepository<T extends BaseEntity, R extends EntityRepository<T>>(
  repo: R,
  recorder: SyncRecorder,
  uow: UnitOfWork,
): R {
  const entity = repo.entity;
  const change = (id: string, before: T | undefined, after: T | undefined): RecordedChange => ({
    entity,
    id,
    before: before ? asRecord(before) : undefined,
    after: after ? asRecord(after) : undefined,
  });

  const overrides: Pick<EntityRepository<T>, WritableKeys> = {
    async put(record) {
      if (!(await recorder.isEnabled())) return repo.put(record);
      await uow.run(async () => {
        const before = await repo.get(record.id);
        await repo.put(record);
        await recorder.record([change(record.id, before, record)]);
      });
    },
    async bulkPut(records) {
      if (!(await recorder.isEnabled())) return repo.bulkPut(records);
      await uow.run(async () => {
        const befores = new Map(
          (await repo.getMany(records.map((record) => record.id))).map((row) => [row.id, row]),
        );
        await repo.bulkPut(records);
        await recorder.record(
          records.map((record) => change(record.id, befores.get(record.id), record)),
        );
      });
    },
    async softDelete(id, at) {
      if (!(await recorder.isEnabled())) return repo.softDelete(id, at);
      return uow.run(async () => {
        const before = await repo.get(id);
        const done = await repo.softDelete(id, at);
        if (done) await recorder.record([change(id, before, await repo.get(id))]);
        return done;
      });
    },
    async restore(id, at) {
      if (!(await recorder.isEnabled())) return repo.restore(id, at);
      return uow.run(async () => {
        const before = await repo.get(id);
        const done = await repo.restore(id, at);
        if (done) await recorder.record([change(id, before, await repo.get(id))]);
        return done;
      });
    },
    async hardDelete(ids) {
      if (!(await recorder.isEnabled())) return repo.hardDelete(ids);
      await uow.run(async () => {
        const befores = await repo.getMany(ids);
        await repo.hardDelete(ids);
        await recorder.record(befores.map((row) => change(row.id, row, undefined)));
      });
    },
    async clear() {
      if (!(await recorder.isEnabled())) return repo.clear();
      await uow.run(async () => {
        const rows = await repo.list({ includeDeleted: true });
        await repo.clear();
        await recorder.record(rows.map((row) => change(row.id, row, undefined)));
      });
    },
  };

  // A proxy keeps every specialised read (listBetween, listByGroup…) without re-declaring it.
  return new Proxy(repo, {
    get(target, property, receiver) {
      if (typeof property === 'string' && Object.hasOwn(overrides, property)) {
        return overrides[property as WritableKeys];
      }
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
}

function wrapSettings(
  repo: SettingsRepository,
  recorder: SyncRecorder,
  uow: UnitOfWork,
): SettingsRepository {
  return {
    get: () => repo.get(),
    async put(settings) {
      if (!(await recorder.isEnabled())) return repo.put(settings);
      await uow.run(async () => {
        const before = await repo.get();
        await repo.put(settings);
        await recorder.record([
          {
            entity: 'settings',
            id: SETTINGS_ID,
            before: before ? asRecord(before) : undefined,
            after: asRecord({ ...settings, id: SETTINGS_ID }),
          },
        ]);
      });
    },
    // Backup "replace" clears settings and immediately writes the restored ones (recorded).
    clear: () => repo.clear(),
  };
}

/** Repositories that record every change while sync is on. */
export function withSyncRecording(
  repos: Repositories,
  recorder: SyncRecorder,
  uow: UnitOfWork,
): Repositories {
  return {
    accounts: wrapRepository(repos.accounts, recorder, uow),
    categories: wrapRepository(repos.categories, recorder, uow),
    transactions: wrapRepository(repos.transactions, recorder, uow),
    budgets: wrapRepository(repos.budgets, recorder, uow),
    recurringRules: wrapRepository(repos.recurringRules, recorder, uow),
    templates: wrapRepository(repos.templates, recorder, uow),
    people: wrapRepository(repos.people, recorder, uow),
    groups: wrapRepository(repos.groups, recorder, uow),
    sharedExpenses: wrapRepository(repos.sharedExpenses, recorder, uow),
    settlements: wrapRepository(repos.settlements, recorder, uow),
    statements: wrapRepository(repos.statements, recorder, uow),
    settings: wrapSettings(repos.settings, recorder, uow),
  };
}
