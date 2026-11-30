'use client';

import { ChevronRight, Plus, UserPlus, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import type { CurrencyCode, Group } from '@/core/domain';
import { balancesWithSelf, netsByCurrency, owedTotals } from '@/core/services';
import { PageHeader } from '@/components/layout/page-header';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Avatar, Badge, EmptyState, IconTile, Skeleton } from '@/components/ui/display';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery } from '@/hooks/use-live-query';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { AmountList, PersonBalance } from './amount-list';
import { GroupSheet } from './group-sheet';
import { PersonSheet } from './person-sheet';

export function PeopleOverview() {
  const t = useTranslations('people');
  const { settings, people, groups, selfIds } = useAppData();
  const labels = useLabels();
  const format = useFormat();
  const [personOpen, setPersonOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);

  const data = useLiveQuery(async (svc) => {
    const [expenses, settlements] = await Promise.all([
      svc.repos.sharedExpenses.list(),
      svc.repos.settlements.list(),
    ]);
    return { expenses, settlements };
  }, []);

  const view = useMemo(() => {
    if (!data) return undefined;
    const balances = balancesWithSelf(selfIds, data.expenses, data.settlements);
    const totals = owedTotals(balances);
    const groupNets = new Map<string, Map<CurrencyCode, number>>();
    for (const group of groups) {
      const nets = netsByCurrency(
        data.expenses.filter((expense) => expense.groupId === group.id),
        data.settlements.filter((settlement) => settlement.groupId === group.id),
      );
      const mine = new Map<CurrencyCode, number>();
      for (const [currency, byPerson] of nets) {
        const selfNet = [...selfIds].reduce((acc, id) => acc + (byPerson.get(id) ?? 0), 0);
        if (selfNet !== 0) mine.set(currency, selfNet);
      }
      groupNets.set(group.id, mine);
    }
    return { balances, totals, groupNets };
  }, [data, selfIds, groups]);

  const friends = people.filter((person) => !person.isSelf);

  return (
    <>
      <PageHeader
        title={t('title')}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setGroupOpen(true)}
              aria-label={t('newGroup')}
            >
              <Users />
              <span className="hidden sm:inline">{t('newGroup')}</span>
            </Button>
            <Button variant="gradient" size="sm" onClick={() => setPersonOpen(true)}>
              <UserPlus />
              {t('add')}
            </Button>
          </>
        }
      />

      {view === undefined ? (
        <div className="grid grid-cols-1 gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <Skeleton className="h-64" />
        </div>
      ) : friends.length === 0 && groups.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={t('empty')}
          body={t('emptyBody')}
          action={
            <Button variant="gradient" onClick={() => setPersonOpen(true)}>
              <UserPlus />
              {t('add')}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TotalTile
              label={t('totalOwe')}
              amounts={view.totals.iOwe}
              fallbackCurrency={settings.primaryCurrency}
              tone="negative"
            />
            <TotalTile
              label={t('totalOwed')}
              amounts={view.totals.owedToMe}
              fallbackCurrency={settings.primaryCurrency}
              tone="positive"
            />
          </section>

          <section className="grid grid-cols-1 gap-2">
            <div className="flex items-end justify-between gap-2">
              <h2 className="text-sm font-semibold text-muted-foreground">{t('friends')}</h2>
              <Badge>{format.number(friends.length)}</Badge>
            </div>
            {friends.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                {t('emptyBody')}
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2">
                {friends.map((person) => {
                  const balances = view.balances.get(person.id) ?? new Map();
                  return (
                    <li key={person.id}>
                      <Link
                        href={`/app/people?person=${person.id}`}
                        className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3 text-start transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <Avatar
                          name={labels.person(person.id)}
                          color={person.avatarColor}
                          label={labels.person(person.id)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">
                            {labels.person(person.id)}
                          </span>
                          <PersonBalance amounts={balances} className="mt-0.5" />
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="grid grid-cols-1 gap-2">
            <div className="flex items-end justify-between gap-2">
              <h2 className="text-sm font-semibold text-muted-foreground">{t('groups')}</h2>
              <Badge>{format.number(groups.length)}</Badge>
            </div>
            {groups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-4">
                <p className="text-sm font-medium">{t('noGroups')}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{t('noGroupsBody')}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => setGroupOpen(true)}
                >
                  <Plus />
                  {t('newGroup')}
                </Button>
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {groups.map((group) => (
                  <li key={group.id}>
                    <GroupCard group={group} net={view.groupNets.get(group.id) ?? new Map()} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-xs text-muted-foreground">{t('byCurrency')}</p>
        </div>
      )}

      <PersonSheet open={personOpen} onOpenChange={setPersonOpen} />
      <GroupSheet open={groupOpen} onOpenChange={setGroupOpen} />
    </>
  );
}

function TotalTile({
  label,
  amounts,
  fallbackCurrency,
  tone,
}: {
  label: string;
  amounts: ReadonlyMap<CurrencyCode, number>;
  fallbackCurrency: CurrencyCode;
  tone: 'negative' | 'positive';
}) {
  return (
    <div className="rounded-2xl border border-border/60 bg-surface/50 p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <AmountList
        amounts={amounts}
        fallbackCurrency={fallbackCurrency}
        className={cn(
          'mt-1 block text-2xl font-bold',
          tone === 'negative' ? 'text-negative' : 'text-positive',
        )}
      />
    </div>
  );
}

function GroupCard({ group, net }: { group: Group; net: ReadonlyMap<CurrencyCode, number> }) {
  const t = useTranslations('people');
  const format = useFormat();
  const labels = useLabels();
  const { peopleById } = useAppData();
  const members = group.memberIds
    .map((id) => peopleById.get(id))
    .filter((person): person is NonNullable<typeof person> => Boolean(person && !person.deletedAt));
  const entries = [...net.entries()];
  return (
    <Link
      href={`/app/people?group=${group.id}`}
      className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3 text-start transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
    >
      <IconTile icon={group.icon || 'users'} color={group.color} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{group.name}</span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className="flex -space-x-1.5 rtl:space-x-reverse" aria-hidden="true">
            {members.slice(0, 4).map((member) => (
              <Avatar
                key={member.id}
                name={labels.person(member.id)}
                color={member.avatarColor}
                size="sm"
                className="size-5 text-[9px] ring-2 ring-surface"
              />
            ))}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('membersCount', { count: members.length })}
          </span>
        </span>
        <span className="mt-1 block">
          {entries.length === 0 ? (
            <span className="text-xs text-muted-foreground">{t('settledUp')}</span>
          ) : (
            entries.map(([currency, amount]) => (
              <span
                key={currency}
                dir="auto"
                className={cn(
                  'block tabular text-sm font-semibold',
                  amount > 0 ? 'text-positive' : 'text-negative',
                )}
              >
                {amount > 0
                  ? t('owesYou', {
                      amount: format.money(amount, currency, { trimZeroFraction: true }),
                    })
                  : t('youOwe', {
                      amount: format.money(-amount, currency, { trimZeroFraction: true }),
                    })}
              </span>
            ))
          )}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </Link>
  );
}
