// @vitest-environment node
import { zlibSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  MAX_SHARED_GROUP_BYTES,
  MAX_SHARED_GROUP_LINK_LENGTH,
  type Person,
  type SharedGroupFile,
} from '@/core/domain';
import {
  balancesWithSelf,
  categoryBreakdown,
  DEFAULT_CASH_ACCOUNT_ID,
  groupSelfId,
  mergeSharedGroupFiles,
  parseSharedGroupFile,
  primarySelf,
  selfIdsOf,
  withSingleSelf,
  type AppServices,
  type SpendingItem,
} from '@/core/services';
import { decodeSharedGroupLink } from '@/core/services/sharing/link';
import { createTestServices, t } from '../helpers/services';

async function device(selfName: string, start: string) {
  const env = createTestServices(start);
  await env.services.onboarding.complete({
    locale: 'en',
    currency: 'INR',
    selfName,
    sampleData: false,
    translate: t,
    today: '2026-03-15',
  });
  const me = await env.services.people.ensureSelf();
  return { ...env, me };
}

async function balances(services: AppServices) {
  const [people, expenses, settlements] = await Promise.all([
    services.repos.people.list({ includeDeleted: true }),
    services.repos.sharedExpenses.list(),
    services.repos.settlements.list(),
  ]);
  return balancesWithSelf(selfIdsOf(people), expenses, settlements);
}

const equalSplit = (payerId: string, amount: number, ids: string[]) => ({
  payers: [{ personId: payerId, paidAmount: amount }],
  splitMode: 'equal' as const,
  splitInputs: ids.map((personId) => ({ personId, value: 1 })),
});

/** Alice's device: a trip with Bob and Carol and a hotel Alice paid from her cash account. */
async function aliceWithTrip() {
  const alice = await device('Alice', '2026-03-15T10:00:00.000Z');
  const { services, me } = alice;
  const bob = await services.people.create({ name: 'Bob', email: 'bob@example.com' });
  const carol = await services.people.create({ name: 'Carol', phone: '9876543210' });
  const trip = await services.people.createGroup({
    name: 'Trip',
    memberIds: [bob.id, carol.id],
    currency: 'INR',
  });
  alice.tick();
  const hotel = await services.sharedExpenses.create({
    groupId: trip.id,
    date: '2026-03-14',
    description: 'Hotel',
    currency: 'INR',
    totalAmount: 90000,
    ...equalSplit(me.id, 90000, [me.id, bob.id, carol.id]),
    accountId: DEFAULT_CASH_ACCOUNT_ID,
  });
  return { alice, bob, carol, trip, hotel };
}

describe('share links', () => {
  it('round-trips a group snapshot and never carries accounts or contact details', async () => {
    const { alice, trip } = await aliceWithTrip();
    const payload = await alice.services.sharing.createLink(trip.id);
    expect(payload).toMatch(/^1\.[A-Za-z0-9_-]+$/);

    const file = decodeSharedGroupLink(payload);
    expect(file).toEqual(await alice.services.sharing.snapshot(trip.id));
    expect(file.expenses[0]?.accountId).toBeNull();
    const json = JSON.stringify(file);
    expect(json).not.toContain('bob@example.com');
    expect(json).not.toContain('9876543210');
    expect(json).not.toContain(DEFAULT_CASH_ACCOUNT_ID);
    expect(Object.keys(file.people[0] ?? {}).sort()).toEqual(['avatarColor', 'id', 'name']);
    // Deterministic: the same data always gives the same link.
    expect(await alice.services.sharing.createLink(trip.id)).toBe(payload);
  });

  it('rejects malformed, newer, oversized and inflating payloads with stable codes', () => {
    const code = (payload: string) => {
      try {
        decodeSharedGroupLink(payload);
        return 'ok';
      } catch (error) {
        return (error as { code?: string }).code;
      }
    };
    const pack = (value: unknown) =>
      `1.${Buffer.from(zlibSync(strToU8(JSON.stringify(value)))).toString('base64url')}`;

    expect(code('hello')).toBe('invalid');
    expect(code('1.@@@')).toBe('invalid');
    expect(code('1.AAAA')).toBe('invalid');
    expect(code('2.abc')).toBe('newerVersion');
    expect(code(`1.${'A'.repeat(MAX_SHARED_GROUP_LINK_LENGTH)}`)).toBe('tooLarge');
    expect(code(pack({ format: 'dhannest-group' }))).toBe('invalid');
    expect(code(pack({ format: 'dhannest-group', version: 2 }))).toBe('newerVersion');
    // A tiny payload that inflates past the limit stops while streaming.
    const bomb = zlibSync(new Uint8Array(MAX_SHARED_GROUP_BYTES + 1024), { level: 9 });
    expect(bomb.byteLength).toBeLessThan(64 * 1024);
    expect(code(`1.${Buffer.from(bomb).toString('base64url')}`)).toBe('tooLarge');
  });

  it('rejects files that carry a personal account', async () => {
    const { alice, trip } = await aliceWithTrip();
    const file = await alice.services.sharing.snapshot(trip.id);
    const leaked = structuredClone(file) as SharedGroupFile;
    const [expense] = leaked.expenses;
    if (expense) expense.accountId = DEFAULT_CASH_ACCOUNT_ID;
    expect(() => parseSharedGroupFile(leaked)).toThrow(
      expect.objectContaining({ code: 'invalid' }),
    );
  });

  it('needs a name for me before a group can be shared', async () => {
    const anon = await device('', '2026-03-15T10:00:00.000Z');
    const ravi = await anon.services.people.create({ name: 'Ravi', email: 'ravi@example.com' });
    const group = await anon.services.people.createGroup({
      name: 'Flat',
      memberIds: [ravi.id],
      currency: 'INR',
    });
    await expect(anon.services.sharing.createLink(group.id)).rejects.toMatchObject({
      code: 'selfNameRequired',
    });
    await anon.services.people.update(anon.me.id, { name: 'Sam' });
    await expect(anon.services.sharing.createLink(group.id)).resolves.toMatch(/^1\./);
  });
});

describe('importing a shared group', () => {
  it('asks who I am, then shows the same balances as the sender', async () => {
    const { alice, bob, carol, trip } = await aliceWithTrip();
    const file = await alice.services.sharing.readLink(
      await alice.services.sharing.createLink(trip.id),
    );

    const b = await device('Bobby', '2026-03-15T11:00:00.000Z');
    const preview = await b.services.sharing.preview(file);
    expect(preview).toMatchObject({
      state: 'new',
      selfMemberId: null,
      name: 'Trip',
      expenseCount: 1,
      totals: [{ currency: 'INR', amount: 90000 }],
    });
    expect(preview.members.map((member) => member.name).sort()).toEqual(['Alice', 'Bob', 'Carol']);

    await expect(b.services.sharing.importFile(file)).rejects.toMatchObject({
      code: 'invalidMember',
    });
    await expect(
      b.services.sharing.importFile(file, { selfMemberId: b.me.id }),
    ).rejects.toMatchObject({ code: 'invalidMember' });

    b.tick();
    const result = await b.services.sharing.importFile(file, { selfMemberId: bob.id });
    expect(result).toMatchObject({ groupId: trip.id, state: 'new' });

    const people = await b.services.repos.people.list();
    const byId = new Map(people.map((person) => [person.id, person]));
    expect(byId.get(bob.id)?.isSelf).toBe(true);
    expect(byId.get(alice.me.id)).toMatchObject({ name: 'Alice', isSelf: false, phone: null });
    expect(byId.get(carol.id)).toMatchObject({ isSelf: false, email: null, phone: null });
    // My original "me" stays the main self record.
    expect(primarySelf(people)?.id).toBe(b.me.id);

    // Bob owes Alice a third of the hotel; nothing was linked to Bob's accounts.
    expect((await balances(b.services)).get(alice.me.id)?.get('INR')).toBe(-30000);
    expect(await b.services.repos.transactions.list()).toHaveLength(0);

    // Importing the same snapshot again changes nothing.
    expect((await b.services.sharing.importFile(file)).changes).toBe(0);
    expect((await b.services.sharing.preview(file)).selfMemberId).toBe(bob.id);
  });

  it('merges both ways: new expenses, edits, deletes and my accounts', async () => {
    const { alice, bob, carol, trip, hotel } = await aliceWithTrip();
    const b = await device('Bobby', '2026-03-15T11:00:00.000Z');
    const firstLink = await alice.services.sharing.createLink(trip.id);
    await b.services.sharing.importFile(await b.services.sharing.readLink(firstLink), {
      selfMemberId: bob.id,
    });

    // Bob adds a taxi with his *own* main self id; inside the group it becomes the group's "me".
    const taxi = await b.services.sharedExpenses.create({
      groupId: trip.id,
      date: '2026-03-15',
      description: 'Taxi',
      currency: 'INR',
      totalAmount: 30000,
      ...equalSplit(b.me.id, 30000, [b.me.id, alice.me.id, carol.id]),
    });
    expect(taxi.payers).toEqual([{ personId: bob.id, paidAmount: 30000 }]);
    expect(taxi.splitInputs.map((row) => row.personId)).toContain(bob.id);
    expect(taxi.splitInputs.map((row) => row.personId)).not.toContain(b.me.id);
    expect((await balances(b.services)).get(alice.me.id)?.get('INR')).toBe(-10000);

    // Bob also corrects the hotel total.
    b.tick(60_000);
    const original = await b.services.repos.sharedExpenses.get(hotel.id);
    if (!original) throw new Error('hotel missing');
    await b.services.sharedExpenses.update(hotel.id, {
      groupId: trip.id,
      date: original.date,
      description: 'Hotel',
      currency: 'INR',
      totalAmount: 120000,
      ...equalSplit(alice.me.id, 120000, [alice.me.id, bob.id, carol.id]),
    });

    // Alice imports Bob's link: she is already a member, so nothing to choose.
    const fromBob = await alice.services.sharing.readLink(
      await b.services.sharing.createLink(trip.id),
    );
    expect((await alice.services.sharing.preview(fromBob)).selfMemberId).toBe(alice.me.id);
    const merged = await alice.services.sharing.importFile(fromBob);
    expect(merged.state).toBe('existing');
    expect(merged.changes).toBe(2);
    const aliceView = await balances(alice.services);
    // Nets: Alice +80,000 −10,000; Bob −40,000 +20,000; Carol −40,000 −10,000.
    expect(aliceView.get(bob.id)?.get('INR')).toBe(20000);
    expect(aliceView.get(carol.id)?.get('INR')).toBe(50000);
    // Alice's own account link survived Bob's edit and follows the new amount.
    const aliceHotel = await alice.services.repos.sharedExpenses.get(hotel.id);
    expect(aliceHotel).toMatchObject({ totalAmount: 120000, accountId: DEFAULT_CASH_ACCOUNT_ID });
    const [linked] = await alice.services.repos.transactions.findBySharedExpense(hotel.id);
    expect(linked?.amount).toBe(120000);

    // An older snapshot never undoes newer edits.
    await b.services.sharing.importFile(await b.services.sharing.readLink(firstLink));
    expect((await b.services.repos.sharedExpenses.get(hotel.id))?.totalAmount).toBe(120000);

    // Deletions travel as tombstones.
    alice.setNow('2026-03-15T12:00:00.000Z');
    await alice.services.sharedExpenses.remove(taxi.id);
    await b.services.sharing.importFile(
      await b.services.sharing.readLink(await alice.services.sharing.createLink(trip.id)),
    );
    expect((await b.services.repos.sharedExpenses.get(taxi.id))?.deletedAt).not.toBeNull();
  });

  it('restores a group deleted on this device and never touches records outside the group', async () => {
    const { alice, bob, trip, hotel } = await aliceWithTrip();
    const b = await device('Bobby', '2026-03-15T11:00:00.000Z');
    const file = await b.services.sharing.readLink(
      await alice.services.sharing.createLink(trip.id),
    );
    await b.services.sharing.importFile(file, { selfMemberId: bob.id });

    b.tick();
    await b.services.people.removeGroup(trip.id);
    expect((await b.services.sharing.preview(file)).state).toBe('deleted');
    const restored = await b.services.sharing.importFile(file);
    expect(restored.state).toBe('deleted');
    expect((await b.services.repos.groups.get(trip.id))?.deletedAt).toBeNull();
    expect((await b.services.repos.sharedExpenses.get(hotel.id))?.deletedAt).toBeNull();

    // A crafted file can't overwrite an expense that lives outside this group.
    const friend = await b.services.people.create({ name: 'Dev', email: 'dev@example.com' });
    const personal = await b.services.sharedExpenses.create({
      date: '2026-03-15',
      description: 'Lunch',
      currency: 'INR',
      totalAmount: 1000,
      ...equalSplit(b.me.id, 1000, [b.me.id, friend.id]),
    });
    const crafted = structuredClone(file) as SharedGroupFile;
    const [first] = crafted.expenses;
    if (!first) throw new Error('no expense');
    first.id = personal.id;
    first.updatedAt = '2027-01-01T00:00:00.000Z';
    await b.services.sharing.importFile(crafted);
    expect(await b.services.repos.sharedExpenses.get(personal.id)).toMatchObject({
      description: 'Lunch',
      groupId: null,
    });
  });
});

describe('merging group files', () => {
  it('is commutative and idempotent for group info, expenses and settlements', async () => {
    const { alice, bob, trip } = await aliceWithTrip();
    const a = await alice.services.sharing.snapshot(trip.id);
    const b = await device('Bobby', '2026-03-15T11:00:00.000Z');
    await b.services.sharing.importFile(a, { selfMemberId: bob.id });
    await b.services.sharedExpenses.createSettlement({
      groupId: trip.id,
      fromPersonId: b.me.id,
      toPersonId: alice.me.id,
      amount: 30000,
      currency: 'INR',
      date: '2026-03-15',
    });
    await b.services.people.updateGroup(trip.id, { name: 'Goa trip' });
    const bFile = await b.services.sharing.snapshot(trip.id);
    // Inside the group my settlement uses the group's member id for me.
    expect(bFile.settlements[0]?.fromPersonId).toBe(bob.id);

    const ab = mergeSharedGroupFiles(a, bFile);
    const ba = mergeSharedGroupFiles(bFile, a);
    expect(ab.group).toEqual(ba.group);
    expect(ab.group.name).toBe('Goa trip');
    expect(ab.expenses).toEqual(ba.expenses);
    expect(ab.settlements).toEqual(ba.settlements);
    expect(mergeSharedGroupFiles(ab, ab)).toEqual(ab);
    expect(mergeSharedGroupFiles(ab, a)).toEqual(ab);
  });
});

describe('reports with categories from other members', () => {
  it('counts categories this device does not know as uncategorized', () => {
    const item = (id: string, amount: number, categoryId: string | null): SpendingItem => ({
      id,
      kind: 'expense',
      source: 'share',
      date: '2026-03-10',
      amount,
      currency: 'INR',
      categoryId,
    });
    const result = categoryBreakdown(
      [item('a', 100, 'theirs'), item('b', 50, null), item('c', 30, 'mine')],
      {
        currency: 'INR',
        from: '2026-03-01',
        to: '2026-03-31',
        knownCategoryIds: new Set(['mine']),
      },
    );
    expect(result).toEqual([
      { categoryId: null, amount: 150, share: 8333 },
      { categoryId: 'mine', amount: 30, share: 1667 },
    ]);
  });
});

describe('one "me" per group', () => {
  const person = (id: string, createdAt: string, isSelf = true): Person => ({
    id,
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    schemaVersion: 2,
    name: id,
    note: '',
    avatarColor: 'violet',
    isSelf,
    phone: null,
    email: null,
  });

  it('picks the oldest self record and maps every self id to the group member', () => {
    const people = [
      person('b', '2026-03-02T00:00:00.000Z'),
      person('a', '2026-03-01T00:00:00.000Z'),
      person('f', '2026-01-01T00:00:00.000Z', false),
    ];
    expect(primarySelf(people)?.id).toBe('a');
    const selfIds = selfIdsOf(people);
    expect(groupSelfId({ memberIds: ['f', 'b'] }, selfIds)).toBe('b');
    expect(withSingleSelf(['a', 'f', 'b'], selfIds, 'b')).toEqual(['b', 'f']);
    expect(withSingleSelf(['f', 'a', 'b'], selfIds)).toEqual(['f', 'a']);
  });
});
