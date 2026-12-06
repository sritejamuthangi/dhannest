'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  parseAmount,
  toInputString,
  todayIsoDate,
  type CurrencyCode,
  type Group,
  type IsoDate,
  type Person,
  type Settlement,
  type SharedExpense,
} from '@/core/domain';
import {
  balancesWithSelfByContext,
  groupSelfId,
  NO_GROUP,
  type CurrencyBalances,
} from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Avatar, Skeleton } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Field, Input, Label, NativeSelect, Textarea } from '@/components/ui/form';
import { DateField } from '@/components/ui/pickers';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';

export type SettleDirection = 'iPaid' | 'theyPaid';

/** Prefills the sheet, e.g. from a "simplify debts" suggestion. */
export interface SettlePreset {
  personId: string;
  currency: CurrencyCode;
  amount: number;
  direction: SettleDirection;
}

const EMPTY: CurrencyBalances = new Map();

export function SettleSheet({
  open,
  onOpenChange,
  person,
  group,
  preset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Settle with one friend; the payment can be applied outside groups or to a shared group. */
  person?: Person | null;
  /** Or settle inside a group (only that group's balances count). */
  group?: Group | null;
  preset?: SettlePreset | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <SettleLoader
          person={person ?? null}
          group={group ?? null}
          preset={preset ?? null}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

interface SettleProps {
  person: Person | null;
  group: Group | null;
  preset: SettlePreset | null;
  onClose: () => void;
}

/** Loads balances first so the form can start with the full amount filled in. */
function SettleLoader(props: SettleProps) {
  const t = useTranslations('settle');
  const data = useLiveQuery(async (svc) => {
    const [expenses, settlements] = await Promise.all([
      svc.repos.sharedExpenses.list(),
      svc.repos.settlements.list(),
    ]);
    return { expenses, settlements };
  }, []);
  if (!data) {
    return (
      <SheetContent title={t('title')} description={t('hint')}>
        <div className="grid grid-cols-1 gap-3" aria-busy="true">
          <Skeleton className="h-16" />
          <Skeleton className="h-10" />
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </div>
      </SheetContent>
    );
  }
  return <SettleForm {...props} expenses={data.expenses} settlements={data.settlements} />;
}

function SettleForm({
  person,
  group,
  preset,
  expenses,
  settlements,
  onClose,
}: SettleProps & { expenses: SharedExpense[]; settlements: Settlement[] }) {
  const t = useTranslations('settle');
  const tPeople = useTranslations('people');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const services = useServices();
  const format = useFormat();
  const labels = useLabels();
  const showError = useErrorToast();
  const { settings, accounts, groups, groupsById, peopleById, self, selfIds } = useAppData();

  const byContext = useMemo(
    () => balancesWithSelfByContext(selfIds, expenses, settlements),
    [selfIds, expenses, settlements],
  );

  const groupMembers = useMemo(() => {
    if (!group) return [];
    return group.memberIds
      .filter((id) => !selfIds.has(id))
      .map((id) => peopleById.get(id))
      .filter((member): member is Person => Boolean(member && !member.deletedAt));
  }, [group, peopleById, selfIds]);

  /** Person mode: outside groups, or any alive group shared with this friend. */
  const contextOptions = useMemo(() => {
    if (group || !person) return [];
    const ids = new Set<string>([NO_GROUP]);
    for (const candidate of groups) {
      if (candidate.memberIds.includes(person.id)) ids.add(candidate.id);
    }
    for (const context of byContext.get(person.id)?.keys() ?? []) {
      const candidate = groupsById.get(context);
      if (context === NO_GROUP || (candidate && !candidate.deletedAt)) ids.add(context);
    }
    return [...ids];
  }, [group, person, groups, groupsById, byContext]);

  const balancesFor = (memberId: string, contextId: string): CurrencyBalances =>
    byContext.get(memberId)?.get(contextId) ?? EMPTY;

  const fallbackCurrency = group?.currency ?? settings.primaryCurrency;
  const pickCurrency = (balances: CurrencyBalances): CurrencyCode =>
    balances.has(fallbackCurrency)
      ? fallbackCurrency
      : ([...balances.keys()][0] ?? fallbackCurrency);

  const [initial] = useState(() => {
    const memberId =
      preset?.personId ??
      person?.id ??
      groupMembers.find((member) => (group ? balancesFor(member.id, group.id).size > 0 : false))
        ?.id ??
      groupMembers[0]?.id ??
      '';
    const contextId = group
      ? group.id
      : (contextOptions.find((context) => balancesFor(memberId, context).size > 0) ?? NO_GROUP);
    const balances = balancesFor(memberId, contextId);
    const currency = preset?.currency ?? pickCurrency(balances);
    const balance = balances.get(currency) ?? 0;
    const amount = preset?.amount ?? Math.abs(balance);
    return {
      memberId,
      contextId,
      currency,
      direction: preset?.direction ?? (balance > 0 ? 'theyPaid' : 'iPaid'),
      amountText: amount > 0 ? toInputString(amount, currency) : '',
    } satisfies {
      memberId: string;
      contextId: string;
      currency: CurrencyCode;
      direction: SettleDirection;
      amountText: string;
    };
  });

  const [memberId, setMemberId] = useState(initial.memberId);
  const [contextId, setContextId] = useState(initial.contextId);
  const [currency, setCurrency] = useState<CurrencyCode>(initial.currency);
  const [direction, setDirection] = useState<SettleDirection>(initial.direction);
  const [amountText, setAmountText] = useState(initial.amountText);
  const [accountId, setAccountId] = useState<string>(
    () =>
      accounts.find(
        (account) =>
          account.id === settings.lastAccountId &&
          !account.archived &&
          account.currency === initial.currency,
      )?.id ?? '',
  );
  const [date, setDate] = useState<IsoDate>(todayIsoDate());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const member = memberId ? peopleById.get(memberId) : undefined;
  const memberName = member ? labels.person(member.id) : '';
  const balances = balancesFor(memberId, contextId);
  const balance = balances.get(currency) ?? 0;
  const amount = amountText.trim() ? parseAmount(amountText, currency, locale) : null;
  const accountOptions = accounts.filter(
    (account) => !account.archived && account.currency === currency,
  );
  const currencyOptions = [
    ...new Set<CurrencyCode>([
      currency,
      ...balances.keys(),
      fallbackCurrency,
      ...accounts.filter((account) => !account.archived).map((account) => account.currency),
    ]),
  ];

  const money = (value: number, code: CurrencyCode) =>
    format.money(value, code, { trimZeroFraction: true });
  const describe = (value: number, code: CurrencyCode) =>
    value < 0
      ? tPeople('youOwe', { amount: money(-value, code) })
      : tPeople('owesYou', { amount: money(value, code) });

  /** Resets direction and amount to the full balance in the given scope. */
  function applyBalance(nextBalances: CurrencyBalances, nextCurrency: CurrencyCode) {
    const next = nextBalances.get(nextCurrency) ?? 0;
    setDirection(next > 0 ? 'theyPaid' : 'iPaid');
    setAmountText(next !== 0 ? toInputString(Math.abs(next), nextCurrency) : '');
  }

  function switchCurrency(next: CurrencyCode) {
    setCurrency(next);
    const selected = accounts.find((account) => account.id === accountId);
    if (selected && selected.currency !== next) setAccountId('');
  }

  function changeCurrency(next: CurrencyCode) {
    switchCurrency(next);
    applyBalance(balances, next);
  }

  /** After the friend or group changes, jump to a currency that has a balance there. */
  function rescope(nextBalances: CurrencyBalances) {
    const nextCurrency = nextBalances.has(currency) ? currency : pickCurrency(nextBalances);
    if (nextCurrency !== currency) switchCurrency(nextCurrency);
    applyBalance(nextBalances, nextCurrency);
  }

  function changeMember(nextId: string) {
    setMemberId(nextId);
    rescope(balancesFor(nextId, contextId));
  }

  function changeContext(nextContext: string) {
    setContextId(nextContext);
    rescope(balancesFor(memberId, nextContext));
  }

  async function save() {
    if (busy) return;
    if (!memberId) {
      toast.error(t('chooseFriend'));
      return;
    }
    if (!amount || amount <= 0) {
      toast.error(tErrors('invalidAmount'));
      return;
    }
    setBusy(true);
    try {
      const contextGroup = contextId ? groupsById.get(contextId) : undefined;
      // Inside a group I am the group's own member record (shared groups know me by that id).
      const meId =
        (contextGroup ? groupSelfId(contextGroup, selfIds) : undefined) ??
        (self ?? (await services.people.ensureSelf())).id;
      await services.sharedExpenses.createSettlement({
        fromPersonId: direction === 'iPaid' ? meId : memberId,
        toPersonId: direction === 'iPaid' ? memberId : meId,
        amount,
        currency,
        date,
        note,
        accountId: accountId || null,
        groupId: contextId || null,
      });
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
      title={t('title')}
      description={t('hint')}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant="gradient"
            className="flex-[1.4]"
            disabled={busy || !memberId}
            onClick={() => void save()}
          >
            {busy ? tCommon('saving') : t('save')}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4">
        {group && !person ? (
          <Field label={t('chooseFriend')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={memberId}
                onChange={(event) => changeMember(event.target.value)}
              >
                {groupMembers.map((groupMember) => (
                  <option key={groupMember.id} value={groupMember.id}>
                    {labels.person(groupMember.id)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}

        {contextOptions.length > 1 ? (
          <Field label={t('context')} hint={t('contextHint')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={contextId}
                onChange={(event) => changeContext(event.target.value)}
              >
                {contextOptions.map((context) => {
                  const contextBalances = balancesFor(memberId, context);
                  const first = [...contextBalances.entries()][0];
                  const name =
                    context === NO_GROUP
                      ? tPeople('outsideGroups')
                      : (groupsById.get(context)?.name ?? '—');
                  return (
                    <option key={context || 'none'} value={context}>
                      {first
                        ? `${name} · ${describe(first[1], first[0])}`
                        : `${name} · ${tPeople('settledUp')}`}
                    </option>
                  );
                })}
              </NativeSelect>
            )}
          </Field>
        ) : null}

        {member ? (
          <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-3">
            <Avatar name={memberName} color={member.avatarColor} size="lg" label={memberName} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{memberName}</p>
              <p
                dir="auto"
                className={
                  balance === 0
                    ? 'text-xs text-muted-foreground'
                    : balance < 0
                      ? 'text-xs font-semibold text-negative'
                      : 'text-xs font-semibold text-positive'
                }
              >
                {balance === 0
                  ? t('nothingToSettle', { name: memberName })
                  : describe(balance, currency)}
              </p>
            </div>
            {balance !== 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => applyBalance(balances, currency)}
              >
                {t('fullBalance')}
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-2">
          <Label>{t('whoPays')}</Label>
          <SegmentedControl
            value={direction}
            onChange={setDirection}
            label={t('whoPays')}
            className="[&_button]:min-w-0 [&_button]:truncate"
            options={[
              { value: 'iPaid', label: t('youPay', { name: memberName }) },
              { value: 'theyPaid', label: t('theyPay', { name: memberName }) },
            ]}
          />
        </div>

        <div className="grid grid-cols-[1fr_7.5rem] gap-3">
          <Field
            label={tCommon('amount')}
            error={amountText.trim() && amount === null ? tErrors('invalidAmount') : undefined}
          >
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
                placeholder="0"
                className="text-lg font-semibold"
              />
            )}
          </Field>
          <Field label={tCommon('currency')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={currency}
                onChange={(event) => changeCurrency(event.target.value)}
              >
                {currencyOptions.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>

        <Field label={tCommon('date')}>
          {(props) => (
            <DateField {...props} value={date} onChange={setDate} today={todayIsoDate()} />
          )}
        </Field>

        <Field label={t('account')} hint={t('accountHint')}>
          {(props) => (
            <NativeSelect
              {...props}
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
            >
              <option value="">{t('noAccount')}</option>
              {accountOptions.map((account) => (
                <option key={account.id} value={account.id}>
                  {labels.accountName(account)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>

        <Field label={t('note')}>
          {(props) => (
            <Textarea
              {...props}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={2}
            />
          )}
        </Field>
      </div>
    </SheetContent>
  );
}
