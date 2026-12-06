/**
 * Sharing service. Share links carry a snapshot of one group (see `link.ts`); importing one merges
 * it into this device. Only group data travels: never accounts, personal transactions, budgets,
 * settings or contact details. Compression loads on demand.
 *
 * Identity: people keep the ids the group already uses. When I join, I pick which member I am and
 * that record becomes one of my "self" records, so every view treats it as me (see
 * `groupSelfId`). Merges are record-level last-write-wins (`isNewer`); my personal fields (the
 * account I paid from) never leave this device and survive every merge.
 */
import {
  CURRENT_SCHEMA_VERSION,
  DomainError,
  SharedGroupError,
  groupSchema,
  newBase,
  personSchema,
  type Group,
  type SharedGroupFile,
  type SharedGroupInfo,
} from '@/core/domain';
import { nowIso, type ServiceContext } from '../context';
import { pickAvatarColor } from '../defaults';
import { groupSelfId, selfIdsOf } from '../people';
import type { SharedExpenseService } from '../shared-expenses';
import {
  buildSharedGroupFile,
  groupInfo,
  isNewer,
  parseSharedGroupFile,
  sameContent,
  sharedContent,
  summarizeSharedGroupFile,
  type SharedGroupSummary,
} from './snapshot';

/** Where an imported group stands on this device. */
export type SharedGroupLocalState = 'new' | 'existing' | 'deleted';

export interface SharedGroupPreview extends SharedGroupSummary {
  state: SharedGroupLocalState;
  /** The member that already is me on this device; null = I have to choose who I am. */
  selfMemberId: string | null;
}

export interface SharedGroupImportResult {
  groupId: string;
  state: SharedGroupLocalState;
  /** Records created or changed on this device. */
  changes: number;
}

export interface SharedGroupImportOptions {
  /** Required when no member is me on this device yet. */
  selfMemberId?: string | null;
  /** Marks the group as live-shared (Drive) on this device. */
  live?: boolean;
  /**
   * Background syncs of a group I already have pass `false`: they keep merging even if another
   * member removed me from the group. Imports and joins always need to know who I am.
   */
  requireSelf?: boolean;
}

const identity = (info: SharedGroupInfo) => info;

function localState(group: Group | undefined): SharedGroupLocalState {
  if (!group) return 'new';
  return group.deletedAt ? 'deleted' : 'existing';
}

export function createSharingService(
  ctx: ServiceContext,
  deps: { sharedExpenses: SharedExpenseService },
) {
  const { repos, uow, clock } = ctx;

  /** The portable file for one of my groups (validated, accounts stripped). */
  async function snapshot(groupId: string): Promise<SharedGroupFile> {
    const group = await repos.groups.get(groupId);
    if (!group || group.deletedAt) throw new DomainError('notFound');
    const [people, expenses, settlements] = await Promise.all([
      repos.people.list({ includeDeleted: true }),
      repos.sharedExpenses.listByGroup(groupId, { includeDeleted: true }),
      repos.settlements.listByGroup(groupId, { includeDeleted: true }),
    ]);
    return buildSharedGroupFile({ group, people, expenses, settlements });
  }

  /** A share-link payload for the group (put it after `#group=`). */
  async function createLink(groupId: string): Promise<string> {
    const file = await snapshot(groupId);
    const { encodeSharedGroupLink } = await import('./link');
    return encodeSharedGroupLink(file);
  }

  /** Decodes and validates a share-link payload. */
  async function readLink(payload: string): Promise<SharedGroupFile> {
    const { decodeSharedGroupLink } = await import('./link');
    return decodeSharedGroupLink(payload);
  }

  async function preview(input: SharedGroupFile): Promise<SharedGroupPreview> {
    const file = parseSharedGroupFile(input);
    const [people, local] = await Promise.all([
      repos.people.list({ includeDeleted: true }),
      repos.groups.get(file.group.id),
    ]);
    return {
      ...summarizeSharedGroupFile(file),
      state: localState(local),
      selfMemberId: groupSelfId(file.group, selfIdsOf(people)) ?? null,
    };
  }

  /**
   * Merges a group file into this device in one unit of work.
   *
   * - People this device doesn't know are created (former members as deleted, so they only
   *   label history); local names are never overwritten. Members are always alive here.
   * - Group info, expenses and settlements: the newer version wins. A group that is new or
   *   deleted on this device is taken from the file as-is (restoring it with its history).
   * - Records that belong to another group or to no group here are never touched.
   */
  async function importFile(
    input: SharedGroupFile,
    options: SharedGroupImportOptions = {},
  ): Promise<SharedGroupImportResult> {
    const file = parseSharedGroupFile(input);
    const info = file.group;
    return uow.run(async () => {
      const at = nowIso(ctx);
      const people = await repos.people.list({ includeDeleted: true });
      const me = groupSelfId(info, selfIdsOf(people)) ?? options.selfMemberId ?? null;
      const knownMember = me !== null && info.memberIds.includes(me);
      if (!knownMember && (options.requireSelf !== false || options.selfMemberId)) {
        throw new SharedGroupError('invalidMember');
      }

      const local = await repos.groups.get(info.id);
      const state = localState(local);
      const fresh = state !== 'existing';
      let changes = 0;

      const peopleById = new Map(people.map((person) => [person.id, person]));
      const members = new Set(info.memberIds);
      for (const shared of file.people) {
        const current = peopleById.get(shared.id);
        const isMember = members.has(shared.id);
        if (!current) {
          await repos.people.put(
            personSchema.parse({
              ...newBase(shared.id, clock.now()),
              deletedAt: isMember ? null : at,
              name: shared.name,
              note: '',
              avatarColor: shared.avatarColor || pickAvatarColor(shared.id),
              isSelf: shared.id === me,
              phone: null,
              email: null,
            }),
          );
          changes++;
          continue;
        }
        const becomesMe = shared.id === me && !current.isSelf;
        const revive = isMember && current.deletedAt !== null;
        if (becomesMe || revive) {
          await repos.people.put({
            ...current,
            isSelf: current.isSelf || becomesMe,
            deletedAt: revive ? null : current.deletedAt,
            updatedAt: at,
          });
          changes++;
        }
      }

      const live = options.live ?? false;
      if (!local || fresh || isNewer(info, groupInfo(local), identity)) {
        await repos.groups.put(
          groupSchema.parse({
            ...local,
            ...info,
            deletedAt: null,
            schemaVersion: CURRENT_SCHEMA_VERSION,
            shared: (local?.shared ?? false) || live,
          }),
        );
        changes++;
      } else if (live && !local.shared) {
        // A device-local flag: leave `updatedAt` alone so it never outranks real edits.
        await repos.groups.put({ ...local, shared: true });
      }

      for (const remote of file.expenses) {
        const current = await repos.sharedExpenses.get(remote.id);
        if (current && current.groupId !== info.id) continue;
        if (
          current &&
          (fresh
            ? sameContent(current, remote, sharedContent)
            : !isNewer(remote, current, sharedContent))
        ) {
          continue;
        }
        await deps.sharedExpenses.putShared(remote);
        changes++;
      }

      for (const remote of file.settlements) {
        const current = await repos.settlements.get(remote.id);
        if (current && current.groupId !== info.id) continue;
        if (
          current &&
          (fresh
            ? sameContent(current, remote, sharedContent)
            : !isNewer(remote, current, sharedContent))
        ) {
          continue;
        }
        await deps.sharedExpenses.putSharedSettlement(remote);
        changes++;
      }

      return { groupId: info.id, state, changes };
    });
  }

  return { snapshot, createLink, readLink, preview, importFile };
}

export type SharingService = ReturnType<typeof createSharingService>;
