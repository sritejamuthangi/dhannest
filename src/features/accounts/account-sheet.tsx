'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  ACCOUNT_TYPES,
  parseAmount,
  toInputString,
  type Account,
  type AccountType,
  type CurrencyCode,
} from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Field, Input, Label, NativeSelect, Textarea } from '@/components/ui/form';
import { ColorPicker, CurrencySelect } from '@/components/ui/pickers';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useLabels } from '@/hooks/use-labels';
import { useServices } from '@/hooks/use-live-query';

/**
 * The form body mounts fresh each time the sheet opens (and is keyed by account), so its
 * initial state comes from props instead of a state-syncing effect.
 */
export function AccountSheet({
  open,
  onOpenChange,
  account,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: Account | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <AccountForm
          key={account?.id ?? 'new'}
          account={account ?? null}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function AccountForm({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const t = useTranslations('accounts');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const locale = useLocale();
  const services = useServices();
  const labels = useLabels();
  const showError = useErrorToast();
  const { settings } = useAppData();
  const [name, setName] = useState(() => (account ? labels.accountName(account) : ''));
  const [type, setType] = useState<AccountType>(account?.type ?? 'bank');
  const [currency, setCurrency] = useState<CurrencyCode>(
    account?.currency ?? settings.primaryCurrency,
  );
  const [openingText, setOpeningText] = useState(() =>
    account ? toInputString(account.openingBalance, account.currency) : '',
  );
  const [color, setColor] = useState<string>(account?.color ?? 'emerald');
  const [note, setNote] = useState(account?.note ?? '');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed && !account?.nameKey) {
      toast.error(tErrors('nameRequired'));
      return;
    }
    const opening = openingText.trim() ? parseAmount(openingText, currency, locale) : 0;
    if (opening === null) {
      toast.error(tErrors('invalidAmount'));
      return;
    }
    setBusy(true);
    try {
      const defaultName = account ? labels.accountName(account) : '';
      const keepKey = Boolean(account?.nameKey) && trimmed === defaultName;
      if (account) {
        await services.accounts.update(account.id, {
          name: keepKey ? '' : trimmed,
          type,
          currency,
          openingBalance: opening,
          color,
          note,
        });
      } else {
        await services.accounts.create({
          name: trimmed,
          type,
          currency,
          openingBalance: opening,
          color,
          note,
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
      title={account ? t('edit') : t('add')}
      description={t('fields.openingBalanceHint')}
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
              maxLength={80}
              autoComplete="off"
            />
          )}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('fields.type')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={type}
                onChange={(event) => setType(event.target.value as AccountType)}
              >
                {ACCOUNT_TYPES.map((accountType) => (
                  <option key={accountType} value={accountType}>
                    {t(`types.${accountType}`)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label={t('fields.currency')}>
            {(props) => (
              <CurrencySelect
                {...props}
                value={currency}
                onChange={setCurrency}
                include={account ? [account.currency] : undefined}
              />
            )}
          </Field>
        </div>
        <Field label={t('fields.openingBalance')} hint={t('fields.openingBalanceHint')}>
          {(props) => (
            <Input
              {...props}
              inputMode="decimal"
              value={openingText}
              onChange={(event) => setOpeningText(event.target.value)}
              placeholder="0"
            />
          )}
        </Field>
        <div className="grid gap-2">
          <Label>{tCommon('color')}</Label>
          <ColorPicker value={color} onChange={setColor} label={tCommon('color')} />
        </div>
        <Field label={tCommon('note')}>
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
        {account ? <p className="text-xs text-muted-foreground">{t('currencyLocked')}</p> : null}
      </div>
    </SheetContent>
  );
}
