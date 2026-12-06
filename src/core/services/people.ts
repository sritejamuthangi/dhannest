import {
  DomainError,
  groupSchema,
  isCurrencyCode,
  newBase,
  personSchema,
  type CurrencyCode,
  type Group,
  type Person,
} from '@/core/domain';
import { pickAvatarColor } from './defaults';
import {
  newReceipt,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';
import { recordActivity, settlementActivity, sharedExpenseActivity } from './activity';

export interface PersonInput {
  name: string;
  note?: string;
  avatarColor?: string;
  /** Digits only after normalization; friends need a phone or an email. */
  phone?: string | null;
  email?: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\d{5,15}$/;

/** Digits only, without leading zeros, so formatting and country prefixes can't hide duplicates. */
export function normalizePhone(value: string | null | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '').replace(/^0+/, '');
  return digits || null;
}

/** Trimmed and lowercased, so `Ravi@Example.com` and `ravi@example.com` are the same friend. */
export function normalizeEmail(value: string | null | undefined): string | null {
  const email = (value ?? '').trim().toLowerCase();
  return email || null;
}

function assertContact(phone: string | null, email: string | null): void {
  if (!phone && !email) throw new DomainError('contactRequired');
  if (phone && !PHONE_PATTERN.test(phone)) throw new DomainError('validation');
  if (email && !EMAIL_PATTERN.test(email)) throw new DomainError('validation');
}

export interface GroupInput {
  name: string;
  memberIds: string[];
  currency: CurrencyCode;
  icon?: string;
  color?: string;
}

export function selfIdsOf(people: readonly Person[]): Set<string> {
  return new Set(
    people.filter((person) => person.isSelf && !person.deletedAt).map((person) => person.id),
  );
}

/**
 * The main "me" record: the oldest alive self record. Joining a shared group can add another
 * self record (the id the group uses for me); the oldest one stays the stable default.
 */
export function primarySelf(people: readonly Person[]): Person | undefined {
  let best: Person | undefined;
  for (const person of people) {
    if (!person.isSelf || person.deletedAt) continue;
    if (
      !best ||
      person.createdAt < best.createdAt ||
      (person.createdAt === best.createdAt && person.id < best.id)
    ) {
      best = person;
    }
  }
  return best;
}

/**
 * The member that stands for me inside a group. Groups shared with me use the id the group
 * already had for me, so everything I add there must use that id to stay one person for others.
 */
export function groupSelfId(
  group: Pick<Group, 'memberIds'>,
  selfIds: ReadonlySet<string>,
): string | undefined {
  return group.memberIds.find((id) => selfIds.has(id));
}

/**
 * Replaces every self id with `meId` (or with the first self id in the list) and drops
 * duplicates, so a list never contains me twice.
 */
export function withSingleSelf(
  ids: readonly string[],
  selfIds: ReadonlySet<string>,
  meId?: string,
): string[] {
  let me = meId;
  const out: string[] = [];
  for (const id of ids) {
    let mapped = id;
    if (selfIds.has(id)) {
      me ??= id;
      mapped = me;
    }
    if (!out.includes(mapped)) out.push(mapped);
  }
  return out;
}

export function createPeopleService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  async function selfIds(): Promise<Set<string>> {
    return selfIdsOf(await repos.people.list());
  }

  /**
   * Friends are identified by a phone number or an email. Deleted friends are ignored, so a
   * removed friend can be added again with the same contact details.
   */
  async function assertUnique(
    phone: string | null,
    email: string | null,
    excludeId: string | null,
  ): Promise<void> {
    for (const person of await repos.people.list()) {
      if (person.deletedAt || person.id === excludeId) continue;
      if (email && person.email?.toLowerCase() === email) throw new DomainError('duplicateEmail');
      if (phone && person.phone === phone) throw new DomainError('duplicatePhone');
    }
  }

  /** The primary "me" record, created on first use. */
  async function ensureSelf(name = ''): Promise<Person> {
    return uow.run(async () => {
      const existing = primarySelf(await repos.people.list());
      if (existing) {
        if (name.trim() && !existing.name) {
          const renamed = { ...existing, name: name.trim(), updatedAt: nowIso(ctx) };
          await repos.people.put(renamed);
          return renamed;
        }
        return existing;
      }
      const id = ids.newId();
      const self = personSchema.parse({
        ...newBase(id, clock.now()),
        name: name.trim(),
        note: '',
        avatarColor: pickAvatarColor(id),
        isSelf: true,
        phone: null,
        email: null,
      });
      await repos.people.put(self);
      return self;
    });
  }

  async function create(input: PersonInput, id: string = ids.newId()): Promise<Person> {
    if (!input.name.trim()) throw new DomainError('nameRequired');
    const phone = normalizePhone(input.phone);
    const email = normalizeEmail(input.email);
    assertContact(phone, email);
    return uow.run(async () => {
      await assertUnique(phone, email, null);
      const person = personSchema.parse({
        ...newBase(id, clock.now()),
        name: input.name.trim(),
        note: input.note?.trim() ?? '',
        avatarColor: input.avatarColor ?? pickAvatarColor(input.name.trim()),
        isSelf: false,
        phone,
        email,
      });
      await repos.people.put(person);
      return person;
    });
  }

  async function update(id: string, patch: Partial<PersonInput>): Promise<Person> {
    return uow.run(async () => {
      const current = await repos.people.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      if (patch.name !== undefined && !patch.name.trim() && !current.isSelf)
        throw new DomainError('nameRequired');
      const phone = patch.phone === undefined ? current.phone : normalizePhone(patch.phone);
      const email = patch.email === undefined ? current.email : normalizeEmail(patch.email);
      if (!current.isSelf) {
        assertContact(phone, email);
        await assertUnique(phone, email, current.id);
      }
      const next = personSchema.parse({
        ...current,
        name: patch.name?.trim() ?? current.name,
        note: patch.note?.trim() ?? current.note,
        avatarColor: patch.avatarColor ?? current.avatarColor,
        phone,
        email,
        updatedAt: nowIso(ctx),
      });
      await repos.people.put(next);
      return next;
    });
  }

  /**
   * Soft-deletes a person. Their shared expenses and settlements stay (history), so balances
   * remain visible if the person is restored. The UI must warn when the balance is non-zero.
   */
  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const person = await repos.people.get(id);
      if (!person || person.deletedAt) throw new DomainError('notFound');
      if (person.isSelf) throw new DomainError('selfRequired');
      await softDeleteMany(ctx, receipt, 'people', [id]);
    });
    return receipt;
  }

  async function createGroup(input: GroupInput, id: string = ids.newId()): Promise<Group> {
    if (!input.name.trim()) throw new DomainError('nameRequired');
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    return uow.run(async () => {
      const self = await ensureSelf();
      const memberIds = [...new Set([self.id, ...input.memberIds])];
      if (memberIds.length < 2) throw new DomainError('groupMemberRequired');
      const group = groupSchema.parse({
        ...newBase(id, clock.now()),
        name: input.name.trim(),
        memberIds,
        currency: input.currency,
        shared: false,
        icon: input.icon ?? 'users',
        color: input.color ?? 'violet',
      });
      await repos.groups.put(group);
      return group;
    });
  }

  async function updateGroup(id: string, patch: Partial<GroupInput>): Promise<Group> {
    return uow.run(async () => {
      const current = await repos.groups.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      if (patch.currency && !isCurrencyCode(patch.currency))
        throw new DomainError('invalidCurrency');
      const mine = await selfIds();
      // Keep me as the member id the group already uses (shared groups know me by that id).
      const memberIds = patch.memberIds
        ? withSingleSelf(patch.memberIds, mine, groupSelfId(current, mine))
        : current.memberIds;
      if (memberIds.length < 2) throw new DomainError('groupMemberRequired');
      const next = groupSchema.parse({
        ...current,
        name: patch.name?.trim() || current.name,
        memberIds,
        currency: patch.currency ?? current.currency,
        icon: patch.icon ?? current.icon,
        color: patch.color ?? current.color,
        updatedAt: nowIso(ctx),
      });
      await repos.groups.put(next);
      return next;
    });
  }

  /** Soft-deletes a group with its expenses, settlements and their linked transactions. */
  async function removeGroup(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const group = await repos.groups.get(id);
      if (!group || group.deletedAt) throw new DomainError('notFound');
      const expenses = await repos.sharedExpenses.listByGroup(id);
      const settlements = await repos.settlements.listByGroup(id);
      const linked = [];
      for (const expense of expenses)
        linked.push(...(await repos.transactions.findBySharedExpense(expense.id)));
      for (const settlement of settlements)
        linked.push(...(await repos.transactions.findBySettlement(settlement.id)));
      await softDeleteMany(ctx, receipt, 'groups', [id]);
      await softDeleteMany(
        ctx,
        receipt,
        'sharedExpenses',
        expenses.map((expense) => expense.id),
      );
      await softDeleteMany(
        ctx,
        receipt,
        'settlements',
        settlements.map((settlement) => settlement.id),
      );
      await softDeleteMany(
        ctx,
        receipt,
        'transactions',
        linked.map((tx) => tx.id),
      );
      for (const expense of expenses) {
        await recordActivity(ctx, sharedExpenseActivity(expense, 'deleted'));
      }
      for (const settlement of settlements) {
        await recordActivity(ctx, settlementActivity(settlement, 'deleted'));
      }
    });
    return receipt;
  }

  return { selfIds, ensureSelf, create, update, remove, createGroup, updateGroup, removeGroup };
}

export type PeopleService = ReturnType<typeof createPeopleService>;
