/**
 * Money helpers. Amounts are ALWAYS integer minor units (e.g. cents) plus an ISO 4217 code.
 * Floats are never used for storage or arithmetic. Display uses Intl.NumberFormat with exact
 * decimal strings, so even very large amounts format without rounding errors.
 */

export type CurrencyCode = string;

export interface Money {
  readonly amount: number;
  readonly currency: CurrencyCode;
}

const CURRENCY_RE = /^[A-Z]{3}$/;

export function isCurrencyCode(value: string): boolean {
  return CURRENCY_RE.test(value);
}

/** Currencies offered in pickers (users can still type any ISO 4217 code). */
export const COMMON_CURRENCIES: readonly CurrencyCode[] = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'CNY',
  'JPY',
  'KRW',
  'AED',
  'SAR',
  'SGD',
  'AUD',
  'CAD',
  'CHF',
  'BRL',
  'MXN',
  'ZAR',
  'BDT',
  'LKR',
  'NPR',
  'MYR',
  'THB',
  'IDR',
  'PHP',
  'HKD',
  'NZD',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'TRY',
  'KWD',
  'BHD',
  'OMR',
  'QAR',
];

const exponentCache = new Map<string, number>();

/** Number of minor-unit digits for a currency (INR/USD → 2, JPY/KRW → 0, KWD/BHD → 3). */
export function currencyExponent(currency: CurrencyCode): number {
  const cached = exponentCache.get(currency);
  if (cached !== undefined) return cached;
  let exponent = 2;
  try {
    exponent =
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    exponent = 2;
  }
  exponentCache.set(currency, exponent);
  return exponent;
}

export function assertMinorUnits(value: number, label = 'amount'): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer of minor units, got ${value}`);
  }
}

/** Exact decimal string for minor units: (123456, 2) → "1234.56", (-5, 2) → "-0.05". */
export function minorToDecimalString(minor: number, exponent: number): string {
  assertMinorUnits(minor);
  const negative = minor < 0;
  const digits = Math.abs(minor).toString();
  if (exponent === 0) return `${negative ? '-' : ''}${digits}`;
  const padded = digits.padStart(exponent + 1, '0');
  const whole = padded.slice(0, padded.length - exponent);
  const fraction = padded.slice(padded.length - exponent);
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Major-unit string for editing inputs, trimming trailing zeros: 123450 → "1234.5". */
export function toInputString(minor: number, currency: CurrencyCode): string {
  const exact = minorToDecimalString(minor, currencyExponent(currency));
  return exact.includes('.') ? exact.replace(/\.?0+$/, '') : exact;
}

/**
 * Parses a normalized decimal string ("1234.56", "-0.5", "12") into minor units without
 * floating point. Returns null when invalid or when it has more fraction digits than allowed.
 */
export function parseDecimalToMinor(input: string, exponent: number): number | null {
  const trimmed = input.trim();
  const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(trimmed);
  if (!match) return null;
  const [, sign, wholeRaw = '', fractionRaw = ''] = match;
  if (wholeRaw === '' && fractionRaw === '') return null;
  if (fractionRaw.length > exponent) {
    // Allow trailing zeros beyond precision ("10.500" for 2 digits).
    if (!/^0*$/.test(fractionRaw.slice(exponent))) return null;
  }
  const fraction = fractionRaw.slice(0, exponent).padEnd(exponent, '0');
  const whole = wholeRaw.replace(/^0+(?=\d)/, '') || '0';
  const big = BigInt(whole) * 10n ** BigInt(exponent) + BigInt(fraction || '0');
  const signed = sign === '-' ? -big : big;
  if (signed > BigInt(Number.MAX_SAFE_INTEGER) || signed < BigInt(Number.MIN_SAFE_INTEGER)) {
    return null;
  }
  return Number(signed);
}

/** Separators used by a locale's number formatting. */
export function localeSeparators(locale: string): { decimal: string; group: string } {
  try {
    const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
    return {
      decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
      group: parts.find((part) => part.type === 'group')?.value ?? ',',
    };
  } catch {
    return { decimal: '.', group: ',' };
  }
}

const NATIVE_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
  '౦': '0',
  '౧': '1',
  '౨': '2',
  '౩': '3',
  '౪': '4',
  '౫': '5',
  '౬': '6',
  '౭': '7',
  '౮': '8',
  '౯': '9',
  '௦': '0',
  '௧': '1',
  '௨': '2',
  '௩': '3',
  '௪': '4',
  '௫': '5',
  '௬': '6',
  '௭': '7',
  '௮': '8',
  '௯': '9',
  '０': '0',
  '１': '1',
  '２': '2',
  '３': '3',
  '４': '4',
  '５': '5',
  '６': '6',
  '７': '7',
  '８': '8',
  '９': '9',
};

/**
 * Normalizes localized numeric text ("1,234.50", "1.234,50", "१,२३४.५") to a plain decimal
 * string. Grouping separators are ignored; the locale's decimal separator (or a lone '.'/',' that
 * is clearly decimal) marks the fraction.
 */
export function normalizeNumericText(input: string, locale = 'en', exponent = 2): string | null {
  let text = input
    .trim()
    .replace(/[  \s']/g, '')
    .replace(/[^\d.,+\-٠-٩۰-۹০-৯०-९౦-౯௦-௯０-９٫٬]/g, '');
  text = [...text].map((char) => NATIVE_DIGITS[char] ?? char).join('');
  text = text.replace(/٫/g, '.').replace(/٬/g, ',');
  if (!text) return null;

  const { decimal } = localeSeparators(locale);
  const lastDot = text.lastIndexOf('.');
  const lastComma = text.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // Both present: whichever comes last is the decimal separator.
    const decimalChar = lastDot > lastComma ? '.' : ',';
    const groupChar = decimalChar === '.' ? ',' : '.';
    return text.split(groupChar).join('').replace(decimalChar, '.');
  }
  if (lastComma >= 0) {
    const commaCount = text.split(',').length - 1;
    const tail = text.length - lastComma - 1;
    const isDecimal =
      decimal === ',' ? commaCount === 1 : commaCount === 1 && tail !== 3 && tail <= exponent;
    return isDecimal ? text.replace(',', '.') : text.split(',').join('');
  }
  if (lastDot >= 0) {
    const dotCount = text.split('.').length - 1;
    const tail = text.length - lastDot - 1;
    const isGroup = decimal === ',' ? dotCount > 1 || tail === 3 : dotCount > 1;
    return isGroup ? text.split('.').join('') : text;
  }
  return text;
}

/**
 * Parses user-typed money in a given locale into minor units.
 * See `normalizeNumericText` for the accepted formats.
 */
export function parseAmount(input: string, currency: CurrencyCode, locale = 'en'): number | null {
  const exponent = currencyExponent(currency);
  const normalized = normalizeNumericText(input, locale, exponent);
  if (normalized === null) return null;
  return parseDecimalToMinor(normalized, exponent);
}

/**
 * Parses localized decimal text into a number. Used for percentages, share counts and manual
 * exchange rates, where the value is not money. Up to six fraction digits are kept.
 */
export function parseDecimal(input: string, locale = 'en'): number | null {
  const normalized = normalizeNumericText(input, locale, 6);
  if (normalized === null) return null;
  const minor = parseDecimalToMinor(normalized, 6);
  return minor === null ? null : minor / 1_000_000;
}

/** Adds minor-unit values, guarding against unsafe integers. */
export function sumMinor(values: Iterable<number>): number {
  let total = 0;
  for (const value of values) {
    assertMinorUnits(value);
    total += value;
  }
  assertMinorUnits(total, 'sum');
  return total;
}

/**
 * Splits `total` minor units across `weights` proportionally using the largest-remainder
 * method. Results always sum exactly to `total`. Ties are broken by original index, so the
 * output is deterministic: allocate(1000, [1, 1, 1]) → [334, 333, 333].
 */
export function allocateLargestRemainder(total: number, weights: readonly number[]): number[] {
  assertMinorUnits(total, 'total');
  if (weights.length === 0) return [];
  if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)) {
    throw new RangeError('weights must be finite and non-negative');
  }
  // Scale fractional weights to integers deterministically (up to 6 decimals).
  const scale = weights.some((weight) => !Number.isInteger(weight)) ? 1_000_000 : 1;
  const intWeights = weights.map((weight) => BigInt(Math.round(weight * scale)));
  const weightSum = intWeights.reduce((acc, weight) => acc + weight, 0n);
  if (weightSum === 0n) throw new RangeError('weights must not all be zero');

  const negative = total < 0;
  const absTotal = BigInt(Math.abs(total));
  const quotients: bigint[] = [];
  const remainders: bigint[] = [];
  for (const weight of intWeights) {
    const product = absTotal * weight;
    quotients.push(product / weightSum);
    remainders.push(product % weightSum);
  }
  let leftover = absTotal - quotients.reduce((acc, value) => acc + value, 0n);
  const order = remainders
    .map((remainder, index) => ({ remainder, index }))
    .sort((a, b) =>
      a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
    );
  for (const { index } of order) {
    if (leftover <= 0n) break;
    quotients[index] = (quotients[index] ?? 0n) + 1n;
    leftover -= 1n;
  }
  return quotients.map((value) => Number(negative ? -value : value));
}

/** Splits total equally: splitEvenly(1000, 3) → [334, 333, 333]. */
export function splitEvenly(total: number, parts: number): number[] {
  if (!Number.isInteger(parts) || parts <= 0)
    throw new RangeError('parts must be a positive integer');
  return allocateLargestRemainder(
    total,
    Array.from({ length: parts }, () => 1),
  );
}

/**
 * Converts minor units between currencies with a manual rate expressed as a decimal string
 * ("83.25" = 1 unit of `from` is 83.25 units of `to`). Uses BigInt and rounds half away from
 * zero. Only for clearly-labelled "approximate converted totals".
 */
export function convertMinor(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rate: string,
): number | null {
  assertMinorUnits(amount);
  if (from === to) return amount;
  const match = /^(\d+)(?:\.(\d{1,12}))?$/.exec(rate.trim());
  if (!match) return null;
  const rateWhole = match[1] ?? '0';
  const rateFraction = match[2] ?? '';
  const rateScaled = BigInt(rateWhole + rateFraction);
  if (rateScaled === 0n) return null;
  const rateScale = 10n ** BigInt(rateFraction.length);
  const fromExp = currencyExponent(from);
  const toExp = currencyExponent(to);
  // amount_to = amount_from * rate * 10^(toExp - fromExp)
  let numerator = BigInt(Math.abs(amount)) * rateScaled;
  let denominator = rateScale;
  if (toExp >= fromExp) numerator *= 10n ** BigInt(toExp - fromExp);
  else denominator *= 10n ** BigInt(fromExp - toExp);
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  const result = Number(amount < 0 ? -rounded : rounded);
  return Number.isSafeInteger(result) ? result : null;
}

export type NumberGrouping = 'auto' | 'indian' | 'international';

const INDIAN_DEFAULT_LANGS = new Set(['hi', 'te', 'ta', 'bn', 'mr', 'gu', 'kn', 'ml', 'pa', 'or']);

/**
 * Picks the Intl locale used for number formatting.
 * - `indian`: lakh/crore grouping (12,34,567) via `<lang>-IN` (falls back to en-IN).
 * - `international`: 1,234,567 grouping.
 * - `auto`: UI language, upgraded to the browser region when it matches (e.g. en → en-IN).
 */
export function resolveNumberLocale(
  uiLocale: string,
  grouping: NumberGrouping,
  browserLanguages: readonly string[] = [],
): string {
  const lang = uiLocale.split('-')[0] ?? 'en';
  const supported = (candidate: string) => {
    try {
      return Intl.NumberFormat.supportedLocalesOf([candidate]).length > 0;
    } catch {
      return false;
    }
  };
  if (grouping === 'indian') {
    const candidate = `${lang}-IN`;
    return supported(candidate) && formatsIndian(candidate) ? candidate : 'en-IN';
  }
  if (grouping === 'international') {
    return INDIAN_DEFAULT_LANGS.has(lang) ? 'en' : uiLocale;
  }
  const regional = browserLanguages.find(
    (language) =>
      language.toLowerCase().startsWith(`${lang.toLowerCase()}-`) && language.length > lang.length,
  );
  if (regional && uiLocale === lang && supported(regional)) return regional;
  return uiLocale;
}

function formatsIndian(locale: string): boolean {
  try {
    return new Intl.NumberFormat(locale).format(1234567).replace(/\D/g, ',').startsWith('12,34');
  } catch {
    return false;
  }
}

export interface FormatMoneyOptions {
  signDisplay?: 'auto' | 'always' | 'exceptZero' | 'never';
  /** Hide the fraction when it is zero (₹1,200 instead of ₹1,200.00). */
  trimZeroFraction?: boolean;
  compact?: boolean;
  currencyDisplay?: 'symbol' | 'narrowSymbol' | 'code' | 'name';
}

const formatterCache = new Map<string, Intl.NumberFormat>();

function getFormatter(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat(locale, options);
    } catch {
      formatter = new Intl.NumberFormat('en', options);
    }
    formatterCache.set(key, formatter);
  }
  return formatter;
}

/** Formats minor units as localized currency text, e.g. formatMoney(123456, 'INR', 'en-IN'). */
export function formatMoney(
  minor: number,
  currency: CurrencyCode,
  locale: string,
  options: FormatMoneyOptions = {},
): string {
  const exponent = currencyExponent(currency);
  const decimal = minorToDecimalString(minor, exponent);
  const hasFraction = exponent > 0 && !/\.0+$/.test(decimal);
  const fractionDigits = options.trimZeroFraction && !hasFraction ? 0 : exponent;
  const intlOptions: Intl.NumberFormatOptions = {
    style: 'currency',
    currency,
    currencyDisplay: options.currencyDisplay ?? 'narrowSymbol',
    signDisplay: options.signDisplay ?? 'auto',
    ...(options.compact
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { minimumFractionDigits: fractionDigits, maximumFractionDigits: exponent }),
  };
  const formatter = getFormatter(locale, intlOptions);
  // Intl accepts exact decimal strings (ES2023), avoiding float rounding.
  const text = formatter
    .format(decimal as `${number}`)
    // Drop directional marks so `dir="auto"` can read the surrounding sentence. The isolate
    // below keeps each amount intact and ordered correctly inside RTL sentences.
    .replace(/[\u061c\u200e\u200f]/g, '');
  return `\u2068${text}\u2069`;
}

/** Formats a plain number of minor units without currency symbol (for inputs/labels). */
export function formatMinorNumber(minor: number, currency: CurrencyCode, locale: string): string {
  const exponent = currencyExponent(currency);
  const formatter = getFormatter(locale, {
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  });
  return formatter.format(minorToDecimalString(minor, exponent) as `${number}`);
}

/** Localized currency display name (e.g. "Indian Rupee"), falling back to the code. */
export function currencyName(currency: CurrencyCode, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(currency) ?? currency;
  } catch {
    return currency;
  }
}

export function currencySymbol(currency: CurrencyCode, locale: string): string {
  try {
    const parts = getFormatter(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}
