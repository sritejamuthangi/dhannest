'use client';

import { History, MoreHorizontal, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { addDays, todayIsoDate, type ActivityEntity, type ActivityEntry } from '@/core/domain';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, Skeleton } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/overlays';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { ActivityRow } from './activity-row';

type Filter = 'all' | 'transactions' | 'shared';

const FILTER_ENTITIES: Record<Filter, readonly ActivityEntity[] | undefined> = {
  all: undefined,
  transactions: ['transactions'],
  shared: ['sharedExpenses', 'settlements'],
};

const PAGE_SIZE = 40;

/** Full change history: what was added, edited, deleted or restored, and when. */
export function ActivityScreen() {
  const t = useTranslations('activity');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const services = useServices();
  const showError = useErrorToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ActivityEntry | null>(null);
  const [removing, setRemoving] = useState(false);

  const entries = useLiveQuery((svc) => svc.activity.list({ limit: 1000 }), []);

  const filtered = useMemo(() => {
    if (!entries) return undefined;
    const entities = FILTER_ENTITIES[filter];
    return entities ? entries.filter((entry) => entities.includes(entry.entity)) : entries;
  }, [entries, filter]);

  const days = useMemo(() => {
    if (!filtered) return undefined;
    const byDay = new Map<string, ActivityEntry[]>();
    for (const entry of filtered.slice(0, limit)) {
      const key = todayIsoDate(new Date(entry.createdAt));
      const list = byDay.get(key);
      if (list) list.push(entry);
      else byDay.set(key, [entry]);
    }
    const now = new Date();
    const today = todayIsoDate(now);
    const yesterday = addDays(today, -1);
    return [...byDay.entries()].map(([key, items]) => {
      const first = items[0];
      const sameYear = first ? new Date(first.createdAt).getFullYear() === now.getFullYear() : true;
      return {
        key,
        label:
          key === today
            ? tCommon('today')
            : key === yesterday
              ? tCommon('yesterday')
              : first
                ? format.instant(first.createdAt, {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    ...(sameYear ? {} : { year: 'numeric' }),
                  })
                : key,
        items,
      };
    });
  }, [filtered, limit, format, tCommon]);

  async function clearHistory() {
    setClearing(true);
    try {
      await services.activity.clear();
      toast.success(t('cleared'));
      setClearOpen(false);
      setLimit(PAGE_SIZE);
    } catch (error) {
      showError(error);
    } finally {
      setClearing(false);
    }
  }

  async function removeEntry() {
    if (!deleteTarget) return;
    setRemoving(true);
    try {
      await services.activity.remove(deleteTarget.id);
      toast.success(t('removed'));
      setDeleteTarget(null);
    } catch (error) {
      showError(error);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="glass" size="icon-sm" aria-label={tCommon('more')}>
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem destructive disabled={!entries?.length} onSelect={() => setClearOpen(true)}>
                <Trash2 />
                {t('clear')}
              </MenuItem>
            </MenuContent>
          </Menu>
        }
      />

      <SegmentedControl
        value={filter}
        onChange={(value) => {
          setFilter(value);
          setLimit(PAGE_SIZE);
        }}
        label={t('filterLabel')}
        options={[
          { value: 'all', label: t('filters.all') },
          { value: 'transactions', label: t('filters.transactions') },
          { value: 'shared', label: t('filters.shared') },
        ]}
        className="max-w-md"
      />

      {entries === undefined ? (
        <div className="mt-5 grid gap-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : filtered && filtered.length === 0 ? (
        <EmptyState className="mt-8" icon={<History />} title={t('empty')} body={t('emptyBody')} />
      ) : (
        <div className="mt-5 grid gap-5">
          {days?.map((day) => (
            <section key={day.key}>
              <h2 className="mb-2 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {day.label}
              </h2>
              <Card className="px-4 py-1">
                <ul className="divide-y divide-border/60">
                  {day.items.map((entry) => (
                    <ActivityRow
                      key={entry.id}
                      entry={entry}
                      onDelete={() => setDeleteTarget(entry)}
                    />
                  ))}
                </ul>
              </Card>
            </section>
          ))}
          {filtered && filtered.length > limit ? (
            <Button
              variant="secondary"
              className="justify-self-center"
              onClick={() => setLimit((value) => value + PAGE_SIZE)}
            >
              {t('loadMore')}
            </Button>
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={t('clearTitle')}
        description={t('clearBody')}
        confirmLabel={t('clear')}
        confirmWord={t('clearWord')}
        confirmWordLabel={t('typeToConfirm', { word: t('clearWord') })}
        destructive
        busy={clearing}
        onConfirm={clearHistory}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t('removeTitle')}
        description={t('removeBody')}
        confirmLabel={t('remove')}
        destructive
        busy={removing}
        onConfirm={removeEntry}
      />
    </>
  );
}
