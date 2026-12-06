'use client';

import { ArrowLeft, Check, Languages, ShieldCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isCurrencyCode, todayIsoDate, type CurrencyCode } from '@/core/domain';
import { useAppData } from '@/components/providers/app-data';
import { LogoMark } from '@/components/brand';
import { InstallSteps } from '@/components/pwa/install-steps';
import { Button } from '@/components/ui/button';
import { Field, Input, Label } from '@/components/ui/form';
import { Switch } from '@/components/ui/controls';
import { CurrencySelect } from '@/components/ui/pickers';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useServices } from '@/hooks/use-live-query';
import { LOCALES, LOCALE_META, REGION_CURRENCY, type AppLocale } from '@/i18n/config';
import { useSwitchLocale } from '@/components/layout/preference-menus';
import { TOUR_PENDING_KEY } from '@/features/tour/guided-tour';
import { cn } from '@/lib/utils';

const DRAFT_KEY = 'dhannest:onboarding-draft';
const STEPS = 4;

interface Draft {
  step: number;
  currency: CurrencyCode;
  selfName: string;
  sampleData: boolean;
  firstDayOfWeek: number;
}

function readDraft(): Partial<Draft> {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Partial<Draft>) : {};
  } catch {
    return {};
  }
}

function weekdayName(locale: string, day: number): string {
  const date = new Date(Date.UTC(2026, 0, 4 + day));
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(date);
}

/**
 * First-run setup. Shown over the app until `settings.onboardingCompleted` is true. Language,
 * currency, week start, name, optional sample data and installation — everything else gets
 * sensible defaults.
 */
export function OnboardingOverlay() {
  const t = useTranslations('onboarding');
  const tCommon = useTranslations('common');
  const tSample = useTranslations('sample');
  const tPwa = useTranslations('pwa');
  const locale = useLocale() as AppLocale;
  const services = useServices();
  const showError = useErrorToast();
  const { settings } = useAppData();
  const switchLocale = useSwitchLocale((next) => {
    void services.settings.update({ locale: next });
  });
  const suggestedCurrency = REGION_CURRENCY[LOCALE_META[locale].region] ?? 'INR';
  const [draft, setDraft] = useState<Draft>(() => {
    const stored = readDraft();
    return {
      step: stored.step ?? 0,
      currency:
        stored.currency && isCurrencyCode(stored.currency)
          ? stored.currency
          : (settings.primaryCurrency ?? suggestedCurrency),
      selfName: stored.selfName ?? '',
      sampleData: stored.sampleData ?? false,
      firstDayOfWeek: stored.firstDayOfWeek ?? settings.firstDayOfWeek,
    };
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* private mode */
    }
  }, [draft]);

  function patch(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  async function finish() {
    if (busy) return;
    setBusy(true);
    try {
      await services.onboarding.complete({
        locale,
        currency: draft.currency,
        selfName: draft.selfName,
        firstDayOfWeek: draft.firstDayOfWeek,
        sampleData: draft.sampleData,
        translate: tSample,
        today: todayIsoDate(),
      });
      try {
        sessionStorage.removeItem(DRAFT_KEY);
        sessionStorage.setItem(TOUR_PENDING_KEY, '1');
      } catch {
        /* ignore */
      }
      toast.success(tCommon('done'));
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-testid="onboarding"
      className="fixed inset-0 z-[80] overflow-y-auto bg-background/75 backdrop-blur-xl"
    >
      <div className="mx-auto flex min-h-full w-full max-w-xl flex-col justify-center px-4 py-8">
        <div className="rounded-3xl glass-strong p-6 depth-float sm:p-8">
          <div className="mb-5 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-lg font-bold tracking-tight">
              <LogoMark className="size-9" />
              {tCommon('appName')}
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {t('step', { current: draft.step + 1, total: STEPS })}
            </span>
          </div>

          <div className="mb-6 flex gap-1.5" aria-hidden="true">
            {Array.from({ length: STEPS }, (_, index) => (
              <span
                key={index}
                className={cn(
                  'h-1.5 flex-1 rounded-full transition-colors',
                  index <= draft.step ? 'bg-primary' : 'bg-muted',
                )}
              />
            ))}
          </div>

          {draft.step === 0 ? (
            <div className="grid gap-5">
              <div className="grid gap-2 text-center">
                <h1 className="text-2xl font-bold tracking-tight">{t('welcome')}</h1>
                <p className="mx-auto max-w-sm text-sm text-muted-foreground">{t('welcomeBody')}</p>
              </div>
              <div className="grid gap-2">
                <Label className="flex items-center gap-1.5">
                  <Languages className="size-4" />
                  {t('languageTitle')}
                </Label>
                <p className="text-xs text-muted-foreground">{t('languageHint')}</p>
                <div className="grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pe-1 sm:grid-cols-2">
                  {LOCALES.map((code) => {
                    const meta = LOCALE_META[code];
                    const selected = code === locale;
                    return (
                      <button
                        key={code}
                        type="button"
                        lang={code}
                        dir={meta.dir}
                        aria-pressed={selected}
                        onClick={() => switchLocale(code)}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start transition-colors',
                          'focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                          selected
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-border bg-surface/50 hover:bg-accent',
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">
                            {meta.nativeName}
                          </span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {meta.englishName}
                            {meta.status === 'needsReview' ? ` · ${tCommon('needsReview')}` : ''}
                          </span>
                        </span>
                        {selected ? <Check className="size-4 shrink-0" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {draft.step === 1 ? (
            <div className="grid gap-5">
              <div className="grid gap-1.5">
                <h1 className="text-xl font-bold tracking-tight">{t('currencyTitle')}</h1>
                <p className="text-sm text-muted-foreground">{t('currencyHint')}</p>
              </div>
              <Field label={tCommon('currency')}>
                {(props) => (
                  <CurrencySelect
                    {...props}
                    value={draft.currency}
                    onChange={(currency) => patch({ currency })}
                    include={[suggestedCurrency]}
                  />
                )}
              </Field>
              <div className="grid gap-2">
                <h2 className="text-base font-semibold">{t('weekStartTitle')}</h2>
                <p className="text-xs text-muted-foreground">{t('weekStartHint')}</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 1, 6].map((day) => (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={draft.firstDayOfWeek === day}
                      onClick={() => patch({ firstDayOfWeek: day })}
                      className={cn(
                        'h-11 rounded-xl border px-2 text-sm font-medium transition-colors',
                        draft.firstDayOfWeek === day
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-surface/50 hover:bg-accent',
                      )}
                    >
                      {weekdayName(locale, day)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {draft.step === 2 ? (
            <div className="grid gap-5">
              <div className="grid gap-1.5">
                <h1 className="text-xl font-bold tracking-tight">{t('nameTitle')}</h1>
                <p className="text-xs text-muted-foreground">{t('nameHint')}</p>
              </div>
              <Field label={tCommon('name')}>
                {(props) => (
                  <Input
                    {...props}
                    value={draft.selfName}
                    onChange={(event) => patch({ selfName: event.target.value })}
                    placeholder={t('namePlaceholder')}
                    autoComplete="given-name"
                    maxLength={80}
                  />
                )}
              </Field>
              <div className="grid gap-2 rounded-2xl border border-border/70 bg-surface/40 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold">{t('sampleTitle')}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">{t('sampleBody')}</p>
                  </div>
                  <Switch
                    checked={draft.sampleData}
                    onCheckedChange={(checked) => patch({ sampleData: checked })}
                    aria-label={t('sampleTitle')}
                  />
                </div>
                <p className="text-xs font-medium text-primary">
                  {draft.sampleData ? t('sampleOn') : t('sampleOff')}
                </p>
              </div>
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-positive" />
                {t('privacyNote')}
              </p>
            </div>
          ) : null}

          {draft.step === 3 ? (
            <div className="grid gap-5">
              <div className="grid gap-1.5">
                <h1 className="text-xl font-bold tracking-tight">{tPwa('installTitle')}</h1>
                <p className="text-sm text-muted-foreground">{tPwa('installBody')}</p>
              </div>
              <InstallSteps />
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-positive" />
                {t('privacyNote')}
              </p>
            </div>
          ) : null}

          <div className="mt-6 flex gap-2">
            {draft.step > 0 ? (
              <Button
                variant="secondary"
                className="flex-1"
                disabled={busy}
                onClick={() => patch({ step: draft.step - 1 })}
              >
                <ArrowLeft className="rtl:rotate-180" />
                {tCommon('back')}
              </Button>
            ) : null}
            {draft.step < STEPS - 1 ? (
              <Button
                variant="gradient"
                className="flex-[1.4]"
                onClick={() => patch({ step: draft.step + 1 })}
              >
                {tCommon('continue')}
              </Button>
            ) : (
              <Button
                variant="gradient"
                className="flex-[1.4]"
                disabled={busy}
                onClick={() => void finish()}
              >
                {busy ? tCommon('saving') : t('finish')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
