// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, type Transaction } from '@/core/domain';
import type { SyncOp } from '@/core/repositories';
import { defaultCategoryId, SAMPLE_IDS } from '@/core/services';
import {
  formatHlc,
  MAX_DRIFT_MS,
  mergeOp,
  parseHlc,
  receiveHlc,
  tickHlc,
  zeroHlc,
} from '@/core/sync';
import { decodeBatch } from '@/core/sync/codec';
import { createMemorySyncHub, type MemorySyncHub } from '@/infrastructure/sync/memory';
import { createTestServices, t } from '../helpers/services';

type Device = ReturnType<typeof createTestServices>;
const devices: Device[] = [];

afterEach(async () => {
  for (const { db } of devices.splice(0)) await db.delete();
});

async function device(
  hub: MemorySyncHub,
  options: { sampleData?: boolean; start?: string; name?: string } = {},
): Promise<Device> {
  const fixture = createTestServices(
    options.start ?? '2026-03-15T10:00:00.000Z',
    undefined,
    hub.adapter(),
  );
  devices.push(fixture);
  await fixture.services.onboarding.complete({
    locale: 'en',
    currency: 'INR',
    selfName: options.name ?? 'Me',
    sampleData: options.sampleData ?? false,
    translate: t,
    today: '2026-03-15',
  });
  return fixture;
}

function input(transaction: Transaction, note: string) {
  return {
    type: transaction.type,
    accountId: transaction.accountId,
    toAccountId: transaction.toAccountId,
    amount: transaction.amount,
    toAmount: transaction.toAmount,
    categoryId: transaction.categoryId,
    date: transaction.date,
    note,
    tags: transaction.tags,
  };
}

async function plainExpenses(fixture: Device): Promise<Transaction[]> {
  return (await fixture.services.repos.transactions.list()).filter(
    (row) => row.type === 'expense' && !row.sharedExpenseId && !row.settlementId,
  );
}

describe('hybrid logical clock', () => {
  it('stays monotonic, orders as strings and observes remote clocks within bounds', () => {
    const a1 = tickHlc(zeroHlc('device-a'), 1000);
    const a2 = tickHlc(a1, 1000);
    const a3 = tickHlc(a2, 500); // wall clock went backwards
    const strings = [a1, a2, a3].map(formatHlc);
    expect([...strings].sort()).toEqual(strings);
    expect(a3).toEqual({ wall: 1000, counter: 2, node: 'device-a' });

    const observed = receiveHlc(a3, { wall: 5000, counter: 7, node: 'device-b' }, 1200);
    expect(observed).toEqual({ wall: 5000, counter: 8, node: 'device-a' });
    expect(parseHlc(formatHlc(observed))).toEqual(observed);

    const clamped = receiveHlc(a3, { wall: 10 * MAX_DRIFT_MS, counter: 0, node: 'x' }, 1200);
    expect(clamped.wall).toBe(1200 + MAX_DRIFT_MS);
    expect(parseHlc('not-a-clock')).toBeNull();
  });
});

describe('per-field merge', () => {
  const at = (iso: string, node = 'dev-b') =>
    formatHlc({ wall: Date.parse(iso), counter: 0, node });
  const record = {
    id: 'r1',
    note: 'local',
    amount: 100,
    createdAt: '2026-03-15T09:00:00.000Z',
    updatedAt: '2026-03-15T10:00:00.000Z',
    deletedAt: null,
  };
  const { id: _id, ...payload } = record;
  const op = (over: Partial<SyncOp> = {}): SyncOp => ({
    opId: 'op-1',
    deviceId: 'dev-b',
    hlc: at('2026-03-15T11:00:00Z'),
    entity: 'transactions',
    id: 'r1',
    op: 'put',
    create: false,
    fields: ['note', 'updatedAt'],
    payload: { ...payload, note: 'remote', updatedAt: '2026-03-15T11:00:00.000Z' },
    ...over,
  });
  const localClock = `1${at('2026-03-15T10:30:00Z', 'dev-a')}#x`;

  it('takes newer remote fields and keeps newer local ones', () => {
    const newer = mergeOp(op(), { record, clocks: { note: localClock }, implicit: '0' });
    expect(newer.kind).toBe('write');
    if (newer.kind === 'write') expect(newer.record.note).toBe('remote');

    const older = mergeOp(op({ hlc: at('2026-03-15T10:10:00Z') }), {
      record,
      clocks: { note: localClock, updatedAt: localClock },
      implicit: '0',
    });
    expect(older.kind).toBe('none');
  });

  it('lets any edit beat a creation of the same id', () => {
    const creation = op({ create: true, hlc: at('2026-03-20T00:00:00Z'), fields: ['note'] });
    expect(mergeOp(creation, { record, clocks: { note: localClock }, implicit: '0' }).kind).toBe(
      'none',
    );
  });

  it('reports a concurrent edit of the same field', () => {
    const result = mergeOp(op(), {
      record,
      clocks: { note: localClock },
      implicit: '0',
      pending: new Map<string, unknown>([
        ['note', 'local'],
        ['updatedAt', '2026-03-15T10:30:00.000Z'],
      ]),
    });
    expect(result.conflicts).toEqual([
      { field: 'note', localValue: 'local', remoteValue: 'remote', winner: 'remote' },
    ]);
  });

  it('builds a record from an edit when its creation was missed, but never resurrects removed ones', () => {
    const built = mergeOp(op(), { record: undefined, clocks: undefined, implicit: '' });
    expect(built.kind).toBe('write');
    if (built.kind === 'write') {
      expect(built.record).toMatchObject({ id: 'r1', note: 'remote', amount: 100 });
      expect(built.clocks.amount).toBe('0');
    }
    const removedHere = { deletedAt: `1${at('2026-03-15T10:45:00Z', 'dev-a')}#y` };
    expect(mergeOp(op(), { record: undefined, clocks: removedHere, implicit: '' }).kind).toBe(
      'none',
    );
  });

  it('applies deletes once and remembers them for records missing here', () => {
    const remove = op({ op: 'delete', fields: [], payload: {} });
    const deleted = mergeOp(remove, { record, clocks: {}, implicit: '0' });
    expect(deleted.kind).toBe('write');
    if (deleted.kind === 'write') expect(deleted.record.deletedAt).toBe('2026-03-15T11:00:00.000Z');
    const remembered = mergeOp(remove, { record: undefined, clocks: undefined, implicit: '' });
    expect(remembered.kind).toBe('clocks');
  });
});

describe('sync between devices', () => {
  it('joins without overwriting established data, then syncs edits both ways', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub, { sampleData: true, name: 'Asha' });
    a.tick(60_000);
    await a.services.categories.update(defaultCategoryId('food'), { name: 'Meals' });
    const enabled = await a.services.sync.enable();
    expect(enabled.joined).toBe(false);
    expect(enabled.pushed).toBeGreaterThan(0);
    expect(await a.store.countOutbox()).toBe(0);

    // A device set up later has pristine defaults; they must not win over A's edit.
    const b = await device(hub, { start: '2026-03-16T10:00:00.000Z', name: 'Bala' });
    const joined = await b.services.sync.enable();
    expect(joined.joined).toBe(true);
    expect((await b.services.repos.categories.get(defaultCategoryId('food')))?.name).toBe('Meals');
    const aIds = (await a.services.repos.transactions.list()).map((row) => row.id).sort();
    expect((await b.services.repos.transactions.list()).map((row) => row.id).sort()).toEqual(aIds);

    const [target] = await plainExpenses(b);
    expect(target).toBeDefined();
    if (!target) return;
    b.tick(60_000);
    await b.services.transactions.update(target.id, input(target, 'Edited on B'));
    expect((await b.services.sync.status()).pending).toBeGreaterThan(0);
    await b.services.sync.syncNow();
    const pulled = await a.services.sync.syncNow();
    expect(pulled.applied).toBeGreaterThan(0);
    expect((await a.services.repos.transactions.get(target.id))?.note).toBe('Edited on B');

    // B's own "me" arrives on A; several self records count as one person.
    const selves = (await a.services.repos.people.list()).filter((person) => person.isSelf);
    expect(selves.length).toBe(2);
  });

  it('upgrades schema 1 records arriving from an older device', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub);
    await a.services.sync.enable();
    a.tick(60_000);
    const friend = await a.services.people.create({
      name: 'Old friend',
      email: 'old@example.com',
    });
    const pending = (await a.store.listOutbox()).filter(
      (op) => op.entity === 'people' && op.id === friend.id,
    );
    if (pending.length === 0) throw new Error('no person op recorded');
    await a.store.removeOutbox(pending.map((op) => op.opId));
    await a.store.appendOutbox(
      pending.map((op) => {
        const payload = { ...op.payload, schemaVersion: 1 };
        delete (payload as { phone?: unknown }).phone;
        return { ...op, fields: op.fields.filter((field) => field !== 'phone'), payload };
      }),
    );
    await a.services.sync.syncNow();

    const b = await device(hub, { start: '2026-03-17T10:00:00.000Z' });
    await b.services.sync.enable();
    const received = await b.services.repos.people.get(friend.id);
    expect(received?.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(received?.phone).toBeNull();
    expect(received?.email).toBe('old@example.com');
  });

  it('propagates deletes and never resurrects a record purged on another device', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub, { sampleData: true });
    await a.services.sync.enable();
    const b = await device(hub);
    await b.services.sync.enable();
    const [first, second] = await plainExpenses(a);
    if (!first || !second) throw new Error('sample data changed');

    a.tick(60_000);
    await a.services.transactions.remove(first.id);
    await a.services.sync.syncNow();
    await b.services.sync.syncNow();
    expect((await b.services.repos.transactions.get(first.id))?.deletedAt).not.toBeNull();

    // B edits `second` offline; A deletes and purges it before B's edit arrives.
    b.tick(30_000);
    await b.services.transactions.update(second.id, input(second, 'late edit'));
    a.tick(120_000);
    await a.services.transactions.remove(second.id);
    await a.services.sync.syncNow();
    expect(await a.services.maintenance.purgeDeleted()).toBeGreaterThan(0);
    await b.services.sync.syncNow();
    await a.services.sync.syncNow();
    expect(await a.services.repos.transactions.get(second.id)).toBeUndefined();
    expect((await b.services.repos.transactions.get(second.id))?.deletedAt).not.toBeNull();
  });

  it('keeps the newest of concurrent edits, reports the conflict and resolves it', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub, { sampleData: true });
    await a.services.sync.enable();
    const b = await device(hub);
    await b.services.sync.enable();
    const [target] = await plainExpenses(a);
    if (!target) throw new Error('sample data changed');

    a.tick(60_000);
    await a.services.transactions.update(target.id, input(target, 'from A'));
    b.tick(120_000);
    await b.services.transactions.update(target.id, input(target, 'from B'));
    await a.services.sync.syncNow();
    const onB = await b.services.sync.syncNow();
    expect(onB.conflicts).toBe(1);
    await a.services.sync.syncNow();
    expect((await a.services.repos.transactions.get(target.id))?.note).toBe('from B');
    expect((await b.services.repos.transactions.get(target.id))?.note).toBe('from B');

    const [conflict] = await b.services.sync.listConflicts();
    expect(conflict).toMatchObject({
      field: 'note',
      localValue: 'from B',
      remoteValue: 'from A',
      winner: 'local',
    });
    if (!conflict) return;
    b.tick(60_000);
    await b.services.sync.resolveConflict(conflict.id, 'theirs');
    await b.services.sync.syncNow();
    await a.services.sync.syncNow();
    expect((await a.services.repos.transactions.get(target.id))?.note).toBe('from A');
    expect((await b.services.repos.transactions.get(target.id))?.note).toBe('from A');
    expect(await b.services.sync.listConflicts()).toEqual([]);
  });

  it('encrypts batches and needs the same passphrase on every device', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub, { sampleData: true });
    await a.services.sync.enable({ passphrase: 'correct horse battery' });
    const [batch] = [...hub.batches.values()];
    if (!batch) throw new Error('no batch uploaded');
    await expect(decodeBatch(batch.bytes, null)).rejects.toMatchObject({
      code: 'passphraseRequired',
    });

    const b = await device(hub);
    await expect(b.services.sync.enable()).rejects.toMatchObject({ code: 'passphraseRequired' });
    expect((await b.services.sync.status()).enabled).toBe(false);
    await expect(b.services.sync.enable({ passphrase: 'wrong passphrase' })).rejects.toMatchObject({
      code: 'passphraseWrong',
    });
    expect((await b.services.sync.status()).enabled).toBe(false);
    await expect(b.services.sync.enable({ passphrase: 'short' })).rejects.toMatchObject({
      code: 'passphraseTooShort',
    });

    await b.services.sync.enable({ passphrase: 'correct horse battery' });
    expect((await b.services.repos.transactions.list()).length).toBeGreaterThan(0);
    expect((await b.services.sync.status()).needsPassphrase).toBe(false);
    b.services.sync.setPassphrase(null);
    expect((await b.services.sync.status()).needsPassphrase).toBe(true);
    await expect(b.services.sync.syncNow()).rejects.toMatchObject({ code: 'passphraseRequired' });
    expect((await b.services.sync.status()).lastError).toBe('passphraseRequired');
  });

  it('syncs data settings but keeps device preferences local', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub);
    a.tick(1000);
    await a.services.settings.update({
      theme: 'dark',
      exchangeRates: [{ from: 'USD', to: 'INR', rate: '83.25' }],
    });
    await a.services.sync.enable();
    const b = await device(hub, { start: '2026-03-17T10:00:00.000Z' });
    await b.services.sync.enable();
    const settings = await b.services.settings.get();
    expect(settings.exchangeRates).toEqual([{ from: 'USD', to: 'INR', rate: '83.25' }]);
    expect(settings.theme).toBe('system');
  });

  it('removes sample data everywhere and does not duplicate recurring occurrences', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub, { sampleData: true });
    await a.services.sync.enable();
    const b = await device(hub);
    await b.services.sync.enable();

    // Both devices materialize the same due occurrences independently.
    await a.services.recurring.materializeDue('2026-05-20');
    await b.services.recurring.materializeDue('2026-05-20');
    await a.services.sync.syncNow();
    await b.services.sync.syncNow();
    await a.services.sync.syncNow();
    const occurrences = async (fixture: Device) =>
      (await fixture.services.repos.transactions.list())
        .filter((row) => row.recurringRuleId === SAMPLE_IDS.rent)
        .map((row) => row.id)
        .sort();
    const onA = await occurrences(a);
    expect(onA.length).toBeGreaterThan(1);
    expect(await occurrences(b)).toEqual(onA);

    a.tick(60_000);
    await a.services.sampleData.remove();
    await a.services.sync.syncNow();
    await b.services.sync.syncNow();
    expect(await b.services.sampleData.has()).toBe(false);
  });

  it('records nothing while off and reports sign-in problems', async () => {
    const hub = createMemorySyncHub();
    const a = await device(hub, { sampleData: true });
    expect(await a.store.countOutbox()).toBe(0);
    await expect(a.services.sync.syncNow()).rejects.toMatchObject({ code: 'notEnabled' });
    await a.services.sync.enable();
    const adapter = hub.adapter();
    const b = createTestServices('2026-03-15T10:00:00.000Z', undefined, adapter);
    devices.push(b);
    await b.services.onboarding.complete({
      locale: 'en',
      currency: 'INR',
      sampleData: false,
      translate: t,
      today: '2026-03-15',
    });
    await b.services.sync.enable();
    adapter.setConnected(false);
    await expect(b.services.sync.syncNow()).rejects.toMatchObject({ code: 'signedOut' });
    expect((await b.services.sync.status()).lastError).toBe('signedOut');
    await b.services.sync.disable();
    expect(await b.services.sync.status()).toMatchObject({ enabled: false, pending: 0 });
  });
});
