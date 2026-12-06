'use client';

import { Check, SlidersHorizontal } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { SPLIT_MODES, toInputString, type CurrencyCode, type SplitMode } from '@/core/domain';
import {
  defaultSplitInputs,
  detectPreset,
  presetSplit,
  type SplitPreset,
} from '@/core/services/splits';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, Input, NativeSelect } from '@/components/ui/form';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { cn } from '@/lib/utils';
import { SplitBreakdown } from './split-breakdown';
import { previewSplit, splitValueText, type SplitDraft } from './split-draft';

export function SplitEditor({
  value,
  onChange,
  personIds,
  total,
  currency,
}: {
  value: SplitDraft;
  onChange: (value: SplitDraft) => void;
  personIds: string[];
  total: number | null;
  currency: CurrencyCode;
}) {
  const t = useTranslations('splits');
  const errors = useTranslations('errors');
  const locale = useLocale();
  const labels = useLabels();
  const format = useFormat();
  const { selfIds } = useAppData();
  const preview = previewSplit(value, personIds, total, currency, locale);
  const preset = detectPreset({
    payers: value.multiple ? preview.payers : [{ personId: value.payerId, paidAmount: 1 }],
    splitMode: value.mode,
    splitInputs: personIds.map((personId) => ({
      personId,
      value: value.excluded.includes(personId) ? 0 : 1,
    })),
  });
  const [custom, setCustom] = useState(value.multiple || value.mode !== 'equal' || preset === null);
  const pair = personIds.length === 2;
  const payerIds = pair ? personIds : [value.payerId];
  const options = payerIds.flatMap((payerId) =>
    (['equal', 'full'] as const).map((kind) => ({ payerId, kind })),
  );

  function choose(next: SplitPreset) {
    const split = presetSplit(total ?? 0, personIds, next);
    onChange({
      ...value,
      payerId: next.payerId,
      multiple: false,
      mode: split.splitMode,
      excluded: split.splitInputs
        .filter((input) => input.value === 0)
        .map((input) => input.personId),
    });
    setCustom(false);
  }

  function optionLabel(option: SplitPreset): string {
    const payer = labels.person(option.payerId);
    if (option.kind === 'equal') {
      return selfIds.has(option.payerId)
        ? t('quick.youEqual')
        : t('quick.theyEqual', { name: payer });
    }
    const other = personIds.find((id) => id !== option.payerId);
    if (!pair || !other) return t('quick.othersFull', { name: payer });
    if (selfIds.has(option.payerId)) return t('quick.youFull', { name: labels.person(other) });
    if (selfIds.has(other)) return t('quick.theyFull', { name: payer });
    return t('quick.friendFull', { payer, name: labels.person(other) });
  }

  function changeMode(mode: SplitMode) {
    onChange({
      ...value,
      mode,
      excluded: [],
      values: Object.fromEntries(
        defaultSplitInputs(mode, personIds, total ?? 0).map(({ personId, value: amount }) => [
          personId,
          splitValueText(mode, amount, currency),
        ]),
      ),
    });
  }

  return (
    <section className="grid gap-3" aria-label={t('setupTitle')}>
      <h3 className="text-sm font-semibold">{t('setupTitle')}</h3>
      {personIds.length >= 2 ? (
        <>
          {!pair && !custom ? (
            <Field label={t('payer')}>
              {(props) => (
                <NativeSelect
                  {...props}
                  value={value.payerId}
                  onChange={(event) =>
                    choose({ payerId: event.target.value, kind: preset?.kind ?? 'equal' })
                  }
                >
                  {personIds.map((id) => (
                    <option key={id} value={id}>
                      {labels.person(id)}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            {options.map((option) => {
              const selected =
                !custom && preset?.payerId === option.payerId && preset.kind === option.kind;
              return (
                <button
                  key={`${option.payerId}-${option.kind}`}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => choose(option)}
                  className={cn(
                    'flex min-h-14 items-center gap-2 rounded-2xl border px-3 py-2.5 text-start text-sm font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                    selected
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-border bg-surface/60 hover:bg-accent',
                  )}
                >
                  <span className="flex-1">{optionLabel(option)}</span>
                  {selected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </>
      ) : null}
      <Button
        variant={custom ? 'secondary' : 'outline'}
        className="min-h-11 justify-start"
        aria-expanded={custom}
        onClick={() => setCustom((current) => !current)}
      >
        <SlidersHorizontal />
        {t('custom')}
      </Button>
      {custom ? (
        <div className="grid gap-3 rounded-2xl border border-border/70 p-3">
          <Field label={t('payer')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={value.multiple ? 'multiple' : value.payerId}
                onChange={(event) => {
                  const multiple = event.target.value === 'multiple';
                  onChange({
                    ...value,
                    multiple,
                    payerId: multiple ? value.payerId : event.target.value,
                    paid:
                      multiple && !value.multiple
                        ? { [value.payerId]: total ? toInputString(total, currency) : '' }
                        : value.paid,
                  });
                }}
              >
                {personIds.map((id) => (
                  <option key={id} value={id}>
                    {labels.person(id)}
                  </option>
                ))}
                <option value="multiple">{t('multiPayer')}</option>
              </NativeSelect>
            )}
          </Field>
          {value.multiple ? (
            <div className="grid gap-2">
              {personIds.map((id) => (
                <Field key={id} label={t('paidForPerson', { name: labels.person(id) })}>
                  {(props) => (
                    <Input
                      {...props}
                      inputMode="decimal"
                      value={value.paid[id] ?? ''}
                      placeholder="0"
                      onChange={(event) =>
                        onChange({ ...value, paid: { ...value.paid, [id]: event.target.value } })
                      }
                    />
                  )}
                </Field>
              ))}
              <p className="text-xs text-muted-foreground">
                {t('paidTotal', {
                  assigned: format.money(
                    preview.payers.reduce((sum, row) => sum + row.paidAmount, 0),
                    currency,
                  ),
                  total: format.money(total ?? 0, currency),
                })}
              </p>
            </div>
          ) : null}
          <Field label={t('mode')}>
            {(props) => (
              <NativeSelect
                {...props}
                value={value.mode}
                onChange={(event) => changeMode(event.target.value as SplitMode)}
              >
                {SPLIT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`modes.${mode}`)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <p className="text-xs text-muted-foreground">{t(`modeHints.${value.mode}`)}</p>
          {personIds.map((id) =>
            value.mode === 'equal' ? (
              <label key={id} className="flex min-h-11 items-center gap-3 text-sm">
                <Checkbox
                  checked={!value.excluded.includes(id)}
                  onCheckedChange={(checked) =>
                    onChange({
                      ...value,
                      excluded: checked
                        ? value.excluded.filter((entry) => entry !== id)
                        : [...value.excluded, id],
                    })
                  }
                />
                {labels.person(id)}
              </label>
            ) : (
              <Field
                key={id}
                label={
                  selfIds.has(id)
                    ? t('yourShareLabel')
                    : t('shareForPerson', { name: labels.person(id) })
                }
                hint={
                  value.mode === 'percent'
                    ? '%'
                    : value.mode === 'shares'
                      ? t('sharesUnit')
                      : currency
                }
              >
                {(props) => (
                  <Input
                    {...props}
                    inputMode="decimal"
                    value={value.values[id] ?? ''}
                    placeholder="0"
                    onChange={(event) =>
                      onChange({ ...value, values: { ...value.values, [id]: event.target.value } })
                    }
                  />
                )}
              </Field>
            ),
          )}
        </div>
      ) : null}
      {total && total > 0 ? (
        <div className="grid gap-2" aria-live="polite">
          <h3 className="text-sm font-semibold">{t('breakdownTitle')}</h3>
          <SplitBreakdown
            personIds={personIds}
            payers={preview.payers}
            splits={preview.splits}
            currency={currency}
          />
          {preview.error ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errors(preview.error)}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
