import {
  categorySchema,
  DomainError,
  newBase,
  type Category,
  type CategoryKind,
  type Transaction,
} from '@/core/domain';
import { DEFAULT_CATEGORIES, defaultCategoryId } from './defaults';
import {
  newReceipt,
  nowIso,
  softDeleteMany,
  type DeletionReceipt,
  type ServiceContext,
} from './context';

export interface CategoryInput {
  name: string;
  kind: CategoryKind;
  parentId?: string | null;
  icon?: string;
  color?: string;
  keywords?: string[];
}

export interface CategoryNode {
  category: Category;
  children: Category[];
}

/** Groups alive categories of a kind into parents with their subcategories (sorted). */
export function buildCategoryTree(
  categories: readonly Category[],
  kind?: CategoryKind,
): CategoryNode[] {
  const alive = categories.filter(
    (category) => !category.deletedAt && (!kind || category.kind === kind),
  );
  const sort = (a: Category, b: Category) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);
  const ids = new Set(alive.map((category) => category.id));
  return alive
    .filter((category) => category.parentId === null || !ids.has(category.parentId))
    .sort(sort)
    .map((category) => ({
      category,
      children: alive.filter((child) => child.parentId === category.id).sort(sort),
    }));
}

/** Maps every category id to its top-level ancestor id (for report rollups). */
export function rootCategoryMap(categories: readonly Category[]): Map<string, string> {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const roots = new Map<string, string>();
  for (const category of categories) {
    let current: Category | undefined = category;
    let guard = 0;
    while (current?.parentId && byId.has(current.parentId) && guard++ < 10) {
      current = byId.get(current.parentId);
    }
    roots.set(category.id, current?.id ?? category.id);
  }
  return roots;
}

/** Ids of a category and all its descendants. */
export function categoryWithDescendants(
  categories: readonly Category[],
  rootId: string,
): Set<string> {
  const result = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const category of categories) {
      if (category.parentId && result.has(category.parentId) && !result.has(category.id)) {
        result.add(category.id);
        grew = true;
      }
    }
  }
  return result;
}

/**
 * Ranks categories for the fast-entry chips: frequency over the last 90 days weighted by
 * recency, then the configured order.
 */
export function rankCategoriesByUsage(
  categories: readonly Category[],
  transactions: readonly Transaction[],
  kind: CategoryKind,
  today: string,
): Category[] {
  const cutoff = new Date(`${today}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - 90);
  const cutoffIso = cutoff.toISOString().slice(0, 10);
  const scores = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.deletedAt || !tx.categoryId || tx.type !== kind || tx.date < cutoffIso) continue;
    const ageDays = Math.max(
      0,
      (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${tx.date}T00:00:00Z`)) / 86_400_000,
    );
    scores.set(tx.categoryId, (scores.get(tx.categoryId) ?? 0) + 1 + 1 / (1 + ageDays));
  }
  return categories
    .filter((category) => !category.deletedAt && !category.archived && category.kind === kind)
    .sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || a.sortOrder - b.sortOrder);
}

export function createCategoryService(ctx: ServiceContext) {
  const { repos, uow, clock, ids } = ctx;

  async function nextSortOrder(): Promise<number> {
    const all = await repos.categories.list({ includeDeleted: true });
    return all.reduce((max, category) => Math.max(max, category.sortOrder), -1) + 1;
  }

  async function create(input: CategoryInput): Promise<Category> {
    if (!input.name.trim()) throw new DomainError('nameRequired');
    return uow.run(async () => {
      if (input.parentId) {
        const parent = await repos.categories.get(input.parentId);
        if (!parent || parent.deletedAt) throw new DomainError('notFound');
        if (parent.kind !== input.kind) throw new DomainError('categoryKindMismatch');
      }
      const category = categorySchema.parse({
        ...newBase(ids.newId(), clock.now()),
        name: input.name.trim(),
        nameKey: null,
        kind: input.kind,
        parentId: input.parentId ?? null,
        icon: input.icon ?? 'tag',
        color: input.color ?? 'slate',
        sortOrder: await nextSortOrder(),
        archived: false,
        keywords: (input.keywords ?? []).map((word) => word.trim()).filter(Boolean),
      });
      await repos.categories.put(category);
      return category;
    });
  }

  async function update(
    id: string,
    patch: Partial<CategoryInput> & { archived?: boolean; sortOrder?: number },
  ): Promise<Category> {
    return uow.run(async () => {
      const current = await repos.categories.get(id);
      if (!current || current.deletedAt) throw new DomainError('notFound');
      const renamed = patch.name !== undefined && patch.name.trim() !== '';
      if (patch.name !== undefined && !renamed && !current.nameKey)
        throw new DomainError('nameRequired');
      if (patch.parentId) {
        if (patch.parentId === id) throw new DomainError('validation');
        const parent = await repos.categories.get(patch.parentId);
        if (!parent || parent.deletedAt) throw new DomainError('notFound');
        if (parent.kind !== (patch.kind ?? current.kind))
          throw new DomainError('categoryKindMismatch');
      }
      const next = categorySchema.parse({
        ...current,
        name: renamed ? (patch.name ?? '').trim() : current.name,
        // Renaming a default category turns it into a user-named one; clearing the name restores it.
        nameKey: renamed ? null : current.nameKey,
        kind: patch.kind ?? current.kind,
        parentId: patch.parentId === undefined ? current.parentId : patch.parentId,
        icon: patch.icon ?? current.icon,
        color: patch.color ?? current.color,
        keywords: patch.keywords ?? current.keywords,
        archived: patch.archived ?? current.archived,
        sortOrder: patch.sortOrder ?? current.sortOrder,
        updatedAt: nowIso(ctx),
      });
      await repos.categories.put(next);
      return next;
    });
  }

  /** Soft-deletes a category with its subcategories and their budgets (undoable). */
  async function remove(id: string): Promise<DeletionReceipt> {
    const receipt = newReceipt(ctx);
    await uow.run(async () => {
      const all = await repos.categories.list();
      if (!all.some((category) => category.id === id)) throw new DomainError('notFound');
      const affected = categoryWithDescendants(all, id);
      const budgets = (await repos.budgets.list()).filter(
        (budget) => budget.categoryId !== null && affected.has(budget.categoryId),
      );
      await softDeleteMany(ctx, receipt, 'categories', [...affected]);
      await softDeleteMany(
        ctx,
        receipt,
        'budgets',
        budgets.map((budget) => budget.id),
      );
    });
    return receipt;
  }

  /** Creates the default categories (stable ids) that do not exist yet. Never resurrects deleted ones. */
  async function seedDefaults(): Promise<number> {
    return uow.run(async () => {
      const now = clock.now();
      let created = 0;
      for (const [index, def] of DEFAULT_CATEGORIES.entries()) {
        const id = defaultCategoryId(def.key);
        if (await repos.categories.get(id)) continue;
        await repos.categories.put(
          categorySchema.parse({
            ...newBase(id, now),
            name: '',
            nameKey: def.key,
            kind: def.kind,
            parentId: def.parent ? defaultCategoryId(def.parent) : null,
            icon: def.icon,
            color: def.color,
            sortOrder: index,
            archived: false,
            keywords: def.keywords,
          }),
        );
        created++;
      }
      return created;
    });
  }

  return { create, update, remove, seedDefaults };
}

export type CategoryService = ReturnType<typeof createCategoryService>;
