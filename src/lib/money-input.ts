import { localeSeparators, parseDecimalToMinor } from '@/core/domain';

export type KeypadKey =
  '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'backspace' | 'clear';

const MAX_INTEGER_DIGITS = 12;

/**
 * Applies a keypad press to a plain decimal string ("1234.5"). The value always uses "." as
 * the decimal separator internally; the UI renders the locale's separator. Digits beyond the
 * currency's minor-unit exponent are ignored, so JPY never gets decimals and KWD gets three.
 */
export function applyKeypad(value: string, key: KeypadKey, exponent: number): string {
  if (key === 'clear') return '';
  if (key === 'backspace') return value.slice(0, -1);

  const [whole = '', fraction] = value.split('.');
  const hasDecimal = fraction !== undefined;

  if (key === '.') {
    if (exponent <= 0 || hasDecimal) return value;
    return `${whole || '0'}.`;
  }

  if (!hasDecimal) {
    if (whole.length >= MAX_INTEGER_DIGITS) return value;
    if (whole === '0') return key === '0' ? value : key;
    return `${whole}${key}`;
  }

  if ((fraction ?? '').length >= exponent) return value;
  return `${whole}.${fraction ?? ''}${key}`;
}

/** Minor units for the current keypad string, or null when it is empty/incomplete. */
export function keypadMinor(value: string, exponent: number): number | null {
  if (!value || value === '.') return null;
  return parseDecimalToMinor(value, exponent);
}

/** Localized display for the keypad value, keeping a trailing decimal point while typing. */
export function formatKeypadValue(value: string, locale: string): string {
  if (!value) return '';
  const { decimal } = localeSeparators(locale);
  const [whole = '', fraction] = value.split('.');
  const hasDecimal = fraction !== undefined;
  const grouped = whole
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(whole))
    : '0';
  if (!hasDecimal) return grouped;
  const fractionText =
    fraction === ''
      ? ''
      : new Intl.NumberFormat(locale, {
          useGrouping: false,
          minimumIntegerDigits: fraction.length,
          maximumFractionDigits: 0,
        }).format(Number(fraction));
  return `${grouped}${decimal}${fractionText}`;
}
