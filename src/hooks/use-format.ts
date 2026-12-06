'use client';

import { useLocale } from 'next-intl';
import { useMemo } from 'react';
import {
  addDays,
  formatMoney,
  isoDateToUtcDate,
  resolveNumberLocale,
  type CurrencyCode,
  type FormatMoneyOptions,
  type IsoDate,
  type MonthKey,
} from '@/core/domain';
import { useSettings } from '@/components/providers/app-data';

export interface Formatters {
  locale: string;
  numberLocale: string;
  money: (minor: number, currency: CurrencyCode, options?: FormatMoneyOptions) => string;
  date: (date: IsoDate, options?: Intl.DateTimeFormatOptions) => string;
  /** "Today", "Yesterday" or a medium date. */
  day: (date: IsoDate, today: IsoDate, labels: { today: string; yesterday: string }) => string;
  month: (month: MonthKey, options?: Intl.DateTimeFormatOptions) => string;
  weekdayShort: (date: IsoDate) => string;
  percent: (basisPoints: number) => string;
  number: (value: number) => string;
  timestamp: (iso: string) => string;
  /** Formats an ISO instant in the device's local time zone (activity times, etc.). */
  instant: (iso: string, options?: Intl.DateTimeFormatOptions) => string;
  relative: (iso: string) => string;
}

/** Locale-aware formatters honoring the number-grouping setting (lakh/crore vs international). */
export function useFormat(): Formatters {
  const locale = useLocale();
  const settings = useSettings();
  return useMemo(() => {
    const numberLocale = resolveNumberLocale(
      locale,
      settings.numberGrouping,
      typeof navigator === 'undefined' ? [] : navigator.languages,
    );
    const dateFormat = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    const medium = dateFormat({ day: 'numeric', month: 'short', year: 'numeric' });
    const percentFormat = new Intl.NumberFormat(numberLocale, {
      style: 'percent',
      maximumFractionDigits: 0,
    });
    const numberFormat = new Intl.NumberFormat(numberLocale);
    const relativeFormat = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    return {
      locale,
      numberLocale,
      money: (minor, currency, options) => formatMoney(minor, currency, numberLocale, options),
      date: (date, options) =>
        (options ? dateFormat(options) : medium).format(isoDateToUtcDate(date)),
      day: (date, today, labels) => {
        if (date === today) return labels.today;
        if (date === addDays(today, -1)) return labels.yesterday;
        const sameYear = date.slice(0, 4) === today.slice(0, 4);
        return dateFormat(
          sameYear
            ? { weekday: 'short', day: 'numeric', month: 'short' }
            : { day: 'numeric', month: 'short', year: 'numeric' },
        ).format(isoDateToUtcDate(date));
      },
      month: (month, options) =>
        dateFormat(options ?? { month: 'long', year: 'numeric' }).format(
          isoDateToUtcDate(`${month}-01`),
        ),
      weekdayShort: (date) => dateFormat({ weekday: 'narrow' }).format(isoDateToUtcDate(date)),
      percent: (basisPoints) => percentFormat.format(basisPoints / 10_000),
      number: (value) => numberFormat.format(value),
      timestamp: (iso) =>
        new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
          new Date(iso),
        ),
      instant: (iso, options) =>
        new Intl.DateTimeFormat(
          locale,
          options ?? { dateStyle: 'medium', timeStyle: 'short' },
        ).format(new Date(iso)),
      relative: (iso) => {
        const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
        const abs = Math.abs(seconds);
        if (abs < 60) return relativeFormat.format(seconds, 'second');
        if (abs < 3600) return relativeFormat.format(Math.round(seconds / 60), 'minute');
        if (abs < 86_400) return relativeFormat.format(Math.round(seconds / 3600), 'hour');
        return relativeFormat.format(Math.round(seconds / 86_400), 'day');
      },
    };
  }, [locale, settings.numberGrouping]);
}
