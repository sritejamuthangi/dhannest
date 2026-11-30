'use client';

import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { RadioGroup } from 'radix-ui';
import { useId, useMemo } from 'react';
import {
  ACCENTS,
  MOTION_PREFERENCES,
  THEMES,
  type MotionPreference,
  type ThemePreference,
} from '@/core/domain';
import type { SettingsPatch } from '@/core/services';
import { LanguageMenu } from '@/components/layout/preference-menus';
import { useAppData } from '@/components/providers/app-data';
import { Switch } from '@/components/ui/controls';
import { NativeSelect } from '@/components/ui/form';
import { CurrencySelect } from '@/components/ui/pickers';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useServices } from '@/hooks/use-live-query';
import { LOCALE_META, type AppLocale } from '@/i18n/config';
import { cn } from '@/lib/utils';
import { SettingsRow, SettingsSection } from './settings-ui';

const NUMBER_GROUPINGS = ['auto', 'indian', 'international'] as const;

function useUpdateSettings() {
  const services = useServices();
  const showError = useErrorToast();
  return (patch: SettingsPatch) => {
    services.settings.update(patch).catch(showError);
  };
}

export function GeneralSection() {
  const t = useTranslations('settings');
  const tLanguage = useTranslations('language');
  const locale = useLocale();
  const format = useFormat();
  const { settings } = useAppData();
  const update = useUpdateSettings();
  const ids = {
    section: useId(),
    currency: useId(),
    grouping: useId(),
    week: useId(),
    alerts: useId(),
  };

  // 2023-01-01 was a Sunday, so day d is 1 + d.
  const weekdays = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
    return Array.from({ length: 7 }, (_, day) =>
      formatter.format(new Date(Date.UTC(2023, 0, 1 + day))),
    );
  }, [locale]);

  return (
    <SettingsSection id={ids.section} title={t('sections.general')}>
      <SettingsRow label={tLanguage('label')}>
        <LanguageMenu
          onChange={(next) => update({ locale: next })}
          className="h-10 rounded-xl border border-border bg-surface/60"
        />
      </SettingsRow>
      <SettingsRow label={t('primaryCurrency')} htmlFor={ids.currency}>
        <CurrencySelect
          id={ids.currency}
          value={settings.primaryCurrency}
          onChange={(currency) => update({ primaryCurrency: currency })}
          className="w-full sm:w-64"
        />
      </SettingsRow>
      <SettingsRow
        label={t('numberFormat')}
        hint={<span dir="ltr">{format.number(1234567.5)}</span>}
        htmlFor={ids.grouping}
      >
        <NativeSelect
          id={ids.grouping}
          value={settings.numberGrouping}
          onChange={(event) =>
            update({ numberGrouping: event.target.value as (typeof NUMBER_GROUPINGS)[number] })
          }
          className="w-full sm:w-64"
        >
          {NUMBER_GROUPINGS.map((grouping) => (
            <option key={grouping} value={grouping}>
              {t(`numberFormats.${grouping}`)}
            </option>
          ))}
        </NativeSelect>
      </SettingsRow>
      <SettingsRow label={t('firstDayOfWeek')} htmlFor={ids.week}>
        <NativeSelect
          id={ids.week}
          value={String(settings.firstDayOfWeek)}
          onChange={(event) => update({ firstDayOfWeek: Number(event.target.value) })}
          className="w-full sm:w-64"
        >
          {weekdays.map((name, day) => (
            <option key={day} value={day}>
              {name}
            </option>
          ))}
        </NativeSelect>
      </SettingsRow>
      <SettingsRow label={t('budgetAlerts')} hint={t('budgetAlertsHint')} htmlFor={ids.alerts}>
        <Switch
          id={ids.alerts}
          checked={settings.budgetAlerts}
          onCheckedChange={(checked) => update({ budgetAlerts: checked })}
        />
      </SettingsRow>
    </SettingsSection>
  );
}

export function AppearanceSection() {
  const t = useTranslations('theme');
  const locale = useLocale() as AppLocale;
  const tSettings = useTranslations('settings');
  const { settings } = useAppData();
  const { theme, setTheme } = useTheme();
  const update = useUpdateSettings();
  const sectionId = useId();

  const current = (THEMES as readonly string[]).includes(theme ?? '')
    ? (theme as ThemePreference)
    : settings.theme;
  const motionLabels: Record<MotionPreference, string> = {
    system: t('motionSystem'),
    reduced: t('motionReduced'),
    full: t('motionFull'),
  };

  return (
    <SettingsSection id={sectionId} title={tSettings('sections.appearance')}>
      <SettingsRow label={t('label')} stacked>
        <SegmentedControl
          value={current}
          label={t('label')}
          onChange={(next) => {
            setTheme(next);
            update({ theme: next });
          }}
          options={[
            { value: 'system', label: t('system'), icon: <Monitor className="size-4" /> },
            { value: 'light', label: t('light'), icon: <Sun className="size-4" /> },
            { value: 'dark', label: t('dark'), icon: <Moon className="size-4" /> },
          ]}
        />
      </SettingsRow>
      <SettingsRow label={t('accent')} stacked>
        <RadioGroup.Root
          value={settings.accent}
          onValueChange={(value) => {
            const accent = ACCENTS.find((candidate) => candidate === value);
            if (accent) update({ accent });
          }}
          dir={LOCALE_META[locale].dir}
          aria-label={t('accent')}
          className="flex flex-wrap gap-3"
        >
          {ACCENTS.map((accent) => {
            const selected = settings.accent === accent;
            return (
              <RadioGroup.Item
                key={accent}
                value={accent}
                aria-label={t(`accents.${accent}`)}
                title={t(`accents.${accent}`)}
                data-accent={accent}
                className={cn(
                  'grid size-11 place-items-center rounded-full bg-[linear-gradient(135deg,var(--primary),var(--primary-2))] text-white shadow-[0_6px_14px_-6px_var(--primary)] transition-transform focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none active:scale-95',
                  selected && 'ring-[3px] ring-foreground/70 ring-offset-2 ring-offset-background',
                )}
              >
                {selected ? <Check className="size-5" aria-hidden="true" /> : null}
              </RadioGroup.Item>
            );
          })}
        </RadioGroup.Root>
      </SettingsRow>
      <SettingsRow label={t('motion')} stacked>
        <SegmentedControl
          value={settings.motion}
          label={t('motion')}
          onChange={(motion) => update({ motion })}
          options={MOTION_PREFERENCES.map((motion) => ({
            value: motion,
            label: motionLabels[motion],
          }))}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
