'use client';

import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  parseAmount,
  toInputString,
  todayIsoDate,
  type CurrencyCode,
  type Group,
  type IsoDate,
  type SharedExpense,
} from '@/core/domain';
import { groupSelfId, withSingleSelf } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Avatar } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/form';
import { CurrencySelect, DateField } from '@/components/ui/pickers';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useLabels } from '@/hooks/use-labels';
import { useServices } from '@/hooks/use-live-query';
import { cn } from '@/lib/utils';
import { initialSplitDraft, previewSplit } from './split-draft';
import { SplitEditor } from './split-editor';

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
  const common = useTranslations('common');
  const splits = useTranslations('splits');
  const errors = useTranslations('errors');
  const transactions = useTranslations('transactions');
  const locale = useLocale();
  const services = useServices();
  const labels = useLabels();
  const showError = useErrorToast();
  const { settings, accounts, categories, people, peopleById, self, selfIds } = useAppData();
  const initialCurrency = expense?.currency ?? group?.currency ?? settings.primaryCurrency;
  const [description, setDescription] = useState(expense?.description ?? '');
  const [date, setDate] = useState<IsoDate>(expense?.date ?? todayIsoDate());
  const [categoryId, setCategoryId] = useState<string | null>(expense?.categoryId ?? null);
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [totalText, setTotalText] = useState(
    expense ? toInputString(expense.totalAmount, expense.currency) : '',
  );
  const [notes, setNotes] = useState(expense?.notes ?? '');
  // Inside a group I am the group's own member record (shared groups know me by that id).
  const meId = (group ? groupSelfId(group, selfIds) : undefined) ?? self?.id;
  const [personIds, setPersonIds] = useState(() => {
    const ids = expense
      ? [...expense.payers, ...expense.splits, ...expense.splitInputs].map((row) => row.personId)
      : withSingleSelf(
          [meId, ...participants, ...(group?.memberIds ?? [])].filter((id): id is string =>
            Boolean(id),
          ),
          selfIds,
          meId,
        );
    return [...new Set(ids)].filter((id) => peopleById.has(id));
  });
  const [draft, setDraft] = useState(() => initialSplitDraft(meId ?? personIds[0] ?? '', expense));
  const [accountId, setAccountId] = useState(() =>
    expense
      ? (expense.accountId ?? '')
      : (accounts.find(
          (account) =>
            account.id === settings.lastAccountId &&
            !account.archived &&
            account.currency === initialCurrency,
        )?.id ?? ''),
  );
  const [busy, setBusy] = useState(false);
  const total = totalText.trim() ? parseAmount(totalText, currency, locale) : null;
  const preview = previewSplit(draft, personIds, total, currency, locale);
  const selfIsPayer = preview.payers.some(
    (payer) => selfIds.has(payer.personId) && payer.paidAmount > 0,
  );
  const participantOptions = [
    // One "you": the group's member record for me, plus any self id the expense already uses.
    ...people.filter(
      (person) => !selfIds.has(person.id) || person.id === meId || personIds.includes(person.id),
    ),
    ...personIds.flatMap((id) => {
      const person = peopleById.get(id);
      return person?.deletedAt ? [person] : [];
    }),
  ];

  function toggleParticipant(id: string) {
    const next = personIds.includes(id)
      ? personIds.filter((entry) => entry !== id)
      : [...personIds, id];
    if (!next.length) return;
    setPersonIds(next);
    if (!next.includes(draft.payerId)) setDraft({ ...draft, payerId: next[0] ?? '', excluded: [] });
  }

  async function save() {
    if (busy) return;
    if (!description.trim()) return void toast.error(errors('nameRequired'));
    if (!total || total <= 0) return void toast.error(errors('invalidAmount'));
    if (preview.error) return void toast.error(errors(preview.error));
    setBusy(true);
    try {
      const input = {
        groupId: group?.id ?? expense?.groupId ?? null,
        date,
        description: description.trim(),
        categoryId,
        currency,
        totalAmount: total,
        payers: preview.payers,
        splitMode: draft.mode,
        splitInputs: preview.inputs,
        notes,
        accountId: selfIsPayer && accountId ? accountId : null,
      };
      if (expense) await services.sharedExpenses.update(expense.id, input);
      else await services.sharedExpenses.create(input);
      toast.success(t('expenseSaved'));
      onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={expense ? splits('editExpense') : t('addExpense')}
      description={group?.name}
      size="lg"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            {common('cancel')}
          </Button>
          <Button
            variant="gradient"
            className="flex-[1.4]"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? common('saving') : common('save')}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4">
        <Field label={splits('description')}>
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
        <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
          <Field
            label={splits('totalAmount')}
            error={
              totalText.trim() && (total === null || total <= 0)
                ? errors('invalidAmount')
                : undefined
            }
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
          <Field label={common('currency')}>
            {(props) => (
              <CurrencySelect
                {...props}
                value={currency}
                include={expense ? [expense.currency] : undefined}
                onChange={(next) => {
                  setCurrency(next);
                  if (accounts.find((row) => row.id === accountId)?.currency !== next)
                    setAccountId('');
                }}
              />
            )}
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={common('date')}>
            {(props) => (
              <DateField {...props} value={date} onChange={setDate} today={todayIsoDate()} />
            )}
          </Field>
          <Field label={transactions('fields.category')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={categoryId ?? ''}
                onChange={(event) => setCategoryId(event.target.value || null)}
              >
                <option value="">{common('none')}</option>
                {categoryId && !categories.some((category) => category.id === categoryId) ? (
                  // A category from another member's device: kept as-is when saving.
                  <option value={categoryId}>{labels.category(categoryId)}</option>
                ) : null}
                {categories
                  .filter((category) => category.kind === 'expense' && !category.archived)
                  .map((category) => (
                    <option key={category.id} value={category.id}>
                      {labels.categoryName(category)}
                    </option>
                  ))}
              </NativeSelect>
            )}
          </Field>
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">{splits('participants')}</legend>
          <div className="flex flex-wrap gap-2">
            {participantOptions.map((person) => (
              <button
                key={person.id}
                type="button"
                aria-pressed={personIds.includes(person.id)}
                onClick={() => toggleParticipant(person.id)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-full border py-1 ps-1 pe-3 text-sm font-medium focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                  personIds.includes(person.id)
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border bg-surface/60 hover:bg-accent',
                )}
              >
                <Avatar name={labels.person(person.id)} color={person.avatarColor} size="sm" />
                {labels.person(person.id)}
                {personIds.includes(person.id) ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : null}
              </button>
            ))}
          </div>
        </fieldset>
        <SplitEditor
          value={draft}
          onChange={setDraft}
          personIds={personIds}
          total={total}
          currency={currency}
        />
        {selfIsPayer ? (
          <Field label={splits('fromAccount')} hint={splits('accountHint')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">{splits('noAccount')}</option>
                {accounts
                  .filter((account) => !account.archived && account.currency === currency)
                  .map((account) => (
                    <option key={account.id} value={account.id}>
                      {labels.accountName(account)}
                    </option>
                  ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
        <Field label={common('notes')}>
          {(props) => (
            <Textarea
              {...props}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              rows={2}
            />
          )}
        </Field>
      </div>
    </SheetContent>
  );
}
