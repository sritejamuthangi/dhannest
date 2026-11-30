'use client';

import { MoreHorizontal, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import type { Category, CategoryKind } from '@/core/domain';
import { buildCategoryTree } from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, IconTile } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/overlays';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useLabels } from '@/hooks/use-labels';
import { useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { CategorySheet } from './category-sheet';

export function CategoriesScreen() {
  const t = useTranslations('categories');
  const tCommon = useTranslations('common');
  const services = useServices();
  const labels = useLabels();
  const { categories } = useAppData();
  const showError = useErrorToast();
  const undoDelete = useUndoDelete();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [parentPreset, setParentPreset] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

  const tree = useMemo(() => buildCategoryTree(categories, kind), [categories, kind]);

  function openCreate(parentId: string | null = null) {
    setEditing(null);
    setParentPreset(parentId);
    setSheetOpen(true);
  }

  function openEdit(category: Category) {
    setEditing(category);
    setParentPreset(null);
    setSheetOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      const receipt = await services.categories.remove(deleteTarget.id);
      undoDelete(t('deleted'), receipt);
      setDeleteTarget(null);
    } catch (error) {
      showError(error);
    }
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          <Button variant="gradient" size="sm" onClick={() => openCreate()}>
            <Plus />
            {t('add')}
          </Button>
        }
      />

      <div className="mb-4 max-w-sm">
        <SegmentedControl
          value={kind}
          onChange={setKind}
          label={tCommon('type')}
          options={[
            { value: 'expense', label: t('kinds.expense') },
            { value: 'income', label: t('kinds.income') },
          ]}
        />
      </div>

      {tree.length === 0 ? (
        <EmptyState
          icon={<Tag />}
          title={tCommon('noResults')}
          action={
            <Button variant="gradient" onClick={() => openCreate()}>
              <Plus />
              {t('add')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-2">
          {tree.map((node) => (
            <div key={node.category.id} className="grid gap-1.5">
              <CategoryRow
                category={node.category}
                childCount={node.children.length}
                onEdit={() => openEdit(node.category)}
                onAddSub={() => openCreate(node.category.id)}
                onDelete={() => setDeleteTarget(node.category)}
              />
              {node.children.length ? (
                <div className="grid gap-1.5 ps-8">
                  {node.children.map((child) => (
                    <CategoryRow
                      key={child.id}
                      category={child}
                      child
                      onEdit={() => openEdit(child)}
                      onDelete={() => setDeleteTarget(child)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <CategorySheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        category={editing}
        parentId={parentPreset}
        kind={kind}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t('deleteTitle', {
          name: deleteTarget ? labels.categoryName(deleteTarget) : '',
        })}
        description={t('deleteBody')}
        confirmLabel={tCommon('delete')}
        onConfirm={confirmDelete}
      />
    </>
  );
}

function CategoryRow({
  category,
  child = false,
  childCount = 0,
  onEdit,
  onAddSub,
  onDelete,
}: {
  category: Category;
  child?: boolean;
  childCount?: number;
  onEdit: () => void;
  onAddSub?: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('categories');
  const tCommon = useTranslations('common');
  const labels = useLabels();
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-surface/50 p-2.5 transition-colors hover:bg-accent/40">
      <button
        type="button"
        onClick={onEdit}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-start focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
      >
        <IconTile icon={category.icon} color={category.color} size={child ? 'sm' : 'md'} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{labels.categoryName(category)}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {t(`kinds.${category.kind}`)}
            {childCount ? ` · ${childCount}` : ''}
            {category.archived ? ` · ${tCommon('archived')}` : ''}
          </span>
        </span>
      </button>
      <Menu>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={tCommon('more')}
            className="text-muted-foreground"
          >
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem onSelect={onEdit}>
            <Pencil />
            {tCommon('edit')}
          </MenuItem>
          {onAddSub ? (
            <MenuItem onSelect={onAddSub}>
              <Plus />
              {t('addSub')}
            </MenuItem>
          ) : null}
          <MenuSeparator />
          <MenuItem destructive onSelect={onDelete}>
            <Trash2 />
            {tCommon('delete')}
          </MenuItem>
        </MenuContent>
      </Menu>
    </div>
  );
}
