'use client';

import { Check, Languages, Monitor, Moon, Sun } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from '@/components/ui/overlays';
import { LOCALE_META, LOCALE_STORAGE_KEY, LOCALES, type AppLocale } from '@/i18n/config';
import { usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/** Persist the language choice for the offline launcher and future visits. */
export function rememberLocale(locale: AppLocale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* storage unavailable */
  }
  document.cookie = `NEXT_LOCALE=${locale}; path=/; max-age=31536000; samesite=lax`;
}

export function useSwitchLocale(onChange?: (locale: AppLocale) => void) {
  const router = useRouter();
  const pathname = usePathname();
  return (next: AppLocale) => {
    rememberLocale(next);
    onChange?.(next);
    const search = typeof window === 'undefined' ? '' : window.location.search;
    router.replace(`${pathname}${search}`, { locale: next, scroll: false });
  };
}

export function LanguageMenu({
  onChange,
  compact = false,
  className,
}: {
  onChange?: (locale: AppLocale) => void;
  compact?: boolean;
  className?: string;
}) {
  const t = useTranslations('language');
  const common = useTranslations('common');
  const locale = useLocale() as AppLocale;
  const switchLocale = useSwitchLocale(onChange);
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? 'icon' : 'sm'}
          className={cn(!compact && 'gap-2', className)}
          aria-label={`${t('label')}: ${LOCALE_META[locale].nativeName}`}
        >
          <Languages />
          {compact ? null : <span>{LOCALE_META[locale].nativeName}</span>}
        </Button>
      </MenuTrigger>
      <MenuContent align="end" className="max-h-[70dvh] w-64 overflow-y-auto">
        <MenuLabel>{t('choose')}</MenuLabel>
        <MenuRadioGroup value={locale} onValueChange={(value) => switchLocale(value as AppLocale)}>
          {LOCALES.map((code) => (
            <MenuRadioItem key={code} value={code} lang={code} dir={LOCALE_META[code].dir}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{LOCALE_META[code].nativeName}</span>
                {LOCALE_META[code].status === 'needsReview' ? (
                  <span className="text-[11px] text-muted-foreground">
                    {LOCALE_META[code].englishName} · {common('needsReview')}
                  </span>
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    {LOCALE_META[code].englishName}
                  </span>
                )}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

export function ThemeMenu({
  onChange,
  compact = true,
}: {
  onChange?: (theme: 'light' | 'dark' | 'system') => void;
  compact?: boolean;
}) {
  const t = useTranslations('theme');
  const { theme, setTheme, resolvedTheme } = useTheme();
  const options = [
    { value: 'light', label: t('light'), icon: Sun },
    { value: 'dark', label: t('dark'), icon: Moon },
    { value: 'system', label: t('system'), icon: Monitor },
  ] as const;
  const CurrentIcon = resolvedTheme === 'dark' ? Moon : Sun;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size={compact ? 'icon' : 'sm'} aria-label={t('toggle')}>
          <CurrentIcon />
          {compact ? null : <span>{t('label')}</span>}
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>{t('label')}</MenuLabel>
        {options.map((option) => (
          <MenuItem
            key={option.value}
            onSelect={() => {
              setTheme(option.value);
              onChange?.(option.value);
            }}
          >
            <option.icon />
            <span className="flex-1">{option.label}</span>
            {theme === option.value ? <Check className="!text-primary" /> : null}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
