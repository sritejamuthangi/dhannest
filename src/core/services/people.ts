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

export interface PersonInput {
  name: string;
  note?: string;
  avatarColor?: string;
  email?: string | null;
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

export function createPeopleService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  async function selfIds(): Promise<Set<string>> {
    return selfIdsOf(await repos.people.list());
  }

  /** The primary "me" record, created on first use. */
  async function ensureSelf(name = ''): Promise<Person> {
    return uow.run(async () => {
      const existing = (await repos.people.list()).filter((person) => person.isSelf);
      const sorted = existing.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      if (sorted[0]) {
        if (name.trim() && !sorted[0].name) {
          const renamed = { ...sorted[0], name: name.trim(), updatedAt: nowIso(ctx) };
          await repos.people.put(renamed);
          return renamed;
        }
        return sorted[0];
      }
      const id = ids.newId();
      const self = personSchema.parse({
        ...newBase(id, clock.now()),
        name: name.trim(),
        note: '',
        avatarColor: pickAvatarColor(id),
        isSelf: true,
        email: null,
      });
      await repos.people.put(self);
      return self;
    });
  }

  async function create(input: PersonInput, id: string = ids.newId()): Promise<Person> {
    if (!input.name.trim()) throw new DomainError('nameRequired');
    return uow.run(async () => {
      const person = personSchema.parse({
        ...newBase(id, clock.now()),
        name: input.name.trim(),
        note: input.note?.trim() ?? '',
        avatarColor: input.avatarColor ?? pickAvatarColor(input.name.trim()),
        isSelf: false,
        email: input.email?.trim() ? input.email.trim().toLowerCase() : null,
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
      const next = personSchema.parse({
        ...current,
        name: patch.name?.trim() ?? current.name,
        note: patch.note?.trim() ?? current.note,
        avatarColor: patch.avatarColor ?? current.avatarColor,
        email:
          patch.email === undefined
            ? current.email
            : patch.email?.trim()
              ? patch.email.trim().toLowerCase()
              : null,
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
      const memberIds = patch.memberIds ? [...new Set(patch.memberIds)] : current.memberIds;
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
    });
    return receipt;
  }

  return { selfIds, ensureSelf, create, update, remove, createGroup, updateGroup, removeGroup };
}

export type PeopleService = ReturnType<typeof createPeopleService>;
