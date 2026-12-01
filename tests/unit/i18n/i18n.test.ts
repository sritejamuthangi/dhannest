import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { flatten, placeholders } from '../../../scripts/check-i18n';
import { isAppLocale, LOCALE_META, LOCALES, matchLocale } from '@/i18n/config';
import { loadMessages, pickMessages } from '@/i18n/messages';

type Json = Parameters<typeof flatten>[0];
const dir = path.join(process.cwd(), 'src', 'i18n', 'messages');
const read = (locale: string) =>
  JSON.parse(readFileSync(path.join(dir, `${locale}.json`), 'utf8')) as Json;

describe('locale registry', () => {
  it('has metadata for every locale and RTL for Arabic', () => {
    for (const locale of LOCALES) expect(LOCALE_META[locale].nativeName).toBeTruthy();
    expect(LOCALE_META.ar.dir).toBe('rtl');
    expect(LOCALE_META.te.nativeName).toBe('తెలుగు');
    expect(LOCALE_META.hi.nativeName).toBe('हिन्दी');
    expect(LOCALE_META['zh-CN'].nativeName).toBe('中文');
    expect(isAppLocale('zh-CN')).toBe(true);
    expect(isAppLocale('xx')).toBe(false);
  });

  it('matches browser languages to supported locales', () => {
    expect(matchLocale(['te-IN', 'en'])).toBe('te');
    expect(matchLocale(['hi'])).toBe('hi');
    expect(matchLocale(['zh-Hans-CN'])).toBe('zh-CN');
    expect(matchLocale(['zh-TW'])).toBe('zh-CN');
    expect(matchLocale(['pt-PT'])).toBe('pt-BR');
    expect(matchLocale(['en-GB'])).toBe('en');
    expect(matchLocale(['xx-YY'])).toBe('en');
    expect(matchLocale([])).toBe('en');
  });
});

describe('message catalogs', () => {
  const source = flatten(read('en'));

  it('every locale has exactly the keys of en.json with matching placeholders', () => {
    for (const locale of LOCALES) {
      const target = flatten(read(locale));
      expect([...target.keys()].sort()).toEqual([...source.keys()].sort());
      for (const [key, message] of source) {
        expect(placeholders(target.get(key) ?? ''), `${locale}:${key}`).toEqual(
          placeholders(message),
        );
      }
    }
  });

  it('keeps locales marked complete actually translated', () => {
    for (const locale of LOCALES) {
      if (locale === 'en' || LOCALE_META[locale].status !== 'complete') continue;
      const target = flatten(read(locale));
      const english = [...source].filter(([key, message]) => target.get(key) === message);
      // Brand names and placeholder-only messages ("{amount}", "GitHub") may match English.
      expect(
        english.length / source.size,
        `${locale}: ${english.length} English values`,
      ).toBeLessThan(0.05);
    }
  });

  it('extracts ICU arguments', () => {
    expect(placeholders('You owe {amount}')).toEqual(['amount']);
    expect(placeholders('{count, plural, one {# item} other {# items}}')).toEqual(['count']);
    expect(placeholders("{name}'s share {share}")).toEqual(['name', 'share']);
  });

  it('loads every catalog lazily and picks namespaces', async () => {
    for (const locale of LOCALES) {
      const messages = await loadMessages(locale);
      expect(messages.common.appName).toBe('DhanNest');
    }
    const picked = pickMessages(await loadMessages('en'), ['common', 'nav']);
    expect(Object.keys(picked)).toEqual(['common', 'nav']);
  });

  it('translates every default category and domain error code', async () => {
    const { DEFAULT_CATEGORIES } = await import('@/core/services/defaults');
    const en = await loadMessages('en');
    for (const category of DEFAULT_CATEGORIES) {
      expect(
        en.categories.defaults[category.key as keyof typeof en.categories.defaults],
      ).toBeTruthy();
    }
    const codes = [
      'notFound',
      'invalidAmount',
      'invalidDate',
      'invalidCurrency',
      'accountRequired',
      'accountArchived',
      'transferSameAccount',
      'transferAmountRequired',
      'currencyMismatch',
      'currencyLocked',
      'nameRequired',
      'categoryKindMismatch',
      'linkedToSharedExpense',
      'linkedToSettlement',
      'splitNoParticipants',
      'splitExactMismatch',
      'splitPercentMismatch',
      'splitSharesZero',
      'splitAdjustmentTooLarge',
      'splitNegative',
      'splitDuplicatePerson',
      'payersMismatch',
      'payersRequired',
      'selfRequired',
      'settlementSamePerson',
      'groupMemberRequired',
      'invalidRecurrence',
      'validation',
    ];
    for (const code of codes) expect(en.errors[code as keyof typeof en.errors]).toBeTruthy();
  });
});
