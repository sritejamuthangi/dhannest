import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION, idSchema, timestampSchema } from './base';
import { currencySchema, settlementSchema, sharedExpenseSchema } from './entities';

/**
 * Portable format for one group, used by
 * - *share links*: a snapshot in the URL fragment (compressed), imported as a local copy, and
 * - *live groups*: a JSON file in the owner's Google Drive that every member merges.
 *
 * It contains only group data: never accounts, personal transactions, budgets, settings or
 * device-local metadata. Personal fields of shared records (`accountId`) must be null and people
 * carry no contact details, so a member's accounts, phone numbers and emails can never leak.
 */
export const SHARED_GROUP_FORMAT = 'dhannest-group';
export const SHARED_GROUP_VERSION = 1;

/** Hard caps for untrusted files and links. */
export const MAX_SHARED_GROUP_PEOPLE = 500;
export const MAX_SHARED_GROUP_EXPENSES = 10_000;
export const MAX_SHARED_GROUP_SETTLEMENTS = 10_000;
/** Decoded JSON size. */
export const MAX_SHARED_GROUP_BYTES = 8 * 1024 * 1024;
/** Encoded link payload length (characters). */
export const MAX_SHARED_GROUP_LINK_LENGTH = 512 * 1024;

/** A person as other members see them: a display name and avatar color only. */
export const sharedGroupPersonSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(80),
  avatarColor: z.string().max(32),
});
export type SharedGroupPerson = z.infer<typeof sharedGroupPersonSchema>;

/** The shared fields of a group (the `shared` flag is device-local and never travels). */
export const sharedGroupInfoSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(80),
  currency: currencySchema,
  icon: z.string().max(40),
  color: z.string().max(32),
  memberIds: z.array(idSchema).min(2).max(100),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type SharedGroupInfo = z.infer<typeof sharedGroupInfoSchema>;

export const sharedGroupFileSchema = z
  .object({
    format: z.literal(SHARED_GROUP_FORMAT),
    version: z.int().positive(),
    group: sharedGroupInfoSchema,
    people: z.array(sharedGroupPersonSchema).max(MAX_SHARED_GROUP_PEOPLE),
    /** Deleted records are kept as tombstones so deletions reach every member. */
    expenses: z.array(sharedExpenseSchema).max(MAX_SHARED_GROUP_EXPENSES),
    settlements: z.array(settlementSchema).max(MAX_SHARED_GROUP_SETTLEMENTS),
  })
  .superRefine((file, ctx) => {
    const fail = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: 'custom', message, path });

    if (file.version > SHARED_GROUP_VERSION) {
      fail('newerVersion', ['version']);
      return;
    }
    for (const [key, records] of [
      ['expenses', file.expenses],
      ['settlements', file.settlements],
    ] as const) {
      for (const [index, record] of records.entries()) {
        if (record.schemaVersion > CURRENT_SCHEMA_VERSION) {
          fail('newerVersion', [key, index, 'schemaVersion']);
          return;
        }
      }
    }

    const people = new Set(file.people.map((person) => person.id));
    if (people.size !== file.people.length) fail('duplicatePerson', ['people']);
    if (new Set(file.group.memberIds).size !== file.group.memberIds.length) {
      fail('duplicateMember', ['group', 'memberIds']);
    }
    for (const memberId of file.group.memberIds) {
      if (!people.has(memberId)) fail('missingPerson', ['group', 'memberIds']);
    }

    for (const [index, expense] of file.expenses.entries()) {
      if (expense.accountId !== null) fail('personalAccount', ['expenses', index, 'accountId']);
      if (expense.groupId !== file.group.id) fail('wrongGroup', ['expenses', index, 'groupId']);
      for (const { personId } of [...expense.payers, ...expense.splits, ...expense.splitInputs]) {
        if (!people.has(personId)) fail('missingPerson', ['expenses', index]);
      }
    }
    for (const [index, settlement] of file.settlements.entries()) {
      if (settlement.accountId !== null) {
        fail('personalAccount', ['settlements', index, 'accountId']);
      }
      if (settlement.groupId !== file.group.id) {
        fail('wrongGroup', ['settlements', index, 'groupId']);
      }
      if (!people.has(settlement.fromPersonId) || !people.has(settlement.toPersonId)) {
        fail('missingPerson', ['settlements', index]);
      }
    }

    if (new Set(file.expenses.map((expense) => expense.id)).size !== file.expenses.length) {
      fail('duplicateExpense', ['expenses']);
    }
    const settlementIds = new Set(file.settlements.map((settlement) => settlement.id));
    if (settlementIds.size !== file.settlements.length) {
      fail('duplicateSettlement', ['settlements']);
    }
  });
export type SharedGroupFile = z.infer<typeof sharedGroupFileSchema>;

export const SHARED_GROUP_ERROR_CODES = [
  /** No Google client id (or Picker keys) for this deployment. */
  'notConfigured',
  /** A Google sign-in is needed (tokens live in memory only). */
  'signedOut',
  'popupBlocked',
  'offline',
  'denied',
  'notFound',
  'quota',
  'rateLimit',
  /** The link or file is malformed or fails validation. */
  'invalid',
  /** Made by a newer app version; update first. */
  'newerVersion',
  'tooLarge',
  /** The chosen "this is me" member is not part of the group. */
  'invalidMember',
  /** Others need a name for you before the group can be shared. */
  'selfNameRequired',
  'generic',
] as const;
export type SharedGroupErrorCode = (typeof SHARED_GROUP_ERROR_CODES)[number];

export function isSharedGroupErrorCode(value: unknown): value is SharedGroupErrorCode {
  return (SHARED_GROUP_ERROR_CODES as readonly unknown[]).includes(value);
}

/** Stable codes only; messages never contain names, amounts or file ids. */
export class SharedGroupError extends Error {
  readonly code: SharedGroupErrorCode;

  constructor(code: SharedGroupErrorCode) {
    super(code);
    this.name = 'SharedGroupError';
    this.code = code;
  }
}
