/**
 * Pure helpers for the portable group format (see `src/core/domain/shared-group.ts`): build a
 * file from local records, compare versions, merge two files, and summarize one for previews.
 * Nothing here touches storage, the network or compression.
 */
import { z } from 'zod';
import {
  SHARED_GROUP_FORMAT,
  SHARED_GROUP_VERSION,
  SharedGroupError,
  sharedGroupFileSchema,
  type Group,
  type Person,
  type Settlement,
  type SharedExpense,
  type SharedGroupFile,
  type SharedGroupInfo,
  type SharedGroupPerson,
} from '@/core/domain';
import { stableStringify } from '@/core/sync/ops';

export interface SharedGroupSource {
  group: Group;
  /** Local people (deleted included); only the ones the group refers to are exported. */
  people: readonly Person[];
  /** The group's expenses and settlements, deleted included (tombstones travel too). */
  expenses: readonly SharedExpense[];
  settlements: readonly Settlement[];
}

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Shared fields of a group; the `shared` flag and soft-delete state stay on each device. */
export function groupInfo(group: Group | SharedGroupInfo): SharedGroupInfo {
  return {
    id: group.id,
    name: group.name,
    currency: group.currency,
    icon: group.icon,
    color: group.color,
    memberIds: [...group.memberIds],
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

/** What other members see of an expense or settlement: no account, no local schema stamp. */
export function sharedContent(record: SharedExpense | Settlement): Record<string, unknown> {
  const content: Record<string, unknown> = { ...record };
  delete content.accountId;
  delete content.schemaVersion;
  return content;
}

function personIdsOf(expense: SharedExpense): string[] {
  return [...expense.payers, ...expense.splits, ...expense.splitInputs].map((row) => row.personId);
}

/**
 * Builds the portable file for one group. Accounts are stripped, people carry only a name and a
 * color, and the result is validated so a device never publishes something others would reject.
 */
export function buildSharedGroupFile(source: SharedGroupSource): SharedGroupFile {
  const { group } = source;
  const expenses = source.expenses
    .filter((expense) => expense.groupId === group.id)
    .map((expense) => ({ ...expense, accountId: null }))
    .sort(byId);
  const settlements = source.settlements
    .filter((settlement) => settlement.groupId === group.id)
    .map((settlement) => ({ ...settlement, accountId: null }))
    .sort(byId);

  const needed = new Set<string>(group.memberIds);
  for (const expense of expenses) for (const id of personIdsOf(expense)) needed.add(id);
  for (const settlement of settlements) {
    needed.add(settlement.fromPersonId);
    needed.add(settlement.toPersonId);
  }
  const peopleById = new Map(source.people.map((person) => [person.id, person]));
  const people: SharedGroupPerson[] = [...needed].sort().map((id) => {
    const person = peopleById.get(id);
    const name = person?.name.trim().slice(0, 80) ?? '';
    if (!name && person?.isSelf) throw new SharedGroupError('selfNameRequired');
    return { id, name: name || '?', avatarColor: person?.avatarColor ?? 'slate' };
  });

  return parseSharedGroupFile({
    format: SHARED_GROUP_FORMAT,
    version: SHARED_GROUP_VERSION,
    group: groupInfo(group),
    people,
    expenses,
    settlements,
  });
}

/** Validates untrusted input. Newer formats or records fail with `newerVersion`. */
export function parseSharedGroupFile(value: unknown): SharedGroupFile {
  const result = sharedGroupFileSchema.safeParse(value);
  if (result.success) return result.data;
  const newer = result.error.issues.some((issue) => issue.message === 'newerVersion');
  if (newer) throw new SharedGroupError('newerVersion');
  // A newer format version can also fail plain validation before the version check runs.
  const header = z.object({ version: z.int() }).safeParse(value);
  if (header.success && header.data.version > SHARED_GROUP_VERSION) {
    throw new SharedGroupError('newerVersion');
  }
  throw new SharedGroupError('invalid');
}

/** Canonical JSON (sorted keys): equal files always serialize to the same text. */
export function serializeSharedGroupFile(file: SharedGroupFile): string {
  return stableStringify(file);
}

function timeOf(iso: string): number {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? 0 : time;
}

/**
 * Record-level last-write-wins: the later `updatedAt` wins; at the same instant the larger
 * canonical content wins, so every device picks the same version in any order. Equal content
 * never "wins" (nothing to apply).
 */
export function isNewer<T extends { updatedAt: string }>(
  candidate: T,
  current: T,
  content: (record: T) => unknown,
): boolean {
  const diff = timeOf(candidate.updatedAt) - timeOf(current.updatedAt);
  if (diff !== 0) return diff > 0;
  return stableStringify(content(candidate)) > stableStringify(content(current));
}

export function sameContent<T>(a: T, b: T, content: (record: T) => unknown): boolean {
  return stableStringify(content(a)) === stableStringify(content(b));
}

function mergeById<T extends { id: string; updatedAt: string }>(
  base: readonly T[],
  incoming: readonly T[],
  content: (record: T) => unknown,
): T[] {
  const merged = new Map(base.map((record) => [record.id, record]));
  for (const record of incoming) {
    const current = merged.get(record.id);
    if (!current || isNewer(record, current, content)) merged.set(record.id, record);
  }
  return [...merged.values()].sort(byId);
}

/**
 * Merges two versions of the same group. Group info, expenses and settlements use last-write-wins
 * per record (commutative and idempotent). People are first-writer-wins: an existing entry in
 * `base` is kept, so a local rename never ping-pongs between members.
 */
export function mergeSharedGroupFiles(
  base: SharedGroupFile,
  incoming: SharedGroupFile,
): SharedGroupFile {
  if (base.group.id !== incoming.group.id) throw new SharedGroupError('invalid');
  const people = new Map(base.people.map((person) => [person.id, person]));
  for (const person of incoming.people) if (!people.has(person.id)) people.set(person.id, person);
  return parseSharedGroupFile({
    format: SHARED_GROUP_FORMAT,
    version: SHARED_GROUP_VERSION,
    group: isNewer(incoming.group, base.group, groupInfo) ? incoming.group : base.group,
    people: [...people.values()].sort(byId),
    expenses: mergeById(base.expenses, incoming.expenses, sharedContent),
    settlements: mergeById(base.settlements, incoming.settlements, sharedContent),
  });
}

export interface SharedGroupSummary {
  groupId: string;
  name: string;
  currency: string;
  icon: string;
  color: string;
  members: SharedGroupPerson[];
  expenseCount: number;
  settlementCount: number;
  /** Total spent per currency (alive expenses), largest first. */
  totals: { currency: string; amount: number }[];
  /** The latest change anywhere in the file. */
  updatedAt: string;
}

export function summarizeSharedGroupFile(file: SharedGroupFile): SharedGroupSummary {
  const people = new Map(file.people.map((person) => [person.id, person]));
  const alive = file.expenses.filter((expense) => !expense.deletedAt);
  const totals = new Map<string, number>();
  for (const expense of alive) {
    totals.set(expense.currency, (totals.get(expense.currency) ?? 0) + expense.totalAmount);
  }
  let updatedAt = file.group.updatedAt;
  for (const record of [...file.expenses, ...file.settlements]) {
    if (timeOf(record.updatedAt) > timeOf(updatedAt)) updatedAt = record.updatedAt;
  }
  return {
    groupId: file.group.id,
    name: file.group.name,
    currency: file.group.currency,
    icon: file.group.icon,
    color: file.group.color,
    members: file.group.memberIds.flatMap((id) => {
      const person = people.get(id);
      return person ? [person] : [];
    }),
    expenseCount: alive.length,
    settlementCount: file.settlements.filter((settlement) => !settlement.deletedAt).length,
    totals: [...totals.entries()]
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => b.amount - a.amount || a.currency.localeCompare(b.currency)),
    updatedAt,
  };
}
