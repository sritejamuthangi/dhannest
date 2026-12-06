// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DriveError, type SharedGroupFileRef, type SharedGroupPort } from '@/core/repositories';
import {
  balancesWithSelf,
  decodeGroupFileBytes,
  decodeInvite,
  DEFAULT_CASH_ACCOUNT_ID,
  selfIdsOf,
  type AppServices,
} from '@/core/services';
import { createTestServices, t } from '../helpers/services';

interface FakeFile {
  bytes: Uint8Array;
  groupId: string;
  owner: string;
  /** Accounts the owner invited. */
  invited: Set<string>;
  /** Invited accounts that picked the file in the Picker (drive.file access). */
  picked: Set<string>;
  modifiedTime: string;
}

/** One in-memory "Google Drive" shared by several Google accounts. */
function createFakeDrive() {
  const files = new Map<string, FakeFile>();
  let counter = 0;

  function portFor(account: string): SharedGroupPort {
    let connected = false;
    const ref = (fileId: string, file: FakeFile): SharedGroupFileRef => ({
      fileId,
      groupId: file.groupId,
      modifiedTime: file.modifiedTime,
      ownedByMe: file.owner === account,
    });
    const canOpen = (file: FakeFile) => file.owner === account || file.picked.has(account);
    const open = (fileId: string): FakeFile => {
      if (!connected) throw new DriveError('expired');
      const file = files.get(fileId);
      if (!file || !canOpen(file) || (file.owner !== account && !file.invited.has(account))) {
        throw new DriveError('notFound');
      }
      return file;
    };
    return {
      isConfigured: () => true,
      isConnected: () => connected,
      connect: () => {
        connected = true;
        return Promise.resolve();
      },
      createFile: ({ groupId, bytes }) => {
        const fileId = `drive-file-${++counter}-abcdef`;
        const file: FakeFile = {
          bytes,
          groupId,
          owner: account,
          invited: new Set(),
          picked: new Set(),
          modifiedTime: new Date().toISOString(),
        };
        files.set(fileId, file);
        return Promise.resolve(ref(fileId, file));
      },
      readFile: (fileId) => {
        const file = open(fileId);
        return Promise.resolve({ ref: ref(fileId, file), bytes: file.bytes });
      },
      updateFile: (fileId, bytes) => {
        const file = open(fileId);
        file.bytes = bytes;
        file.modifiedTime = new Date().toISOString();
        return Promise.resolve(ref(fileId, file));
      },
      deleteFile: (fileId) => {
        const file = open(fileId);
        if (file.owner !== account) return Promise.reject(new DriveError('denied'));
        files.delete(fileId);
        return Promise.resolve();
      },
      findFiles: (groupId) =>
        Promise.resolve(
          [...files.entries()]
            .filter(([, file]) => file.groupId === groupId && canOpen(file))
            .map(([fileId, file]) => ref(fileId, file)),
        ),
      invite: (fileId, email) => {
        open(fileId).invited.add(email);
        return Promise.resolve();
      },
      removeSharing: (fileId) => {
        open(fileId).invited.clear();
        return Promise.resolve();
      },
      pickFile: (fileId) => {
        const file = files.get(fileId);
        if (!file || !file.invited.has(account)) return Promise.resolve(null);
        file.picked.add(account);
        return Promise.resolve(fileId);
      },
    };
  }

  return { files, portFor };
}

async function device(selfName: string, start: string, port: SharedGroupPort) {
  const env = createTestServices(start, undefined, undefined, port);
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

async function liveTrip() {
  const drive = createFakeDrive();
  const alice = await device(
    'Alice',
    '2026-03-15T10:00:00.000Z',
    drive.portFor('alice@example.com'),
  );
  const bob = await alice.services.people.create({ name: 'Bob', email: 'bob@example.com' });
  const carol = await alice.services.people.create({ name: 'Carol', phone: '9876543210' });
  const trip = await alice.services.people.createGroup({
    name: 'Trip',
    memberIds: [bob.id, carol.id],
    currency: 'INR',
  });
  alice.tick();
  const hotel = await alice.services.sharedExpenses.create({
    groupId: trip.id,
    date: '2026-03-14',
    description: 'Hotel',
    currency: 'INR',
    totalAmount: 90000,
    ...equalSplit(alice.me.id, 90000, [alice.me.id, bob.id, carol.id]),
    accountId: DEFAULT_CASH_ACCOUNT_ID,
  });
  const live = alice.services.sharing.live;
  await live.connect();
  const connection = await live.start(trip.id);
  return { drive, alice, bob, carol, trip, hotel, connection };
}

async function bobJoins(setup: Awaited<ReturnType<typeof liveTrip>>) {
  const { drive, alice, bob, trip } = setup;
  await alice.services.sharing.live.invite(trip.id, 'Bob@Example.com', 'Join us');
  const invite = decodeInvite(await alice.services.sharing.live.inviteToken(trip.id));
  const b = await device('Bobby', '2026-03-15T11:00:00.000Z', drive.portFor('bob@example.com'));
  b.tick();
  const opened = await b.services.sharing.live.openInvite(invite, 'en');
  if (!opened) throw new Error('not opened');
  await b.services.sharing.live.join(opened, bob.id);
  return b;
}

describe('live groups', () => {
  it('starts a group file in the owner’s Drive with only the group in it', async () => {
    const { drive, alice, trip, connection } = await liveTrip();
    expect(connection).toMatchObject({ groupId: trip.id, role: 'owner', lastError: null });
    expect((await alice.services.repos.groups.get(trip.id))?.shared).toBe(true);
    const stored = drive.files.get(connection.fileId);
    if (!stored) throw new Error('file missing');
    const file = decodeGroupFileBytes(stored.bytes);
    expect(file.group.name).toBe('Trip');
    expect(file.expenses[0]?.accountId).toBeNull();
    expect(new TextDecoder().decode(stored.bytes)).not.toContain('bob@example.com');
    // Starting twice keeps the same file.
    expect((await alice.services.sharing.live.start(trip.id)).fileId).toBe(connection.fileId);
  });

  it('invites by email and lets the friend join through the Picker as themselves', async () => {
    const setup = await liveTrip();
    const { alice, bob, trip, drive, connection } = setup;
    await expect(alice.services.sharing.live.invite(trip.id, 'nope', 'x')).rejects.toMatchObject({
      code: 'validation',
    });
    const invite = decodeInvite(await alice.services.sharing.live.inviteToken(trip.id));
    expect(invite).toEqual({
      fileId: connection.fileId,
      groupId: trip.id,
      groupName: 'Trip',
      from: 'Alice',
    });

    // Without an invite the Picker finds nothing to open.
    const stranger = await device(
      'Eve',
      '2026-03-15T11:00:00.000Z',
      drive.portFor('eve@example.com'),
    );
    await expect(stranger.services.sharing.live.openInvite(invite, 'en')).resolves.toBeNull();

    const b = await bobJoins(setup);
    expect(await b.services.sharing.live.connection(trip.id)).toMatchObject({
      role: 'member',
      fileId: connection.fileId,
    });
    expect((await b.services.repos.people.get(bob.id))?.isSelf).toBe(true);
    expect((await balances(b.services)).get(alice.me.id)?.get('INR')).toBe(-30000);
  });

  it('syncs both ways and converges on the newest edit', async () => {
    const setup = await liveTrip();
    const { alice, bob, carol, trip, hotel } = setup;
    const b = await bobJoins(setup);

    const taxi = await b.services.sharedExpenses.create({
      groupId: trip.id,
      date: '2026-03-15',
      description: 'Taxi',
      currency: 'INR',
      totalAmount: 30000,
      ...equalSplit(b.me.id, 30000, [b.me.id, alice.me.id, carol.id]),
    });
    expect(await b.services.sharing.live.sync(trip.id)).toMatchObject({ pushed: true });
    expect(await alice.services.sharing.live.sync(trip.id)).toMatchObject({
      pulled: 1,
      pushed: false,
    });
    expect((await alice.services.repos.sharedExpenses.get(taxi.id))?.payers).toEqual([
      { personId: bob.id, paidAmount: 30000 },
    ]);
    expect((await balances(alice.services)).get(bob.id)?.get('INR')).toBe(10000);

    // Both edit the hotel; Bob's edit is later and wins everywhere.
    alice.setNow('2026-03-15T12:00:00.000Z');
    const edit = (total: number, description: string) => ({
      groupId: trip.id,
      date: hotel.date,
      description,
      currency: 'INR',
      totalAmount: total,
      ...equalSplit(alice.me.id, total, [alice.me.id, bob.id, carol.id]),
    });
    await alice.services.sharedExpenses.update(hotel.id, {
      ...edit(99000, 'Hotel'),
      accountId: DEFAULT_CASH_ACCOUNT_ID,
    });
    b.setNow('2026-03-15T12:05:00.000Z');
    await b.services.sharedExpenses.update(hotel.id, edit(120000, 'Hotel (2 nights)'));
    await alice.services.sharing.live.sync(trip.id);
    await b.services.sharing.live.sync(trip.id);
    await alice.services.sharing.live.sync(trip.id);
    for (const services of [alice.services, b.services]) {
      expect(await services.repos.sharedExpenses.get(hotel.id)).toMatchObject({
        description: 'Hotel (2 nights)',
        totalAmount: 120000,
      });
    }
    // Alice still paid from her own account, and the cash entry follows the new total.
    expect((await alice.services.repos.sharedExpenses.get(hotel.id))?.accountId).toBe(
      DEFAULT_CASH_ACCOUNT_ID,
    );
    const [linked] = await alice.services.repos.transactions.findBySharedExpense(hotel.id);
    expect(linked?.amount).toBe(120000);
    // Nothing left to exchange.
    expect(await b.services.sharing.live.sync(trip.id)).toEqual({ pulled: 0, pushed: false });
  });

  it('heals a write that another member overwrote', async () => {
    const setup = await liveTrip();
    const { alice, trip, carol, connection, drive } = setup;
    const b = await bobJoins(setup);
    const stored = drive.files.get(connection.fileId);
    if (!stored) throw new Error('file missing');
    const before = stored.bytes;

    const snacks = await alice.services.sharedExpenses.create({
      groupId: trip.id,
      date: '2026-03-15',
      description: 'Snacks',
      currency: 'INR',
      totalAmount: 6000,
      ...equalSplit(alice.me.id, 6000, [alice.me.id, carol.id]),
    });
    await alice.services.sharing.live.sync(trip.id);
    // A concurrent writer puts back an older file: Snacks is gone from Drive…
    stored.bytes = before;
    await b.services.sharing.live.sync(trip.id);
    expect(await b.services.repos.sharedExpenses.get(snacks.id)).toBeUndefined();
    // …but not from Alice's device, so her next sync writes it again.
    expect(await alice.services.sharing.live.sync(trip.id)).toMatchObject({ pushed: true });
    await b.services.sharing.live.sync(trip.id);
    expect((await b.services.repos.sharedExpenses.get(snacks.id))?.description).toBe('Snacks');
  });

  it('connects another device of the owner, needs a sign-in, and stops cleanly', async () => {
    const setup = await liveTrip();
    const { drive, alice, trip, hotel } = setup;
    const b = await bobJoins(setup);

    // Alice's tablet already has the group (e.g. through her own sync) and finds the file.
    const tablet = await device(
      'Alice',
      '2026-03-15T13:00:00.000Z',
      drive.portFor('alice@example.com'),
    );
    await tablet.services.sharing.importFile(await alice.services.sharing.snapshot(trip.id), {
      selfMemberId: alice.me.id,
    });
    expect(await tablet.services.sharing.live.connectDevice(trip.id)).toMatchObject({
      role: 'owner',
    });

    // Tokens live in memory: a fresh session must sign in before syncing.
    const signedOut = await device(
      'Bobby',
      '2026-03-15T13:00:00.000Z',
      drive.portFor('bob@example.com'),
    );
    await signedOut.services.sharing.importFile(await b.services.sharing.snapshot(trip.id), {
      selfMemberId: setup.bob.id,
    });
    await expect(signedOut.services.sharing.live.connectDevice(trip.id)).resolves.toMatchObject({
      role: 'member',
    });

    // The owner stops sharing: the file is gone, members keep their copy and stop syncing.
    await alice.services.sharing.live.stop(trip.id);
    expect(drive.files.size).toBe(0);
    expect(await alice.services.sharing.live.connection(trip.id)).toBeNull();
    expect((await alice.services.repos.groups.get(trip.id))?.shared).toBe(false);
    await expect(b.services.sharing.live.sync(trip.id)).rejects.toMatchObject({
      code: 'notFound',
    });
    expect(await b.services.sharing.live.connection(trip.id)).toBeNull();
    expect((await b.services.repos.sharedExpenses.get(hotel.id))?.deletedAt).toBeNull();
  });

  it('reports a missing sign-in and never brings back a group deleted here', async () => {
    const setup = await liveTrip();
    const { trip, drive } = setup;
    const b = await bobJoins(setup);

    const offline = await device(
      'Bobby',
      '2026-03-15T14:00:00.000Z',
      drive.portFor('bob@example.com'),
    );
    await offline.services.sharing.importFile(await b.services.sharing.snapshot(trip.id), {
      selfMemberId: setup.bob.id,
    });
    const ref = (await b.services.sharing.live.connection(trip.id))?.fileId ?? '';
    await offline.services.sharing.live.join(
      { fileId: ref, ownedByMe: false, file: await b.services.sharing.snapshot(trip.id) },
      null,
    );
    // join() synced best-effort; without a sign-in the error is recorded for the group page.
    expect(await offline.services.sharing.live.connection(trip.id)).toMatchObject({
      lastError: 'signedOut',
    });

    b.tick();
    await b.services.people.removeGroup(trip.id);
    await expect(b.services.sharing.live.sync(trip.id)).rejects.toMatchObject({
      code: 'notFound',
    });
    expect(await b.services.sharing.live.connection(trip.id)).toBeNull();
    expect((await b.services.repos.groups.get(trip.id))?.deletedAt).not.toBeNull();
  });
});
