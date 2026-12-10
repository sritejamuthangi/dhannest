'use client';

import { RotateCcw, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import type { DeletedRecord } from '@/core/services/trash';
import { Badge, IconTile } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { SettingsRow, SettingsSection } from './settings-ui';

const ENTITY_ICONS: Record<DeletedRecord['entity'], { icon: string; color: string }> = {
  accounts: { icon: 'wallet', color: 'emerald' },
  categories: { icon: 'tag', color: 'sky' },
  transactions: { icon: 'receipt', color: 'indigo' },
  budgets: { icon: 'piggy-bank', color: 'violet' },
  recurringRules: { icon: 'zap', color: 'amber' },
  templates: { icon: 'sparkles', color: 'pink' },
  people: { icon: 'users', color: 'rose' },
  groups: { icon: 'users', color: 'teal' },
  sharedExpenses: { icon: 'users', color: 'violet' },
  settlements: { icon: 'hand-heart', color: 'sky' },
  statements: { icon: 'file-text', color: 'sky' },
};

/** Settings > Recently deleted: restore a tombstone within the retention window. */
export function TrashSection() {
  const t = useTranslations('trash');
  const services = useServices();
  const showError = useErrorToast();
  const sectionId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const deleted = useLiveQuery((svc) => svc.trash.list(), []);

  async function restore(item: DeletedRecord) {
    const key = `${item.entity}:${item.record.id}`;
    setBusy(key);
    try {
      await services.trash.restore(item.entity, item.record.id);
      toast.success(t('restored'));
    } catch (error) {
      showError(error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <SettingsSection id={sectionId} title={t('title')}>
      <SettingsRow label={t('title')} hint={t('hint')}>
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <Trash2 />
          {deleted?.length ? t('reviewCount', { count: deleted.length }) : t('review')}
        </Button>
      </SettingsRow>

      <Sheet open={open} onOpenChange={setOpen}>
        {open ? (
          <SheetContent title={t('dialogTitle')} description={t('dialogBody')}>
            <TrashList items={deleted} busy={busy} onRestore={(item) => void restore(item)} />
          </SheetContent>
        ) : null}
      </Sheet>
    </SettingsSection>
  );
}

function TrashList({
  items,
  busy,
  onRestore,
}: {
  items: DeletedRecord[] | undefined;
  busy: string | null;
  onRestore: (item: DeletedRecord) => void;
}) {
  const t = useTranslations('trash');
  const format = useFormat();
  const labels = useLabels();

  if (!items) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{t('loading')}</p>;
  }
  if (items.length === 0) {
    return (
      <div className="grid justify-items-center gap-2 py-10 text-center">
        <Trash2 className="size-8 text-muted-foreground" aria-hidden="true" />
        <p className="font-medium">{t('empty')}</p>
        <p className="max-w-xs text-sm text-muted-foreground">{t('emptyBody')}</p>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border/60">
      {items.map((item) => {
        const key = `${item.entity}:${item.record.id}`;
        const style = ENTITY_ICONS[item.entity];
        const title = titleOf(item, labels, t('overall'));
        return (
          <li key={key} className="flex min-w-0 items-center gap-3 py-3">
            <IconTile icon={style.icon} color={style.color} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold [overflow-wrap:anywhere]" dir="auto">
                {title}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                <Badge variant="outline">{t(`entities.${item.entity}`)}</Badge>
                <span>
                  {t('deletedOn', {
                    date: format.timestamp(item.record.deletedAt ?? item.record.updatedAt),
                  })}
                </span>
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy === key}
              onClick={() => onRestore(item)}
              aria-label={`${t('restore')}: ${title}`}
            >
              <RotateCcw />
              {t('restore')}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function titleOf(
  item: DeletedRecord,
  labels: ReturnType<typeof useLabels>,
  overall: string,
): string {
  switch (item.entity) {
    case 'accounts':
      return labels.account(item.record.id);
    case 'categories':
      return labels.categoryName(item.record);
    case 'transactions':
      return item.record.note || item.record.type;
    case 'budgets':
      return item.record.categoryId ? labels.category(item.record.categoryId) : overall;
    case 'recurringRules':
      return item.record.note || item.record.type;
    case 'templates':
      return item.record.name;
    case 'people':
      return labels.personName(item.record);
    case 'groups':
      return item.record.name;
    case 'sharedExpenses':
      return item.record.description;
    case 'settlements':
      return `${labels.person(item.record.fromPersonId)} → ${labels.person(item.record.toPersonId)}`;
    case 'statements':
      return item.record.title;
  }
}
