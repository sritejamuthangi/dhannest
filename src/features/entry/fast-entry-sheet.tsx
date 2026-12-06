'use client';

import { Check, ChevronDown, Plus, Sparkles, Users, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  currencyExponent,
  parseAmount,
  toInputString,
  todayIsoDate,
  type Frequency,
  type IsoDate,
  type QuickTemplate,
  type Transaction,
  type TransactionType,
} from '@/core/domain';
import {
  parseQuickEntry,
  rankCategoriesByUsage,
  splitTriggerWords,
  type QuickEntryCategory,
} from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Avatar, IconTile } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Field, Input, Label, NativeSelect, Textarea } from '@/components/ui/form';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/controls';
import { DateField } from '@/components/ui/pickers';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useMoneyInput } from '@/hooks/use-money-input';
import { useUiStore, type EntryPreset } from '@/lib/stores/ui';
import { cn } from '@/lib/utils';
import { PersonSheet } from '@/features/people/person-sheet';
import { initialSplitDraft, previewSplit } from '@/features/people/split-draft';
import { SplitEditor } from '@/features/people/split-editor';
import { AmountKeypad } from './amount-keypad';
import { findBudgetWarning } from './budget-warning';

const FREQUENCIES: readonly Frequency[] = ['daily', 'weekly', 'monthly', 'yearly'];

export function FastEntrySheet() {
  const open = useUiStore((state) => state.entryOpen);
  const preset = useUiStore((state) => state.entryPreset);
  const nonce = useUiStore((state) => state.entryNonce);
  const closeEntry = useUiStore((state) => state.closeEntry);
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : closeEntry())}>
      {open ? <FastEntryForm key={nonce} preset={preset} onClose={closeEntry} /> : null}
    </Sheet>
  );
}

function FastEntryForm({ preset, onClose }: { preset: EntryPreset; onClose: () => void }) {
  const t = useTranslations('entry');
  const tCommon = useTranslations('common');
  const tTransactions = useTranslations('transactions');
  const tNlp = useTranslations('nlp');
  const tRecurring = useTranslations('recurring');
  const tErrors = useTranslations('errors');
  const tSplits = useTranslations('splits');
  const locale = useLocale();
  const services = useServices();
  const showError = useErrorToast();
  const format = useFormat();
  const labels = useLabels();
  const { settings, accounts, categories, people, self, selfIds } = useAppData();
  const data = useLiveQuery(async (svc) => {
    const [transactions, budgets, templates, sharedExpenses] = await Promise.all([
      svc.repos.transactions.list(),
      svc.repos.budgets.list(),
      svc.templates.list(),
      svc.repos.sharedExpenses.list(),
    ]);
    return { transactions, budgets, templates, sharedExpenses };
  }, []);

  const aliveAccounts = useMemo(() => accounts.filter((account) => !account.archived), [accounts]);
  const initialAccount =
    aliveAccounts.find((account) => account.id === settings.lastAccountId) ?? aliveAccounts[0];
  const [type, setType] = useState<TransactionType>(preset.type ?? 'expense');
  const [accountId, setAccountId] = useState(initialAccount?.id ?? '');
  const [toAccountId, setToAccountId] = useState('');
  const [toAmountText, setToAmountText] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [date, setDate] = useState<IsoDate>(todayIsoDate());
  const [note, setNote] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [smartText, setSmartText] = useState(preset.text ?? '');
  const [smartApplied, setSmartApplied] = useState(false);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [split, setSplit] = useState(preset.split ?? false);
  const [personIds, setPersonIds] = useState<string[]>(preset.personIds ?? []);
  const [splitDraft, setSplitDraft] = useState(() => initialSplitDraft(self?.id ?? ''));
  const [personSearch, setPersonSearch] = useState('');
  const [personSheetOpen, setPersonSheetOpen] = useState(false);
  const [repeat, setRepeat] = useState<Frequency | 'none'>('none');
  const [showMore, setShowMore] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [linked, setLinked] = useState<'expense' | 'settlement' | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(Boolean(preset.editTransactionId));
  const [busy, setBusy] = useState(false);
  const smartAppliedRef = useRef(false);

  const account = accounts.find((row) => row.id === accountId && !row.deletedAt);
  const toAccount = accounts.find((row) => row.id === toAccountId && !row.deletedAt);
  const currency = account?.currency ?? settings.primaryCurrency;
  const money = useMoneyInput(currency);
  const toCurrency = toAccount?.currency ?? currency;
  const sameCurrency = toCurrency === currency;
  const today = todayIsoDate();

  const words = useMemo(
    () => ({
      with: splitTriggerWords(tNlp('with')),
      paidBy: splitTriggerWords(tNlp('paidBy')),
      today: splitTriggerWords(tNlp('today')),
      yesterday: splitTriggerWords(tNlp('yesterday')),
      income: splitTriggerWords(tNlp('income')),
      transfer: splitTriggerWords(tNlp('transfer')),
    }),
    [tNlp],
  );

  const quickCategories = useMemo<QuickEntryCategory[]>(
    () =>
      categories
        .filter((category) => !category.archived)
        .map((category) => ({
          id: category.id,
          label: labels.categoryName(category),
          kind: category.kind,
          keywords: [...category.keywords, ...labels.categoryKeywords(category)],
          parentId: category.parentId,
        })),
    [categories, labels],
  );

  const quickPeople = useMemo(
    () => people.map((person) => ({ id: person.id, name: person.name, isSelf: person.isSelf })),
    [people],
  );

  const kind = type === 'income' ? 'income' : 'expense';
  const rankedCategories = useMemo(
    () =>
      rankCategoriesByUsage(
        categories.filter((category) => !category.archived && category.kind === kind),
        data?.transactions ?? [],
        kind,
        today,
      ),
    [categories, data?.transactions, kind, today],
  );
  const visibleCategories = showAllCategories ? rankedCategories : rankedCategories.slice(0, 8);
  const selectedCategory = categoryId ? categories.find((row) => row.id === categoryId) : undefined;

  const friends = people.filter((person) => !person.isSelf);
  const selectedPeople = friends.filter((person) => personIds.includes(person.id));
  const splitPeopleIds = [...(self ? [self.id] : []), ...selectedPeople.map((person) => person.id)];
  const splitPreview = previewSplit(splitDraft, splitPeopleIds, money.minor, currency, locale);

  function applyTransaction(tx: Transaction) {
    setType(tx.type);
    setAccountId(tx.accountId);
    setToAccountId(tx.toAccountId ?? '');
    setCategoryId(tx.categoryId);
    setDate(tx.date);
    setNote(tx.note);
    setTagsText(tx.tags.join(', '));
    money.setValue(toInputString(tx.amount, tx.currency));
    if (tx.toAccountId) {
      const destination = accounts.find((row) => row.id === tx.toAccountId);
      setToAmountText(
        tx.toAmount !== null && destination ? toInputString(tx.toAmount, destination.currency) : '',
      );
    }
  }

  function applyTemplate(template: QuickTemplate) {
    setType(template.type);
    if (template.accountId && accounts.some((row) => row.id === template.accountId)) {
      setAccountId(template.accountId);
    }
    setCategoryId(template.categoryId);
    setNote(template.note);
    if (template.amount !== null) {
      money.setValue(toInputString(template.amount, template.currency ?? currency));
    }
    setPersonIds(template.personIds);
    setSplit(template.personIds.length > 0);
    setSplitDraft(initialSplitDraft(self?.id ?? ''));
    setSmartApplied(false);
    void services.templates.touch(template.id);
  }

  // Fill from an existing transaction when editing.
  useEffect(() => {
    if (!preset.editTransactionId) return;
    let cancelled = false;
    void services.repos.transactions
      .get(preset.editTransactionId)
      .then((tx) => {
        if (cancelled || !tx || tx.deletedAt) return;
        if (tx.sharedExpenseId) {
          setLinked('expense');
          return;
        }
        if (tx.settlementId) {
          setLinked('settlement');
          return;
        }
        setEditId(tx.id);
        applyTransaction(tx);
      })
      .catch(showError)
      .finally(() => {
        if (!cancelled) setLoadingEdit(false);
      });
    return () => {
      cancelled = true;
    };
    // Runs once per opened sheet (the form is keyed by the entry nonce).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Repeat last" from the command palette / keyboard shortcut.
  useEffect(() => {
    if (!preset.repeatLast || preset.editTransactionId) return;
    let cancelled = false;
    void services.transactions
      .latest()
      .then((tx) => {
        if (!cancelled && tx) applyTransaction(tx);
      })
      .catch(showError);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applySmart(text: string) {
    setSmartText(text);
    if (!text.trim()) {
      setSmartApplied(false);
      return;
    }
    const result = parseQuickEntry({
      text,
      locale,
      currency,
      today,
      categories: quickCategories,
      people: quickPeople,
      words,
    });
    let applied = false;
    if (result.amount !== null) {
      money.setValue(toInputString(result.amount, currency));
      applied = true;
    }
    if (result.categoryId) {
      setCategoryId(result.categoryId);
      applied = true;
    }
    if (result.personIds.length) {
      setPersonIds(result.personIds);
      setSplit(true);
      if (result.payerId) {
        setSplitDraft((current) => ({
          ...current,
          payerId: result.payerId ?? '',
          multiple: false,
        }));
      }
      applied = true;
    }
    if (result.matched.date) {
      setDate(result.date);
      applied = true;
    }
    if (result.matched.type) {
      setType(result.type);
      applied = true;
    }
    if (result.note) setNote(result.note);
    setSmartApplied(applied);
  }

  // Parse the initial smart text once (presets from the command palette).
  useEffect(() => {
    if (!preset.text || preset.editTransactionId || smartAppliedRef.current) return;
    smartAppliedRef.current = true;
    applySmart(preset.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeType(next: TransactionType) {
    setType(next);
    if (next === 'transfer') {
      setCategoryId(null);
      setSplit(false);
      setPersonIds([]);
    } else if (selectedCategory && selectedCategory.kind !== next) {
      setCategoryId(null);
    }
  }

  function togglePerson(personId: string) {
    setPersonIds((current) =>
      current.includes(personId) ? current.filter((id) => id !== personId) : [...current, personId],
    );
    if (personIds.includes(personId) && splitDraft.payerId === personId) {
      setSplitDraft({ ...splitDraft, payerId: self?.id ?? '', excluded: [] });
    }
  }

  async function saveTemplate() {
    const name = templateName.trim() || note.trim() || labels.category(categoryId);
    if (!name) return;
    setSavingTemplate(true);
    try {
      await services.templates.create({
        name,
        type,
        amount: money.minor,
        currency,
        accountId,
        categoryId,
        note,
        personIds,
      });
      toast.success(t('templateSaved'));
      setTemplateName('');
      setShowMore(false);
    } catch (error) {
      showError(error);
    } finally {
      setSavingTemplate(false);
    }
  }

  async function warnAboutBudget(saved: {
    type: TransactionType;
    date: IsoDate;
    categoryId: string | null;
    currency: string;
  }) {
    if (!settings.budgetAlerts) return;
    try {
      const [transactions, sharedExpenses, budgets] = await Promise.all([
        services.repos.transactions.list(),
        services.repos.sharedExpenses.list(),
        services.repos.budgets.list(),
      ]);
      const warning = findBudgetWarning({
        transaction: saved,
        budgets,
        transactions,
        sharedExpenses,
        categories,
        selfIds,
        mode: settings.reportsMode,
      });
      if (!warning) return;
      const category = labels.category(warning.budget.categoryId);
      if (warning.progress.status === 'over') {
        toast.warning(
          t('budgetOver', {
            category,
            amount: format.money(
              warning.progress.spent - warning.budget.amount,
              warning.budget.currency,
            ),
          }),
        );
      } else {
        toast.warning(
          t('budgetWarning', {
            category,
            percent: format.percent(warning.progress.ratio),
          }),
        );
      }
    } catch {
      // A budget hint must never block saving.
    }
  }

  async function save(andNew: boolean) {
    if (busy) return;
    const isSplit = split && type === 'expense' && !editId;
    if (!account && !isSplit) {
      toast.error(t('accountRequired'));
      return;
    }
    const amount = money.minor;
    if (!amount) {
      toast.error(t('amountRequired'));
      return;
    }
    if (type === 'transfer') {
      if (!toAccount) {
        toast.error(t('toAccountRequired'));
        return;
      }
      if (toAccount.id === account?.id) {
        toast.error(t('accountRequired'));
        return;
      }
    }
    const parsedToAmount =
      type === 'transfer' && !sameCurrency ? parseAmount(toAmountText, toCurrency, locale) : null;
    if (type === 'transfer' && !sameCurrency && !parsedToAmount) {
      toast.error(t('toAccountRequired'));
      return;
    }
    if (isSplit && selectedPeople.length === 0) {
      toast.error(t('splitNoPeople'));
      return;
    }
    if (isSplit && splitPreview.error) {
      toast.error(tErrors(splitPreview.error));
      return;
    }

    setBusy(true);
    try {
      const input = {
        type,
        accountId: account?.id ?? '',
        toAccountId: type === 'transfer' ? (toAccount?.id ?? null) : null,
        amount,
        toAmount: parsedToAmount,
        categoryId: type === 'transfer' ? null : categoryId,
        date,
        note,
        tags: tagsText
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
      };

      if (editId) {
        await services.transactions.update(editId, input);
        toast.success(tTransactions('updated'));
        onClose();
        return;
      }

      let saved: {
        type: TransactionType;
        date: IsoDate;
        categoryId: string | null;
        currency: string;
      } = {
        type,
        date,
        categoryId: input.categoryId,
        currency,
      };

      if (isSplit) {
        const description = note.trim() || labels.category(categoryId) || tCommon('new');
        await services.sharedExpenses.create({
          date,
          description: description.slice(0, 120),
          categoryId,
          currency,
          totalAmount: amount,
          payers: splitPreview.payers,
          splitMode: splitDraft.mode,
          splitInputs: splitPreview.inputs,
          accountId: splitPreview.payers.some(
            (payer) => selfIds.has(payer.personId) && payer.paidAmount > 0,
          )
            ? (account?.id ?? null)
            : null,
        });
        saved = { ...saved, categoryId };
      } else if (repeat !== 'none') {
        await services.recurring.create({ ...input, frequency: repeat });
        await services.recurring.materializeDue(today);
      } else {
        await services.transactions.create(input);
      }

      toast.success(tTransactions('saved'));
      await warnAboutBudget(saved);

      if (andNew) {
        money.reset();
        setNote('');
        setTagsText('');
        setSmartText('');
        setSmartApplied(false);
        setPersonIds([]);
        setSplitDraft(initialSplitDraft(self?.id ?? ''));
        setSplit(false);
        setRepeat('none');
        setToAmountText('');
      } else {
        onClose();
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  if (loadingEdit) {
    return (
      <SheetContent title={t('editTitle')} description={tCommon('loading')}>
        <div className="grid gap-3 py-6">
          <div className="h-12 animate-pulse rounded-xl bg-muted" />
          <div className="h-40 animate-pulse rounded-2xl bg-muted" />
        </div>
      </SheetContent>
    );
  }

  return (
    <>
      <SheetContent
        title={editId ? t('editTitle') : t('title')}
        description={editId ? t('editTitle') : split ? t('splitPeopleHint') : t('smartHint')}
        size="lg"
        bodyClassName="pb-4"
        footer={
          <div className="flex gap-2">
            {!editId ? (
              <Button
                variant="secondary"
                className="flex-1"
                disabled={busy || linked !== null}
                onClick={() => void save(true)}
              >
                {t('saveAndNew')}
              </Button>
            ) : null}
            <Button
              variant="gradient"
              className="flex-[1.4]"
              disabled={busy || linked !== null}
              onClick={() => void save(false)}
            >
              {busy ? tCommon('saving') : t('save')}
            </Button>
          </div>
        }
      >
        <div
          className="grid gap-4"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void save(false);
            }
          }}
        >
          {linked ? (
            <div className="rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
              {linked === 'expense'
                ? tTransactions('linkedExpense')
                : tTransactions('linkedSettlement')}
            </div>
          ) : null}

          <SegmentedControl
            value={type}
            onChange={changeType}
            label={tTransactions('filterType')}
            options={[
              { value: 'expense', label: tTransactions('types.expense') },
              { value: 'income', label: tTransactions('types.income') },
              { value: 'transfer', label: tTransactions('types.transfer') },
            ]}
          />

          {!editId ? (
            <div className="relative">
              <Sparkles className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-primary" />
              <Input
                value={smartText}
                onChange={(event) => applySmart(event.target.value)}
                placeholder={t('smartPlaceholder')}
                aria-label={t('smartLabel')}
                className="ps-10"
                autoComplete="off"
              />
              {smartApplied ? (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-positive">
                  <Check className="size-3.5" />
                  {t('smartApplied')}
                </p>
              ) : null}
            </div>
          ) : null}

          <AmountKeypad
            value={money.value}
            currency={currency}
            locale={format.numberLocale}
            exponent={currencyExponent(currency)}
            onPress={money.press}
            labels={{
              keypad: t('keypad'),
              backspace: t('backspace'),
              decimal: t('decimal'),
            }}
          />

          {type !== 'transfer' ? (
            <section aria-label={t('chooseCategory')} className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label>{t('chooseCategory')}</Label>
                {rankedCategories.length > 8 ? (
                  <button
                    type="button"
                    onClick={() => setShowAllCategories((current) => !current)}
                    className="rounded-full px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft"
                  >
                    {showAllCategories ? tCommon('less') : t('moreCategories')}
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {visibleCategories.map((category) => {
                  const selected = category.id === categoryId;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setCategoryId(selected ? null : category.id)}
                      className={cn(
                        'inline-flex h-9 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-medium transition-colors',
                        'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                        selected
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-surface/60 text-foreground hover:bg-accent',
                      )}
                    >
                      <IconTile
                        icon={category.icon}
                        color={category.color}
                        size="sm"
                        className="size-6 rounded-md [&_svg]:size-3.5"
                      />
                      <span className="max-w-32 truncate">{labels.categoryName(category)}</span>
                    </button>
                  );
                })}
                {visibleCategories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{tCommon('noResults')}</p>
                ) : null}
              </div>
            </section>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              hint={split && type === 'expense' ? tSplits('accountHint') : undefined}
              label={
                type === 'transfer'
                  ? tTransactions('fields.fromAccount')
                  : tTransactions('fields.account')
              }
            >
              {(props) => (
                <NativeSelect
                  {...props}
                  value={accountId}
                  onChange={(event) => setAccountId(event.target.value)}
                >
                  {split && type === 'expense' ? (
                    <option value="">{tSplits('noAccount')}</option>
                  ) : null}
                  {aliveAccounts.map((row) => (
                    <option key={row.id} value={row.id}>
                      {labels.accountName(row)} · {row.currency}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
            <Field label={tTransactions('fields.date')}>
              {(props) => <DateField {...props} value={date} onChange={setDate} today={today} />}
            </Field>
          </div>

          {type === 'transfer' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tTransactions('fields.toAccount')}>
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={toAccountId}
                    onChange={(event) => setToAccountId(event.target.value)}
                  >
                    <option value="">{tCommon('select')}</option>
                    {aliveAccounts
                      .filter((row) => row.id !== accountId)
                      .map((row) => (
                        <option key={row.id} value={row.id}>
                          {labels.accountName(row)} · {row.currency}
                        </option>
                      ))}
                  </NativeSelect>
                )}
              </Field>
              {!sameCurrency && toAccount ? (
                <Field label={tTransactions('fields.toAmount')} hint={toCurrency}>
                  {(props) => (
                    <Input
                      {...props}
                      inputMode="decimal"
                      value={toAmountText}
                      onChange={(event) => setToAmountText(event.target.value)}
                      placeholder="0"
                    />
                  )}
                </Field>
              ) : null}
            </div>
          ) : null}

          <Field label={t('addNote')}>
            {(props) => (
              <Textarea
                {...props}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={2}
                placeholder={t('addNote')}
              />
            )}
          </Field>

          {type === 'expense' && !editId ? (
            <section className="grid gap-3 rounded-2xl border border-border/70 bg-surface/40 p-3">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Users className="size-4 text-primary" />
                  {t('split')}
                </span>
                <Switch
                  checked={split}
                  onCheckedChange={(checked) => {
                    setSplit(checked);
                    if (!checked) setPersonIds([]);
                  }}
                />
              </label>
              {split ? (
                <>
                  <p className="text-xs text-muted-foreground">{t('splitPeopleHint')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedPeople.map((person) => (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => togglePerson(person.id)}
                        aria-label={t('splitWith') + ' ' + person.name}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-primary-soft py-1 ps-1 pe-2.5 text-[13px] font-medium text-primary focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <Avatar
                          name={person.name}
                          color={person.avatarColor}
                          size="sm"
                          className="size-7"
                        />
                        {person.name}
                        <X className="size-3.5" />
                      </button>
                    ))}
                    {friends
                      .filter(
                        (person) =>
                          !personIds.includes(person.id) &&
                          person.name
                            .toLocaleLowerCase(locale)
                            .includes(personSearch.trim().toLocaleLowerCase(locale)),
                      )
                      .slice(0, 6)
                      .map((person) => (
                        <button
                          key={person.id}
                          type="button"
                          onClick={() => togglePerson(person.id)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-surface/70 py-1 ps-1 pe-3 text-[13px] font-medium hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <Avatar
                            name={person.name}
                            color={person.avatarColor}
                            size="sm"
                            className="size-7"
                          />
                          {person.name}
                        </button>
                      ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={personSearch}
                      onChange={(event) => setPersonSearch(event.target.value)}
                      placeholder={t('searchPeople')}
                      aria-label={t('searchPeople')}
                      className="h-10"
                    />
                    {personSearch.trim() &&
                    !friends.some(
                      (person) =>
                        person.name.toLocaleLowerCase(locale) ===
                        personSearch.trim().toLocaleLowerCase(locale),
                    ) ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setPersonSheetOpen(true)}
                      >
                        <Plus />
                        {t('addPersonNamed', { name: personSearch.trim() })}
                      </Button>
                    ) : null}
                  </div>
                  {personIds.length === 0 ? (
                    <p className="text-xs font-medium text-warning">{t('splitNoPeople')}</p>
                  ) : (
                    <SplitEditor
                      value={splitDraft}
                      onChange={setSplitDraft}
                      personIds={splitPeopleIds}
                      total={money.minor}
                      currency={currency}
                    />
                  )}
                </>
              ) : null}
            </section>
          ) : null}

          {data?.templates.length ? (
            <section className="grid gap-2">
              <Label>{t('templates')}</Label>
              <div className="flex flex-wrap gap-1.5">
                {data.templates.slice(0, 6).map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => applyTemplate(template)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface/60 px-3 text-[13px] font-medium hover:bg-accent"
                  >
                    <Sparkles className="size-3.5 text-primary" />
                    {template.name}
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <button
            type="button"
            onClick={() => setShowMore((current) => !current)}
            aria-expanded={showMore}
            className="flex h-10 items-center justify-between rounded-xl px-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            {showMore ? t('lessOptions') : t('moreOptions')}
            <ChevronDown className={cn('size-4 transition-transform', showMore && 'rotate-180')} />
          </button>

          {showMore ? (
            <div className="grid gap-3 rounded-2xl border border-border/70 bg-surface/40 p-3">
              <Field label={tTransactions('fields.tags')} hint={tTransactions('fields.tagsHint')}>
                {(props) => (
                  <Input
                    {...props}
                    value={tagsText}
                    onChange={(event) => setTagsText(event.target.value)}
                    placeholder="travel, work"
                  />
                )}
              </Field>
              {!editId ? (
                <Field
                  label={tRecurring('repeat')}
                  hint={repeat !== 'none' ? t('repeatHint') : undefined}
                >
                  {(props) => (
                    <NativeSelect
                      {...props}
                      value={repeat}
                      onChange={(event) => setRepeat(event.target.value as Frequency | 'none')}
                    >
                      <option value="none">{tRecurring('never')}</option>
                      {FREQUENCIES.map((frequency) => (
                        <option key={frequency} value={frequency}>
                          {tRecurring(`frequency.${frequency}`)}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
              ) : null}
              {!editId ? (
                <div className="grid gap-2">
                  <Label>{t('saveTemplate')}</Label>
                  <div className="flex gap-2">
                    <Input
                      value={templateName}
                      onChange={(event) => setTemplateName(event.target.value)}
                      placeholder={t('templateName')}
                      className="h-10"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={savingTemplate || (!templateName.trim() && !note.trim())}
                      onClick={() => void saveTemplate()}
                    >
                      {tCommon('save')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </SheetContent>
      <PersonSheet
        open={personSheetOpen}
        onOpenChange={setPersonSheetOpen}
        initialName={personSearch.trim()}
        onSaved={(person) => {
          setPersonIds((current) =>
            current.includes(person.id) ? current : [...current, person.id],
          );
          setPersonSearch('');
        }}
      />
    </>
  );
}
