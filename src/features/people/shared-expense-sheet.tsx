'use client';

import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  isDomainError,
  parseAmount,
  parseDecimal,
  SPLIT_MODES,
  toInputString,
  todayIsoDate,
  type CurrencyCode,
  type DomainErrorCode,
  type Group,
  type IsoDate,
  type Person,
  type SharedExpense,
  type SplitMode,
} from '@/core/domain';
import { computeSplits, defaultSplitInputs } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Avatar } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Field, Input, Label, NativeSelect } from '@/components/ui/form';
import { CurrencySelect, DateField } from '@/components/ui/pickers';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useServices } from '@/hooks/use-live-query';
import { cn } from '@/lib/utils';

type PayerMode = 'single' | 'multiple';

interface SplitPreview {
  shares: Map<string, number>;
  error: DomainErrorCode | null;
}

/** Inputs per split mode. Empty text means zero. */
function parseSplitValue(
  mode: SplitMode,
  text: string,
  currency: CurrencyCode,
  locale: string,
): number | null {
  if (!text.trim()) return 0;
  if (mode === 'percent') {
    const value = parseDecimal(text, locale);
    return value === null ? null : Math.round(value * 100);
  }
  if (mode === 'shares') return parseDecimal(text, locale);
  return parseAmount(text, currency, locale);
}

function formatSplitValue(mode: SplitMode, value: number, currency: CurrencyCode): string {
  switch (mode) {
    case 'percent':
      return String(value / 100);
    case 'shares':
      return String(value);
    case 'exact':
      return toInputString(value, currency);
    case 'adjustment':
      return value ? toInputString(value, currency) : '';
    default:
      return '';
  }
}

export function SharedExpenseSheet({
  open,
  onOpenChange,
  group,
  participants,
  expense,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group?: Group | null;
  /** Friends to include (the self record is always added). */
  participants?: string[];
  expense?: SharedExpense | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <SharedExpenseForm
          key={expense?.id ?? 'new'}
          group={group ?? null}
          participants={participants ?? []}
          expense={expense ?? null}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function SharedExpenseForm({
  group,
  participants,
  expense,
  onClose,
}: {
  group: Group | null;
  participants: string[];
  expense: SharedExpense | null;
  onClose: () => void;
}) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const tSplits = useTranslations('splits');
  const tErrors = useTranslations('errors');
  const tTransactions = useTranslations('transactions');
  const locale = useLocale();
  const services = useServices();
  const format = useFormat();
  const labels = useLabels();
  const showError = useErrorToast();
  const { settings, accounts, categories, people, peopleById, self, selfIds } = useAppData();

  const initialCurrency = expense?.currency ?? group?.currency ?? settings.primaryCurrency;
  const initialParticipants = (() => {
    if (expense) {
      return [
        ...new Set([
          ...expense.payers.map((payer) => payer.personId),
          ...expense.splits.map((split) => split.personId),
        ]),
      ].filter((id) => Boolean(peopleById.get(id)));
    }
    const ids = [self?.id, ...participants, ...(group?.memberIds ?? [])].filter(
      (id): id is string => Boolean(id),
    );
    return [...new Set(ids)].filter((id) => {
      const person = peopleById.get(id);
      return Boolean(person && !person.deletedAt);
    });
  })();
  const initialPayer = expense?.payers[0]?.personId ?? self?.id ?? initialParticipants[0] ?? '';
  const defaultAccount =
    accounts.find(
      (account) =>
        account.id === settings.lastAccountId &&
        !account.archived &&
        account.currency === initialCurrency,
    )?.id ?? '';

  const [description, setDescription] = useState(expense?.description ?? '');
  const [date, setDate] = useState<IsoDate>(expense?.date ?? todayIsoDate());
  const [categoryId, setCategoryId] = useState<string | null>(expense?.categoryId ?? null);
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [totalText, setTotalText] = useState(() =>
    expense ? toInputString(expense.totalAmount, expense.currency) : '',
  );
  const [participantIds, setParticipantIds] = useState<string[]>(initialParticipants);
  const [payerMode, setPayerMode] = useState<PayerMode>(
    expense && expense.payers.length > 1 ? 'multiple' : 'single',
  );
  const [singlePayerId, setSinglePayerId] = useState(initialPayer);
  const [paidTexts, setPaidTexts] = useState<Record<string, string>>(() => {
    if (!expense || expense.payers.length <= 1) return {};
    return Object.fromEntries(
      expense.payers.map((payer) => [
        payer.personId,
        toInputString(payer.paidAmount, expense.currency),
      ]),
    );
  });
  const [splitMode, setSplitMode] = useState<SplitMode>(expense?.splitMode ?? 'equal');
  const [splitTexts, setSplitTexts] = useState<Record<string, string>>(() => {
    if (!expense) return {};
    return Object.fromEntries(
      expense.splitInputs.map((input) => [
        input.personId,
        formatSplitValue(expense.splitMode, input.value, expense.currency),
      ]),
    );
  });
  const [accountId, setAccountId] = useState(expense?.accountId ?? defaultAccount);
  const [busy, setBusy] = useState(false);

  const total = totalText.trim() ? parseAmount(totalText, currency, locale) : null;
  const totalInvalid = totalText.trim() !== '' && total === null;
  const participantPeople = participantIds
    .map((id) => peopleById.get(id))
    .filter((person): person is Person => Boolean(person));
  const expenseCategories = categories.filter(
    (category) => category.kind === 'expense' && !category.archived,
  );
  const accountOptions = accounts.filter(
    (account) => !account.archived && account.currency === currency,
  );

  const splitValues = participantIds.map((id) =>
    parseSplitValue(splitMode, splitTexts[id] ?? '', currency, locale),
  );
  const splitInputInvalid =
    splitMode !== 'equal' &&
    participantIds.some(
      (id, index) => Boolean(splitTexts[id]?.trim()) && splitValues[index] === null,
    );

  const preview = useMemo<SplitPreview | null>(() => {
    if (!total || total <= 0 || participantIds.length === 0) return null;
    if (splitInputInvalid) return { shares: new Map(), error: 'validation' };
    const inputs = participantIds.map((personId, index) => ({
      personId,
      value: splitMode === 'equal' ? 1 : (splitValues[index] ?? 0),
    }));
    try {
      const shares = computeSplits(total, { mode: splitMode, inputs });
      return {
        shares: new Map(shares.map((share) => [share.personId, share.owedAmount])),
        error: null,
      };
    } catch (error) {
      return {
        shares: new Map(),
        error: isDomainError(error) ? error.code : 'validation',
      };
    }
    // splitValues is derived from participantIds/splitTexts/splitMode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, splitMode, participantIds, splitTexts, splitInputInvalid]);

  const payerAmounts = participantIds.map((id) => {
    if (payerMode === 'single') return id === singlePayerId ? (total ?? 0) : 0;
    return parseAmount(paidTexts[id] ?? '', currency, locale) ?? 0;
  });
  const paidTotal = payerAmounts.reduce((acc, amount) => acc + amount, 0);
  const paidRemaining = (total ?? 0) - paidTotal;
  const selfIsPayer = participantIds.some(
    (id, index) => selfIds.has(id) && (payerAmounts[index] ?? 0) > 0,
  );

  const percentTotal =
    splitMode === 'percent'
      ? participantIds.reduce(
          (acc, id) =>
            acc + (parseSplitValue('percent', splitTexts[id] ?? '', currency, locale) ?? 0),
          0,
        )
      : 0;
  const exactTotal =
    splitMode === 'exact' || splitMode === 'adjustment'
      ? participantIds.reduce(
          (acc, id) =>
            acc + (parseSplitValue(splitMode, splitTexts[id] ?? '', currency, locale) ?? 0),
          0,
        )
      : 0;
  const sharesTotal =
    splitMode === 'shares'
      ? participantIds.reduce(
          (acc, id) =>
            acc + (parseSplitValue('shares', splitTexts[id] ?? '', currency, locale) ?? 0),
          0,
        )
      : 0;

  function toggleParticipant(id: string) {
    setParticipantIds((current) => {
      if (current.includes(id)) {
        if (current.length === 1) return current;
        if (singlePayerId === id) {
          setSinglePayerId(current.find((member) => member !== id) ?? '');
        }
        return current.filter((member) => member !== id);
      }
      if (splitMode === 'shares') {
        setSplitTexts((texts) => ({ ...texts, [id]: texts[id] || '1' }));
      }
      return [...current, id];
    });
  }

  function changeMode(mode: SplitMode) {
    setSplitMode(mode);
    if (mode === 'equal') return;
    const defaults = defaultSplitInputs(mode, participantIds, total ?? 0);
    setSplitTexts(
      Object.fromEntries(
        defaults.map((input) => [input.personId, formatSplitValue(mode, input.value, currency)]),
      ),
    );
  }

  function changeCurrency(next: CurrencyCode) {
    setCurrency(next);
    const selected = accounts.find((account) => account.id === accountId);
    if (selected && selected.currency !== next) setAccountId('');
    setPaidTexts((current) => {
      if (payerMode !== 'single' || !singlePayerId || !total) return current;
      return { ...current, [singlePayerId]: toInputString(total, next) };
    });
  }

  function changePayerMode(mode: PayerMode) {
    setPayerMode(mode);
    if (mode === 'multiple') {
      if (singlePayerId && total) {
        setPaidTexts((current) => ({
          ...current,
          [singlePayerId]: current[singlePayerId] || toInputString(total, currency),
        }));
      }
      return;
    }
    const candidate =
      participantIds.find((id) => (parseAmount(paidTexts[id] ?? '', currency, locale) ?? 0) > 0) ??
      self?.id ??
      participantIds[0];
    if (candidate) setSinglePayerId(candidate);
  }

  async function save() {
    if (busy) return;
    if (!description.trim()) {
      toast.error(tErrors('nameRequired'));
      return;
    }
    if (!total || total <= 0) {
      toast.error(tErrors('invalidAmount'));
      return;
    }
    if (participantIds.length === 0) {
      toast.error(tSplits('selectParticipants'));
      return;
    }
    if (preview?.error) {
      toast.error(tErrors(preview.error));
      return;
    }
    const inputs = participantIds.map((personId, index) => ({
      personId,
      value: splitMode === 'equal' ? 1 : (splitValues[index] ?? 0),
    }));
    const payers =
      payerMode === 'single'
        ? [{ personId: singlePayerId, paidAmount: total }]
        : participantIds
            .map((personId) => ({
              personId,
              paidAmount: parseAmount(paidTexts[personId] ?? '', currency, locale) ?? 0,
            }))
            .filter((payer) => payer.paidAmount > 0);

    setBusy(true);
    try {
      const input = {
        groupId: group?.id ?? expense?.groupId ?? null,
        date,
        description: description.trim(),
        categoryId,
        currency,
        totalAmount: total,
        payers,
        splitMode,
        splitInputs: inputs,
        notes: expense?.notes ?? '',
        accountId: selfIsPayer && accountId ? accountId : null,
      };
      if (expense) {
        await services.sharedExpenses.update(expense.id, input);
      } else {
        await services.sharedExpenses.create(input);
      }
      toast.success(t('expenseSaved'));
      onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  const money = (amount: number) => format.money(amount, currency, { trimZeroFraction: true });

  return (
    <SheetContent
      title={expense ? tCommon('edit') : t('addExpense')}
      description={group ? group.name : undefined}
      size="lg"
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
      <div className="grid grid-cols-1 gap-4">
        <Field label={tSplits('description')}>
          {(props) => (
            <Input
              {...props}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={120}
              autoComplete="off"
              autoFocus={!expense}
            />
          )}
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_10rem]">
          <Field
            label={tSplits('totalAmount')}
            error={totalInvalid ? tErrors('invalidAmount') : undefined}
          >
            {(props) => (
              <Input
                {...props}
                inputMode="decimal"
                value={totalText}
                onChange={(event) => setTotalText(event.target.value)}
                placeholder="0"
                className="text-lg font-semibold"
              />
            )}
          </Field>
          <Field label={tCommon('currency')}>
            {(props) => (
              <CurrencySelect
                {...props}
                value={currency}
                onChange={changeCurrency}
                include={expense ? [expense.currency] : undefined}
              />
            )}
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={tCommon('date')}>
            {(props) => (
              <DateField {...props} value={date} onChange={setDate} today={todayIsoDate()} />
            )}
          </Field>
          <Field label={tTransactions('fields.category')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={categoryId ?? ''}
                onChange={(event) => setCategoryId(event.target.value || null)}
              >
                <option value="">{tCommon('none')}</option>
                {expenseCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {labels.categoryName(category)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>

        <section className="grid grid-cols-1 gap-2">
          <Label>{tSplits('participants')}</Label>
          <div className="flex flex-wrap gap-1.5">
            {people.map((person) => {
              const selected = participantIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleParticipant(person.id)}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-full border py-1 ps-1 pe-2.5 text-[13px] font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                    selected
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-border bg-surface/60 text-foreground hover:bg-accent',
                  )}
                >
                  <Avatar
                    name={labels.person(person.id)}
                    color={person.avatarColor}
                    size="sm"
                    className="size-7"
                  />
                  {labels.person(person.id)}
                  {selected ? <Check className="size-3.5" /> : null}
                </button>
              );
            })}
            {participantPeople
              .filter((person) => person.deletedAt)
              .map((person) => (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed
                  onClick={() => toggleParticipant(person.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary bg-primary-soft py-1 ps-1 pe-2.5 text-[13px] font-medium text-primary"
                >
                  <Avatar
                    name={person.name}
                    color={person.avatarColor}
                    size="sm"
                    className="size-7"
                  />
                  {person.name}
                  <Check className="size-3.5" />
                </button>
              ))}
          </div>
          {participantIds.length === 0 ? (
            <p className="text-xs font-medium text-warning">{tSplits('selectParticipants')}</p>
          ) : null}
        </section>

        <section className="grid grid-cols-1 gap-2">
          <Label>{tSplits('payer')}</Label>
          <SegmentedControl
            value={payerMode}
            onChange={changePayerMode}
            label={tSplits('payer')}
            options={[
              { value: 'single', label: tSplits('singlePayer') },
              { value: 'multiple', label: tSplits('multiPayer') },
            ]}
          />
          {payerMode === 'single' ? (
            <NativeSelect
              aria-label={tSplits('payer')}
              value={singlePayerId}
              onChange={(event) => setSinglePayerId(event.target.value)}
            >
              {participantPeople.map((person) => (
                <option key={person.id} value={person.id}>
                  {labels.person(person.id)}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {participantPeople.map((person) => (
                <div key={person.id} className="flex items-center gap-2">
                  <Avatar
                    name={labels.person(person.id)}
                    color={person.avatarColor}
                    size="sm"
                    className="size-7"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {labels.person(person.id)}
                  </span>
                  <Input
                    inputMode="decimal"
                    value={paidTexts[person.id] ?? ''}
                    onChange={(event) =>
                      setPaidTexts((current) => ({
                        ...current,
                        [person.id]: event.target.value,
                      }))
                    }
                    placeholder="0"
                    aria-label={`${tSplits('paidAmount')} ${labels.person(person.id)}`}
                    className="h-10 w-28 text-end"
                  />
                </div>
              ))}
              <p
                className={cn(
                  'text-xs font-medium',
                  paidRemaining === 0
                    ? 'text-positive'
                    : paidRemaining > 0
                      ? 'text-muted-foreground'
                      : 'text-negative',
                )}
              >
                {paidRemaining === 0
                  ? tSplits('paidTotal', { assigned: money(paidTotal), total: money(total ?? 0) })
                  : paidRemaining > 0
                    ? tSplits('remaining', { amount: money(paidRemaining) })
                    : tSplits('over', { amount: money(-paidRemaining) })}
              </p>
            </div>
          )}
        </section>

        {selfIsPayer ? (
          <Field label={tSplits('fromAccount')} hint={tSplits('accountHint')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">{tSplits('noAccount')}</option>
                {accountOptions.map((account) => (
                  <option key={account.id} value={account.id}>
                    {labels.accountName(account)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}

        <section className="grid grid-cols-1 gap-2">
          <Label>{tSplits('mode')}</Label>
          <div className="flex flex-wrap gap-1.5">
            {SPLIT_MODES.map((mode) => {
              const selected = mode === splitMode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => changeMode(mode)}
                  className={cn(
                    'inline-flex h-9 items-center rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                    selected
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-border bg-surface/60 text-foreground hover:bg-accent',
                  )}
                >
                  {tSplits(`modes.${mode}`)}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{tSplits(`modeHints.${splitMode}`)}</p>

          <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-border/60 bg-surface/40 p-3">
            {participantPeople.map((person) => {
              const share = preview?.shares.get(person.id);
              const unit =
                splitMode === 'percent'
                  ? '%'
                  : splitMode === 'shares'
                    ? tSplits('sharesUnit')
                    : currency;
              return (
                <div key={person.id} className="grid grid-cols-1 gap-1">
                  <div className="flex items-center gap-2">
                    <Avatar
                      name={labels.person(person.id)}
                      color={person.avatarColor}
                      size="sm"
                      className="size-7"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {labels.person(person.id)}
                    </span>
                    {splitMode === 'equal' ? (
                      <span className="tabular text-sm font-semibold">
                        {share === undefined ? '—' : money(share)}
                      </span>
                    ) : (
                      <div className="relative w-32 shrink-0">
                        <Input
                          inputMode="decimal"
                          value={splitTexts[person.id] ?? ''}
                          onChange={(event) =>
                            setSplitTexts((current) => ({
                              ...current,
                              [person.id]: event.target.value,
                            }))
                          }
                          placeholder="0"
                          aria-label={`${tSplits('owedAmount')} ${labels.person(person.id)}`}
                          className="h-10 pe-14 text-end"
                        />
                        <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-muted-foreground">
                          {unit}
                        </span>
                      </div>
                    )}
                  </div>
                  {splitMode !== 'equal' && share !== undefined ? (
                    <p className="ps-9 text-[11px] text-muted-foreground">
                      {tSplits('summaryEach', {
                        name: labels.person(person.id),
                        amount: money(share),
                      })}
                    </p>
                  ) : null}
                </div>
              );
            })}
            {splitMode === 'percent' ? (
              <p
                className={cn(
                  'text-xs font-medium',
                  percentTotal === 10_000 ? 'text-positive' : 'text-muted-foreground',
                )}
              >
                {percentTotal <= 10_000
                  ? tSplits('percentLeft', {
                      value: format.number((10_000 - percentTotal) / 100),
                    })
                  : tSplits('percentOver', {
                      value: format.number((percentTotal - 10_000) / 100),
                    })}
              </p>
            ) : null}
            {splitMode === 'exact' ? (
              <p className="text-xs font-medium text-muted-foreground">
                {exactTotal <= (total ?? 0)
                  ? tSplits('remaining', { amount: money((total ?? 0) - exactTotal) })
                  : tSplits('over', { amount: money(exactTotal - (total ?? 0)) })}
              </p>
            ) : null}
            {splitMode === 'adjustment' ? (
              <p className="text-xs font-medium text-muted-foreground">
                {exactTotal <= (total ?? 0)
                  ? tSplits('remaining', { amount: money((total ?? 0) - exactTotal) })
                  : tSplits('over', { amount: money(exactTotal - (total ?? 0)) })}
              </p>
            ) : null}
            {splitMode === 'shares' ? (
              <p className="text-xs font-medium text-muted-foreground">
                {tSplits('sharesTotal', { count: format.number(sharesTotal) })}
              </p>
            ) : null}
            {preview?.error ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {tErrors(preview.error)}
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </SheetContent>
  );
}
