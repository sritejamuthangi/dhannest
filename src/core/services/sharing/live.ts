/**
 * Live groups: one JSON file per group in the owner's Google Drive (`drive.file` scope), shared
 * with the members the owner invites. Every device keeps its own full copy and syncs by
 * pull → merge → push:
 *
 *   1. read the file and merge it into this device (record-level last-write-wins, `importFile`),
 *   2. build the file from this device's records and merge it over what was read,
 *   3. write it back only if anything changed.
 *
 * Drive has no conditional writes, so two members writing at the same moment can drop the other's
 * newest records from the file — but never from their devices: the next sync on that device sees
 * the difference and writes it again, so everyone converges. Connection details stay on this
 * device (`LiveGroupStore`); tokens stay in memory (the port).
 */
import {
  DomainError,
  isDomainError,
  MAX_SHARED_GROUP_BYTES,
  SharedGroupError,
  type SharedGroupErrorCode,
  type SharedGroupFile,
} from '@/core/domain';
import {
  DriveError,
  type LiveGroupConnection,
  type LiveGroupStore,
  type SharedGroupPort,
} from '@/core/repositories';
import { nowIso, type ServiceContext } from '../context';
import { groupSelfId, selfIdsOf } from '../people';
import { decodeInvite, encodeInvite, type LiveInvite } from './invite';
import type { SharedGroupImportResult, SharingService } from './service';
import { mergeSharedGroupFiles, parseSharedGroupFile, serializeSharedGroupFile } from './snapshot';

export interface LiveSyncResult {
  /** Records changed on this device. */
  pulled: number;
  /** The shared file was updated. */
  pushed: boolean;
}

export interface OpenedInvite {
  fileId: string;
  ownedByMe: boolean;
  file: SharedGroupFile;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function encodeGroupFileBytes(file: SharedGroupFile): Uint8Array {
  return encoder.encode(serializeSharedGroupFile(file));
}

export function decodeGroupFileBytes(bytes: Uint8Array): SharedGroupFile {
  if (bytes.byteLength > MAX_SHARED_GROUP_BYTES) throw new SharedGroupError('tooLarge');
  let value: unknown;
  try {
    value = JSON.parse(decoder.decode(bytes));
  } catch {
    throw new SharedGroupError('invalid');
  }
  return parseSharedGroupFile(value);
}

/** Stable sharing codes for transport failures; domain errors pass through unchanged. */
export function sharedGroupErrorCode(error: unknown): SharedGroupErrorCode {
  if (error instanceof SharedGroupError) return error.code;
  if (error instanceof DriveError) {
    switch (error.code) {
      case 'expired':
        return 'signedOut';
      case 'offline':
      case 'popupBlocked':
      case 'denied':
      case 'notFound':
      case 'quota':
      case 'rateLimit':
        return error.code;
      default:
        return 'generic';
    }
  }
  return 'generic';
}

function rethrow(error: unknown): never {
  if (isDomainError(error)) throw error;
  throw new SharedGroupError(sharedGroupErrorCode(error));
}

export function createLiveGroupService(
  ctx: ServiceContext,
  deps: { port: SharedGroupPort; store: LiveGroupStore; sharing: SharingService },
) {
  const { repos } = ctx;
  const { port, store, sharing } = deps;
  const running = new Map<string, Promise<LiveSyncResult>>();

  function assertConfigured(): void {
    if (!port.isConfigured()) throw new SharedGroupError('notConfigured');
  }

  async function connectionFor(groupId: string): Promise<LiveGroupConnection> {
    const connection = await store.get(groupId);
    if (!connection) throw new SharedGroupError('notFound');
    return connection;
  }

  /** The `shared` flag is a device hint (synced to my devices); it never changes `updatedAt`. */
  async function setShared(groupId: string, shared: boolean): Promise<void> {
    const group = await repos.groups.get(groupId);
    if (group && group.shared !== shared) await repos.groups.put({ ...group, shared });
  }

  async function connect(): Promise<void> {
    assertConfigured();
    try {
      await port.connect();
    } catch (error) {
      rethrow(error);
    }
  }

  /** Owner: creates the shared file from this group and connects it. */
  async function start(groupId: string): Promise<LiveGroupConnection> {
    assertConfigured();
    const existing = await store.get(groupId);
    if (existing) return existing;
    const file = await sharing.snapshot(groupId);
    try {
      const ref = await port.createFile({
        groupId,
        name: file.group.name,
        bytes: encodeGroupFileBytes(file),
      });
      const connection: LiveGroupConnection = {
        groupId,
        fileId: ref.fileId,
        role: 'owner',
        lastSyncedAt: nowIso(ctx),
        lastError: null,
      };
      await store.put(connection);
      await setShared(groupId, true);
      return connection;
    } catch (error) {
      rethrow(error);
    }
  }

  /** Shares the file with a Google account; Google emails them `message` (with the invite link). */
  async function invite(groupId: string, email: string, message: string): Promise<string> {
    const connection = await connectionFor(groupId);
    const address = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(address)) throw new DomainError('validation');
    try {
      await port.invite(connection.fileId, address, message);
    } catch (error) {
      rethrow(error);
    }
    return address;
  }

  /** The invite-link token for a live group (put it after `#join=`). */
  async function inviteToken(groupId: string): Promise<string> {
    const connection = await connectionFor(groupId);
    const group = await repos.groups.get(groupId);
    if (!group || group.deletedAt) throw new DomainError('notFound');
    const people = await repos.people.list();
    const meId = groupSelfId(group, selfIdsOf(people));
    const me = people.find((person) => person.id === meId);
    return encodeInvite({
      fileId: connection.fileId,
      groupId,
      groupName: group.name,
      from: me?.name.trim().slice(0, 80) ?? '',
    });
  }

  /** Pull → merge → push. Runs are serialised per group; a missing file ends the connection. */
  function sync(groupId: string): Promise<LiveSyncResult> {
    const pending = running.get(groupId);
    if (pending) return pending;
    const run = (async (): Promise<LiveSyncResult> => {
      const connection = await connectionFor(groupId);
      const group = await repos.groups.get(groupId);
      if (!group || group.deletedAt) {
        // Deleted here: stop syncing instead of bringing it back.
        await store.remove(groupId);
        throw new SharedGroupError('notFound');
      }
      if (!port.isConnected()) {
        await store.put({ ...connection, lastError: 'signedOut' });
        throw new SharedGroupError('signedOut');
      }
      try {
        const { bytes } = await port.readFile(connection.fileId);
        const remote = decodeGroupFileBytes(bytes);
        if (remote.group.id !== groupId) throw new SharedGroupError('invalid');
        const pulled = await sharing.importFile(remote, { live: true, requireSelf: false });
        const merged = mergeSharedGroupFiles(remote, await sharing.snapshot(groupId));
        const pushed = serializeSharedGroupFile(merged) !== serializeSharedGroupFile(remote);
        if (pushed) await port.updateFile(connection.fileId, encodeGroupFileBytes(merged));
        await store.put({ ...connection, lastSyncedAt: nowIso(ctx), lastError: null });
        return { pulled: pulled.changes, pushed };
      } catch (error) {
        if (isDomainError(error)) throw error;
        const code = sharedGroupErrorCode(error);
        if (code === 'notFound') {
          // The owner stopped sharing or removed me: keep the local copy, stop syncing.
          await store.remove(groupId);
          await setShared(groupId, false);
        } else {
          await store.put({ ...connection, lastError: code });
        }
        throw new SharedGroupError(code);
      }
    })().finally(() => running.delete(groupId));
    running.set(groupId, run);
    return run;
  }

  /**
   * Opens an invite: signs in, finds the file (or asks the user to pick it in the Google Picker,
   * which grants this app access), reads and validates it. Null = the user closed the Picker.
   * Call from a click handler (the sign-in may open a popup).
   */
  async function openInvite(invite: LiveInvite, locale: string): Promise<OpenedInvite | null> {
    assertConfigured();
    try {
      await port.connect();
      const found = await port.findFiles(invite.groupId);
      const known = found.find((ref) => ref.fileId === invite.fileId) ?? found[0];
      const fileId = known?.fileId ?? (await port.pickFile(invite.fileId, locale));
      if (!fileId) return null;
      const { ref, bytes } = await port.readFile(fileId);
      const file = decodeGroupFileBytes(bytes);
      if (file.group.id !== invite.groupId) throw new SharedGroupError('invalid');
      return { fileId: ref.fileId, ownedByMe: ref.ownedByMe, file };
    } catch (error) {
      rethrow(error);
    }
  }

  /** Joins after the preview: imports the group as me, connects it and syncs once. */
  async function join(
    opened: OpenedInvite,
    selfMemberId: string | null,
  ): Promise<SharedGroupImportResult> {
    const result = await sharing.importFile(opened.file, { selfMemberId, live: true });
    await store.put({
      groupId: result.groupId,
      fileId: opened.fileId,
      role: opened.ownedByMe ? 'owner' : 'member',
      lastSyncedAt: nowIso(ctx),
      lastError: null,
    });
    // Best effort: the group is already here; a failed first sync shows on the group page.
    await sync(result.groupId).catch(() => undefined);
    return result;
  }

  /**
   * Connects this device to a group that is live on another of my devices (the `shared` flag
   * arrived through my own sync). Null = no file this account can open was found.
   */
  async function connectDevice(groupId: string): Promise<LiveGroupConnection | null> {
    assertConfigured();
    let connection: LiveGroupConnection;
    try {
      await port.connect();
      const [ref] = await port.findFiles(groupId);
      if (!ref) return null;
      connection = {
        groupId,
        fileId: ref.fileId,
        role: ref.ownedByMe ? 'owner' : 'member',
        lastSyncedAt: null,
        lastError: null,
      };
    } catch (error) {
      rethrow(error);
    }
    await store.put(connection);
    await sync(groupId);
    return connection;
  }

  /**
   * Owner: removes everyone from the file and deletes it; members' next sync ends their
   * connection and they keep their copies. Members: stop syncing this group on this device.
   */
  async function stop(groupId: string): Promise<void> {
    const connection = await connectionFor(groupId);
    if (connection.role === 'owner') {
      try {
        await port.removeSharing(connection.fileId);
        await port.deleteFile(connection.fileId);
      } catch (error) {
        if (sharedGroupErrorCode(error) !== 'notFound') rethrow(error);
      }
    }
    await store.remove(groupId);
    await setShared(groupId, false);
  }

  /** Forgets the connection without touching the file (deleting a group on this device). */
  async function forget(groupId: string): Promise<void> {
    await store.remove(groupId);
  }

  return {
    isConfigured: () => port.isConfigured(),
    isConnected: () => port.isConnected(),
    prepare: () => port.prepare?.() ?? Promise.resolve(),
    /** Reactive inside live queries (reads the device-local store only). */
    connection: async (groupId: string) => (await store.get(groupId)) ?? null,
    connections: () => store.list(),
    connect,
    start,
    invite,
    inviteToken,
    readInvite: decodeInvite,
    sync,
    openInvite,
    join,
    connectDevice,
    stop,
    forget,
  };
}

export type LiveGroupService = ReturnType<typeof createLiveGroupService>;

/** Deployments without Google keys (and most tests): live groups are unavailable. */
export const disabledSharedGroupPort: SharedGroupPort = {
  isConfigured: () => false,
  isConnected: () => false,
  connect: () => Promise.reject(new SharedGroupError('notConfigured')),
  createFile: () => Promise.reject(new SharedGroupError('notConfigured')),
  readFile: () => Promise.reject(new SharedGroupError('notConfigured')),
  updateFile: () => Promise.reject(new SharedGroupError('notConfigured')),
  deleteFile: () => Promise.reject(new SharedGroupError('notConfigured')),
  findFiles: () => Promise.resolve([]),
  invite: () => Promise.reject(new SharedGroupError('notConfigured')),
  removeSharing: () => Promise.reject(new SharedGroupError('notConfigured')),
  pickFile: () => Promise.reject(new SharedGroupError('notConfigured')),
};

/** In-memory connection store for hosts without device storage. */
export function createMemoryLiveGroupStore(): LiveGroupStore {
  const rows = new Map<string, LiveGroupConnection>();
  return {
    get: (groupId) => Promise.resolve(rows.get(groupId)),
    list: () => Promise.resolve([...rows.values()]),
    put: (connection) => {
      rows.set(connection.groupId, { ...connection });
      return Promise.resolve();
    },
    remove: (groupId) => {
      rows.delete(groupId);
      return Promise.resolve();
    },
  };
}
