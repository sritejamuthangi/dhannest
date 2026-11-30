/**
 * Locale registry. To add a language: add it here, run `pnpm i18n:sync` to scaffold
 * `messages/<locale>.json` with English fallbacks, translate, then flip `status` to "complete".
 * See docs/TRANSLATING.md.
 */
export const LOCALES = [
  'en',
  'te',
  'hi',
  'zh-CN',
  'es',
  'ar',
  'fr',
  'de',
  'pt-BR',
  'ta',
  'bn',
  'ja',
  'ko',
] as const;

export type AppLocale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = 'en';

export type FontScript = 'latin' | 'telugu' | 'devanagari' | 'han' | 'other';

export interface LocaleMeta {
  /** Name in the language itself, shown in the language switcher. */
  nativeName: string;
  englishName: string;
  dir: 'ltr' | 'rtl';
  /** `needsReview` = scaffolded with English fallbacks; translators welcome. */
  status: 'complete' | 'needsReview';
  /** Open Graph locale (language_TERRITORY). */
  ogLocale: string;
  /** Which Noto font family covers this script. */
  script: FontScript;
  /** Region used for default currency/number formatting hints. */
  region: string;
}

export const LOCALE_META: Record<AppLocale, LocaleMeta> = {
  en: {
    nativeName: 'English',
    englishName: 'English',
    dir: 'ltr',
    status: 'complete',
    ogLocale: 'en_US',
    script: 'latin',
    region: 'US',
  },
  te: {
    nativeName: 'తెలుగు',
    englishName: 'Telugu',
    dir: 'ltr',
    status: 'complete',
    ogLocale: 'te_IN',
    script: 'telugu',
    region: 'IN',
  },
  hi: {
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    dir: 'ltr',
    status: 'complete',
    ogLocale: 'hi_IN',
    script: 'devanagari',
    region: 'IN',
  },
  'zh-CN': {
    nativeName: '中文',
    englishName: 'Chinese (Simplified)',
    dir: 'ltr',
    status: 'complete',
    ogLocale: 'zh_CN',
    script: 'han',
    region: 'CN',
  },
  es: {
    nativeName: 'Español',
    englishName: 'Spanish',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'es_ES',
    script: 'latin',
    region: 'ES',
  },
  ar: {
    nativeName: 'العربية',
    englishName: 'Arabic',
    dir: 'rtl',
    status: 'needsReview',
    ogLocale: 'ar_AR',
    script: 'other',
    region: 'AE',
  },
  fr: {
    nativeName: 'Français',
    englishName: 'French',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'fr_FR',
    script: 'latin',
    region: 'FR',
  },
  de: {
    nativeName: 'Deutsch',
    englishName: 'German',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'de_DE',
    script: 'latin',
    region: 'DE',
  },
  'pt-BR': {
    nativeName: 'Português (Brasil)',
    englishName: 'Portuguese (Brazil)',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'pt_BR',
    script: 'latin',
    region: 'BR',
  },
  ta: {
    nativeName: 'தமிழ்',
    englishName: 'Tamil',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'ta_IN',
    script: 'other',
    region: 'IN',
  },
  bn: {
    nativeName: 'বাংলা',
    englishName: 'Bengali',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'bn_IN',
    script: 'other',
    region: 'IN',
  },
  ja: {
    nativeName: '日本語',
    englishName: 'Japanese',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'ja_JP',
    script: 'han',
    region: 'JP',
  },
  ko: {
    nativeName: '한국어',
    englishName: 'Korean',
    dir: 'ltr',
    status: 'needsReview',
    ogLocale: 'ko_KR',
    script: 'other',
    region: 'KR',
  },
};

export function isAppLocale(value: string | null | undefined): value is AppLocale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}

/** Best supported locale for a list of BCP 47 tags (e.g. navigator.languages). */
export function matchLocale(candidates: readonly string[]): AppLocale {
  for (const raw of candidates) {
    const tag = raw.trim();
    if (!tag) continue;
    const exact = LOCALES.find((locale) => locale.toLowerCase() === tag.toLowerCase());
    if (exact) return exact;
    const lang = tag.split('-')[0]?.toLowerCase();
    if (lang === 'zh') {
      // Simplified Chinese for zh, zh-CN, zh-SG, zh-Hans; others still prefer zh-CN over English.
      return 'zh-CN';
    }
    if (lang === 'pt') return 'pt-BR';
    const byLanguage = LOCALES.find((locale) => locale.split('-')[0]?.toLowerCase() === lang);
    if (byLanguage) return byLanguage;
  }
  return DEFAULT_LOCALE;
}

/** Suggested default currency for a locale's region. */
export const REGION_CURRENCY: Record<string, string> = {
  IN: 'INR',
  US: 'USD',
  CN: 'CNY',
  ES: 'EUR',
  FR: 'EUR',
  DE: 'EUR',
  AE: 'AED',
  BR: 'BRL',
  JP: 'JPY',
  KR: 'KRW',
  GB: 'GBP',
  SG: 'SGD',
  AU: 'AUD',
  CA: 'CAD',
  BD: 'BDT',
  LK: 'LKR',
  NP: 'NPR',
  SA: 'SAR',
};

/** localStorage key mirrored from settings so the offline launcher can pick the locale. */
export const LOCALE_STORAGE_KEY = 'dhannest:locale';
