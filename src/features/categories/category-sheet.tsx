'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { Category, CategoryKind } from '@/core/domain';
import { categoryWithDescendants } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Field, Input, Label, NativeSelect } from '@/components/ui/form';
import { ColorPicker, IconPicker } from '@/components/ui/pickers';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useLabels } from '@/hooks/use-labels';
import { useServices } from '@/hooks/use-live-query';

export function CategorySheet({
  open,
  onOpenChange,
  category,
  parentId: presetParentId,
  kind: presetKind,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: Category | null;
  parentId?: string | null;
  kind?: CategoryKind;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <CategoryForm
          key={`${category?.id ?? 'new'}:${presetParentId ?? ''}:${presetKind ?? ''}`}
          category={category ?? null}
          presetParentId={presetParentId ?? null}
          presetKind={presetKind}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function CategoryForm({
  category,
  presetParentId,
  presetKind,
  onClose,
}: {
  category: Category | null;
  presetParentId: string | null;
  presetKind?: CategoryKind;
  onClose: () => void;
}) {
  const t = useTranslations('categories');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const services = useServices();
  const labels = useLabels();
  const showError = useErrorToast();
  const { categories } = useAppData();
  const [name, setName] = useState(() => (category ? labels.categoryName(category) : ''));
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? presetKind ?? 'expense');
  const [parentId, setParentId] = useState<string | null>(
    category ? category.parentId : presetParentId,
  );
  const [icon, setIcon] = useState(category?.icon ?? 'tag');
  const [color, setColor] = useState(category?.color ?? 'slate');
  const [keywords, setKeywords] = useState(category?.keywords.join(', ') ?? '');
  const [busy, setBusy] = useState(false);

  const parentOptions = useMemo(() => {
    const excluded = category
      ? categoryWithDescendants(categories, category.id)
      : new Set<string>();
    return categories.filter(
      (row) =>
        !row.archived &&
        row.kind === kind &&
        row.parentId === null &&
        !excluded.has(row.id) &&
        row.id !== category?.id,
    );
  }, [categories, category, kind]);

  async function save() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed && !category?.nameKey) {
      toast.error(tErrors('nameRequired'));
      return;
    }
    const parsedKeywords = [
      ...new Set(
        keywords
          .split(',')
          .map((word) => word.trim())
          .filter(Boolean)
          .slice(0, 50),
      ),
    ];
    setBusy(true);
    try {
      const defaultName = category ? labels.categoryName(category) : '';
      const keepKey = Boolean(category?.nameKey) && trimmed === defaultName;
      if (category) {
        await services.categories.update(category.id, {
          name: keepKey ? '' : trimmed,
          kind,
          parentId,
          icon,
          color,
          keywords: parsedKeywords,
        });
      } else {
        await services.categories.create({
          name: trimmed,
          kind,
          parentId,
          icon,
          color,
          keywords: parsedKeywords,
        });
      }
      toast.success(t('saved'));
      onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={category ? t('edit') : presetParentId ? t('addSub') : t('add')}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant="gradient"
            className="flex-[1.4]"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? tCommon('saving') : tCommon('save')}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <Field label={t('fields.name')}>
          {(props) => (
            <Input
              {...props}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              autoComplete="off"
            />
          )}
        </Field>

        {!category ? (
          <div className="grid gap-2">
            <Label>{tCommon('type')}</Label>
            <SegmentedControl
              value={kind}
              onChange={(next) => {
                setKind(next);
                setParentId(null);
              }}
              label={tCommon('type')}
              options={[
                { value: 'expense', label: t('kinds.expense') },
                { value: 'income', label: t('kinds.income') },
              ]}
            />
          </div>
        ) : null}

        <Field label={t('fields.parent')}>
          {(props) => (
            <NativeSelect
              {...props}
              value={parentId ?? ''}
              onChange={(event) => setParentId(event.target.value || null)}
            >
              <option value="">{t('fields.noParent')}</option>
              {parentOptions.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {labels.categoryName(parent)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>

        <div className="grid gap-2">
          <Label>{tCommon('icon')}</Label>
          <IconPicker value={icon} onChange={setIcon} label={tCommon('icon')} />
        </div>

        <div className="grid gap-2">
          <Label>{tCommon('color')}</Label>
          <ColorPicker value={color} onChange={setColor} label={tCommon('color')} />
        </div>

        <Field label={t('fields.keywords')} hint={t('fields.keywordsHint')}>
          {(props) => (
            <Input
              {...props}
              value={keywords}
              onChange={(event) => setKeywords(event.target.value)}
              placeholder={t('fields.keywordsPlaceholder')}
              autoComplete="off"
            />
          )}
        </Field>
      </div>
    </SheetContent>
  );
}
