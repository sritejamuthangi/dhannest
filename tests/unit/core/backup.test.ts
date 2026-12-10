// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { canonicalJson, MAX_BACKUP_BYTES, type BackupDocument } from '@/core/backup/format';
import { decodeBackup, verifyDocument } from '@/core/backup/archive';
import { sha256 } from '@/core/backup/crypto';
import { mergeData } from '@/core/backup/merge';
import { CURRENT_SCHEMA_VERSION, ENTITY_NAMES } from '@/core/domain';
import { balanceWithPerson, DEFAULT_CASH_ACCOUNT_ID, SAMPLE_IDS, selfIdsOf } from '@/core/services';
import { createTestServices, t } from '../helpers/services';

const fixtures: ReturnType<typeof createTestServices>[] = [];
async function fixture(sampleData = true) {
  const fixture = createTestServices();
  fixtures.push(fixture);
  await fixture.services.onboarding.complete({
    locale: 'en',
    currency: 'INR',
    selfName: 'Me',
    sampleData,
    translate: t,
    today: '2026-03-15',
  });
  return fixture;
}
afterEach(async () => {
  vi.restoreAllMocks();
  for (const { db } of fixtures.splice(0)) await db.delete();
});

async function exportDocument(services: ReturnType<typeof createTestServices>['services']) {
  const file = await services.backup.export({ appVersion: '0.1.0' });
  return { ...file, document: await services.backup.inspect(file.bytes) };
}

async function resign(document: Omit<BackupDocument, 'schemaVersion'> & { schemaVersion: number }) {
  const { checksum: _checksum, ...unsigned } = document;
  return { ...unsigned, checksum: await sha256(canonicalJson(unsigned)) };
}

describe('portable ZIP backups', () => {
  it('round-trips every table, Unicode, minor units and deletion history without device metadata', async () => {
    const { services, db, tick } = await fixture();
    await db.meta.put({ key: 'deviceId', value: 'private-device-marker' });
    const friend = await services.people.create({
      name: 'ప్రియ / 李',
      email: 'unicode-friend@example.com',
      note: 'User-owned text',
    });
    tick();
    await services.people.remove(friend.id);
    const file = await exportDocument(services);
    const files = unzipSync(file.bytes);
    expect(Object.keys(files).sort()).toEqual(['data.json', 'meta.json']);
    expect(strFromU8(files['data.json']!)).not.toContain('private-device-marker');
    expect(
      file.document.data.people.find((person) => person.id === friend.id)?.deletedAt,
    ).not.toBeNull();
    const target = await fixture(false);
    await target.services.backup.restore(file.document, 'replace');
    const restored = await exportDocument(target.services);
    expect(restored.document.data).toEqual(file.document.data);
    const { people, sharedExpenses, settlements } = restored.document.data;
    expect(
      balanceWithPerson(selfIdsOf(people), SAMPLE_IDS.ravi, sharedExpenses, settlements).get('INR'),
    ).toBe(-80000);
    expect(
      balanceWithPerson(selfIdsOf(people), SAMPLE_IDS.priya, sharedExpenses, settlements).get(
        'INR',
      ),
    ).toBe(-180000);
  });

  it('uses authenticated encryption with unique salt/IV and detects wrong passwords and tampering', async () => {
    const { services } = await fixture(false);
    const password = 'correct horse 🔐 battery';
    const first = await services.backup.export({ appVersion: '0.1.0', password });
    const second = await services.backup.export({ appVersion: '0.1.0', password });
    const files = unzipSync(first.bytes);
    expect(Object.keys(files).sort()).toEqual(['data.enc', 'meta.json']);
    expect(strFromU8(files['meta.json']!)).not.toContain('accounts');
    expect(first.bytes).not.toEqual(second.bytes);
    expect((await services.backup.inspect(first.bytes, password)).data.accounts).toHaveLength(1);
    await expect(services.backup.inspect(first.bytes)).rejects.toMatchObject({
      code: 'passwordRequired',
    });
    await expect(services.backup.inspect(first.bytes, 'wrong password')).rejects.toMatchObject({
      code: 'wrongPassword',
    });
    const encrypted = files['data.enc']!;
    encrypted[0] = (encrypted[0] ?? 0) ^ 1;
    await expect(decodeBackup(zipSync(files), password)).rejects.toMatchObject({
      code: 'wrongPassword',
    });
    await expect(
      services.backup.export({ appVersion: '0.1.0', password: 'short' }),
    ).rejects.toMatchObject({ code: 'passwordTooShort' });
  });

  it('checks integrity before preview or any write', async () => {
    const { services } = await fixture();
    const file = await exportDocument(services);
    const changed = structuredClone(file.document);
    changed.data.accounts[0]!.openingBalance++;
    await expect(services.backup.restore(changed, 'replace')).rejects.toMatchObject({
      code: 'corrupt',
    });
    expect((await exportDocument(services)).document.data).toEqual(file.document.data);
    const files = unzipSync(file.bytes);
    files['data.json'] = strToU8(JSON.stringify(changed));
    await expect(decodeBackup(zipSync(files))).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('rejects malformed archives, extra entries and oversized input', async () => {
    const { services } = await fixture(false);
    const file = await exportDocument(services);
    await expect(decodeBackup(strToU8('not a ZIP'))).rejects.toMatchObject({ code: 'invalidFile' });
    await expect(decodeBackup(new Uint8Array(MAX_BACKUP_BYTES + 1))).rejects.toMatchObject({
      code: 'tooLarge',
    });
    const files = unzipSync(file.bytes);
    await expect(
      decodeBackup(zipSync({ ...files, '../unexpected.json': strToU8('{}') })),
    ).rejects.toMatchObject({ code: 'invalidFile' });
    const meta = JSON.parse(strFromU8(files['meta.json']!)) as Record<string, unknown>;
    files['meta.json'] = strToU8(JSON.stringify({ ...meta, formatVersion: 999 }));
    await expect(decodeBackup(zipSync(files))).rejects.toMatchObject({ code: 'newerVersion' });
  });

  it.each([
    [
      'unsafe money',
      (doc: BackupDocument) => {
        doc.data.accounts[0]!.openingBalance = Number.MAX_SAFE_INTEGER + 1;
      },
    ],
    [
      'fractional money',
      (doc: BackupDocument) => {
        doc.data.accounts[0]!.openingBalance = 0.25;
      },
    ],
    [
      'duplicate IDs',
      (doc: BackupDocument) => {
        doc.data.accounts.push(doc.data.accounts[0]!);
      },
    ],
    [
      'missing account',
      (doc: BackupDocument) => {
        doc.data.transactions[0]!.accountId = crypto.randomUUID();
      },
    ],
    [
      'currency mismatch',
      (doc: BackupDocument) => {
        doc.data.transactions[0]!.currency = 'USD';
      },
    ],
    [
      'category cycle',
      (doc: BackupDocument) => {
        const category = doc.data.categories[0]!;
        category.parentId = category.id;
      },
    ],
    [
      'invalid split inputs',
      (doc: BackupDocument) => {
        doc.data.sharedExpenses[0]!.splitInputs = [];
      },
    ],
    [
      'unbalanced split',
      (doc: BackupDocument) => {
        doc.data.sharedExpenses[0]!.splits[0]!.owedAmount++;
      },
    ],
    [
      'incorrect linked cash',
      (doc: BackupDocument) => {
        doc.data.transactions.find((tx) => tx.sharedExpenseId)!.amount++;
      },
    ],
  ])('rejects %s even with a valid checksum', async (_label, mutate) => {
    const { services } = await fixture();
    const { document } = await exportDocument(services);
    mutate(document);
    await expect(verifyDocument(await resign(document))).rejects.toMatchObject({
      code: 'validation',
    });
  });

  it('repairs people missing from backups and databases damaged by the old purge', async () => {
    const { services, db } = await fixture();
    const { document } = await exportDocument(services);
    const missingId = SAMPLE_IDS.ravi;
    document.data.people = document.data.people.filter((person) => person.id !== missingId);
    const healed = await verifyDocument(await resign(document));
    expect(healed.data.people.find((person) => person.id === missingId)).toMatchObject({
      id: missingId,
      name: '',
      isSelf: false,
      deletedAt: document.exportedAt,
    });

    // A local database damaged the same way exports a tombstone placeholder, not an error.
    await db.people.delete(missingId);
    const exported = await exportDocument(services);
    expect(
      exported.document.data.people.find((person) => person.id === missingId)?.deletedAt,
    ).not.toBeNull();
  });

  it('rejects future schemas instead of silently dropping data', async () => {
    const { services } = await fixture(false);
    const { document } = await exportDocument(services);
    await expect(
      verifyDocument(await resign({ ...document, schemaVersion: CURRENT_SCHEMA_VERSION + 1 })),
    ).rejects.toMatchObject({ code: 'newerVersion' });
    document.data.accounts[0]!.schemaVersion = CURRENT_SCHEMA_VERSION + 1;
    await expect(verifyDocument(await resign(document))).rejects.toMatchObject({
      code: 'newerVersion',
    });
  });

  it.each([1, 2, 3])(
    'migrates schema %s backups with phone, budget and statement defaults',
    async (version) => {
      const { services } = await fixture(true);
      const { document } = await exportDocument(services);
      const legacy = structuredClone(document);
      legacy.schemaVersion = version;
      for (const name of ENTITY_NAMES) {
        for (const record of legacy.data[name]) record.schemaVersion = version;
      }
      for (const person of legacy.data.people) {
        delete (person as { phone?: string | null }).phone;
      }
      for (const budget of legacy.data.budgets) {
        delete (budget as { startDate?: string | null }).startDate;
        delete (budget as { endDate?: string | null }).endDate;
      }
      // Statements did not exist before schema 4; older files simply have no archive.
      delete (legacy.data as { statements?: unknown }).statements;
      const migrated = await verifyDocument(await resign(legacy));
      expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(migrated.data.people.every((person) => person.phone === null)).toBe(true);
      expect(migrated.data.budgets.length).toBeGreaterThan(0);
      expect(
        migrated.data.budgets.every(
          (budget) =>
            budget.period === 'monthly' && budget.startDate === null && budget.endDate === null,
        ),
      ).toBe(true);
      expect(migrated.data.statements).toEqual([]);
      for (const name of ENTITY_NAMES) {
        expect(
          migrated.data[name].every((record) => record.schemaVersion === CURRENT_SCHEMA_VERSION),
        ).toBe(true);
      }
    },
  );
});

describe('atomic restore and merge', () => {
  it('keeps user entries that use example accounts and friends when removing sample data', async () => {
    const { services } = await fixture();
    const me = await services.people.ensureSelf();
    const personal = await services.transactions.create({
      type: 'expense',
      accountId: SAMPLE_IDS.bank,
      amount: 4500,
      date: '2026-03-15',
      note: 'My own purchase',
      tags: ['sample'],
    });
    const expense = await services.sharedExpenses.create({
      description: 'My own trip expense',
      date: '2026-03-15',
      currency: 'INR',
      totalAmount: 2400,
      groupId: SAMPLE_IDS.trip,
      accountId: SAMPLE_IDS.card,
      payers: [{ personId: me.id, paidAmount: 2400 }],
      splitMode: 'equal',
      splitInputs: [
        { personId: me.id, value: 1 },
        { personId: SAMPLE_IDS.ravi, value: 1 },
      ],
    });
    await services.sampleData.remove();
    expect(await services.sampleData.has()).toBe(false);
    expect(await services.repos.transactions.get(personal.id)).toBeDefined();
    expect(await services.repos.sharedExpenses.get(expense.id)).toBeDefined();
    const backup = await exportDocument(services);
    expect(backup.document.data.groups.some((group) => group.id === SAMPLE_IDS.trip)).toBe(true);
    expect(backup.document.data.people.some((person) => person.id === SAMPLE_IDS.ravi)).toBe(true);
  });

  it('merges by timestamp, keeps tombstones on ties and is commutative/idempotent', async () => {
    const source = await fixture(false);
    const person = await source.services.people.create({
      name: 'Friend',
      email: 'friend@example.com',
    });
    const before = (await exportDocument(source.services)).document;
    source.tick();
    await source.services.people.update(person.id, { name: 'Edited friend' });
    const edited = (await exportDocument(source.services)).document;
    await source.services.people.remove(person.id); // same clock: deletion must win the tie
    const deleted = (await exportDocument(source.services)).document;
    expect(mergeData(edited.data, deleted.data)).toEqual(mergeData(deleted.data, edited.data));
    const merged = mergeData(before.data, deleted.data);
    expect(mergeData(merged, deleted.data)).toEqual(merged);
    expect(merged.people.find((record) => record.id === person.id)?.deletedAt).not.toBeNull();

    const target = await fixture(false);
    await target.services.backup.restore(before, 'replace');
    await target.services.backup.restore(deleted, 'merge');
    await target.services.backup.restore(before, 'merge');
    expect((await target.services.repos.people.get(person.id))?.name).toBe('Edited friend');
    expect((await target.services.repos.people.get(person.id))?.deletedAt).not.toBeNull();
  });

  it('keeps unrelated records and multiple self identities while preserving currency separation', async () => {
    const a = await fixture(false);
    const b = await fixture(false);
    const usd = await a.services.accounts.create({
      name: 'USD',
      type: 'bank',
      currency: 'USD',
      openingBalance: 12345,
    });
    const yen = await b.services.accounts.create({
      name: '円',
      type: 'wallet',
      currency: 'JPY',
      openingBalance: 123,
    });
    await b.services.backup.restore((await exportDocument(a.services)).document, 'merge');
    expect((await b.services.repos.accounts.get(usd.id))?.openingBalance).toBe(12345);
    expect((await b.services.repos.accounts.get(yen.id))?.openingBalance).toBe(123);
    expect(selfIdsOf(await b.services.repos.people.list()).size).toBe(2);
  });

  it('rolls back every table if any write fails', async () => {
    const target = await fixture(false);
    await target.services.transactions.create({
      type: 'expense',
      amount: 9876,
      accountId: DEFAULT_CASH_ACCOUNT_ID,
      date: '2026-03-12',
      note: 'Keep me',
    });
    const before = (await exportDocument(target.services)).document;
    const source = await fixture();
    const incoming = (await exportDocument(source.services)).document;
    vi.spyOn(target.services.repos.groups, 'bulkPut').mockRejectedValueOnce(
      new Error('write failed'),
    );
    await expect(target.services.backup.restore(incoming, 'replace')).rejects.toThrow(
      'write failed',
    );
    expect((await exportDocument(target.services)).document.data).toEqual(before.data);
  });
});
