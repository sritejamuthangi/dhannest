import {
  DomainError,
  newBase,
  templateSchema,
  type CurrencyCode,
  type QuickTemplate,
  type TransactionType,
} from '@/core/domain';
import {
  newReceipt,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';

export interface TemplateInput {
  name: string;
  type: TransactionType;
  amount?: number | null;
  currency?: CurrencyCode | null;
  accountId?: string | null;
  categoryId?: string | null;
  note?: string;
  personIds?: string[];
}

export function createTemplateService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  async function list(): Promise<QuickTemplate[]> {
    return (await repos.templates.list()).sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) ||
        a.sortOrder - b.sortOrder ||
        a.createdAt.localeCompare(b.createdAt),
    );
  }

  async function create(input: TemplateInput): Promise<QuickTemplate> {
    if (!input.name.trim()) throw new DomainError('nameRequired');
    return uow.run(async () => {
      const all = await repos.templates.list({ includeDeleted: true });
      const template = templateSchema.parse({
        ...newBase(ids.newId(), clock.now()),
        name: input.name.trim().slice(0, 60),
        type: input.type,
        amount: input.amount ?? null,
        currency: input.currency ?? null,
        accountId: input.accountId ?? null,
        categoryId: input.categoryId ?? null,
        note: (input.note ?? '').trim().slice(0, 500),
        personIds: [...new Set(input.personIds ?? [])],
        sortOrder: all.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1,
      });
      await repos.templates.put(template);
      return template;
    });
  }

  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const template = await repos.templates.get(id);
      if (!template || template.deletedAt) throw new DomainError('notFound');
      await softDeleteMany(ctx, receipt, 'templates', [id]);
    });
    return receipt;
  }

  /** Marks a template as used (keeps "recent" ordering). */
  async function touch(id: string): Promise<void> {
    const template = await repos.templates.get(id);
    if (!template || template.deletedAt) return;
    await repos.templates.put({ ...template, updatedAt: nowIso(ctx) });
  }

  return { list, create, remove, touch };
}

export type TemplateService = ReturnType<typeof createTemplateService>;
