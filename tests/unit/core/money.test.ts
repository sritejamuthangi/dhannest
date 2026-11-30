import { describe, expect, it } from 'vitest';
import {
  allocateLargestRemainder,
  convertMinor,
  currencyExponent,
  formatMoney,
  minorToDecimalString,
  normalizeNumericText,
  parseAmount,
  parseDecimal,
  parseDecimalToMinor,
  resolveNumberLocale,
  splitEvenly,
  sumMinor,
  toInputString,
} from '@/core/domain/money';

describe('currency exponents', () => {
  it('reads minor-unit digits from Intl', () => {
    expect(currencyExponent('INR')).toBe(2);
    expect(currencyExponent('USD')).toBe(2);
    expect(currencyExponent('JPY')).toBe(0);
    expect(currencyExponent('KWD')).toBe(3);
  });
});

describe('decimal conversion (no floats)', () => {
  it('renders exact decimal strings', () => {
    expect(minorToDecimalString(123456, 2)).toBe('1234.56');
    expect(minorToDecimalString(-5, 2)).toBe('-0.05');
    expect(minorToDecimalString(7, 0)).toBe('7');
    expect(minorToDecimalString(1, 3)).toBe('0.001');
    expect(toInputString(123450, 'INR')).toBe('1234.5');
    expect(toInputString(100, 'INR')).toBe('1');
  });

  it('parses normalized decimals', () => {
    expect(parseDecimalToMinor('1234.56', 2)).toBe(123456);
    expect(parseDecimalToMinor('10.5', 2)).toBe(1050);
    expect(parseDecimalToMinor('.5', 2)).toBe(50);
    expect(parseDecimalToMinor('10.500', 2)).toBe(1050);
    expect(parseDecimalToMinor('0.1', 2)).toBe(10);
    expect(parseDecimalToMinor('1.234', 2)).toBeNull();
    expect(parseDecimalToMinor('abc', 2)).toBeNull();
    expect(parseDecimalToMinor('', 2)).toBeNull();
    // 0.1 + 0.2 style float traps never happen:
    expect((parseDecimalToMinor('0.1', 2) ?? 0) + (parseDecimalToMinor('0.2', 2) ?? 0)).toBe(30);
  });

  it('parses localized user input', () => {
    expect(parseAmount('1,234.50', 'INR', 'en')).toBe(123450);
    expect(parseAmount('1.234,50', 'EUR', 'de')).toBe(123450);
    expect(parseAmount('12,34,567.89', 'INR', 'hi')).toBe(123456789);
    expect(parseAmount('१,२३४.५०', 'INR', 'hi')).toBe(123450);
    expect(parseAmount('₹ 450', 'INR', 'en')).toBe(45000);
    expect(parseAmount('12,5', 'EUR', 'en')).toBe(1250);
    expect(parseAmount('1,234', 'JPY', 'ja')).toBe(1234);
    expect(parseAmount('', 'INR', 'en')).toBeNull();
  });

  it('parses localized percentages and share counts', () => {
    expect(parseDecimal('33.5', 'en')).toBe(33.5);
    expect(parseDecimal('33,5', 'de')).toBe(33.5);
    expect(parseDecimal('१.५', 'hi')).toBe(1.5);
    expect(parseDecimal('2', 'ja')).toBe(2);
    expect(parseDecimal('0.333333', 'en')).toBe(0.333333);
    expect(parseDecimal('0.1234567', 'en')).toBeNull(); // more than 6 fraction digits
    expect(parseDecimal('abc', 'en')).toBeNull();
    expect(parseDecimal('', 'en')).toBeNull();
    expect(normalizeNumericText('1.234,5', 'de')).toBe('1234.5');
    expect(normalizeNumericText('12,34,567.5', 'en', 2)).toBe('1234567.5');
  });

  it('guards unsafe integers', () => {
    expect(() => sumMinor([Number.MAX_SAFE_INTEGER, 1])).toThrow();
    expect(sumMinor([1, 2, 3])).toBe(6);
  });
});

describe('largest-remainder allocation', () => {
  it('splits 10.00 three ways as 3.34, 3.33, 3.33 (deterministic)', () => {
    expect(allocateLargestRemainder(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
  });

  it('always sums exactly to the total', () => {
    for (const total of [1, 7, 99, 1000, 123457, 999999]) {
      for (const weights of [
        [1, 1],
        [1, 2, 3],
        [3333, 3333, 3334],
        [0.5, 1.5, 1],
        [7, 0, 13],
      ]) {
        const parts = allocateLargestRemainder(total, weights);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
        parts.forEach((part) => expect(Number.isInteger(part)).toBe(true));
      }
    }
  });

  it('gives remainders to the largest fractional parts first', () => {
    expect(allocateLargestRemainder(100, [1, 2])).toEqual([33, 67]);
    expect(allocateLargestRemainder(-1000, [1, 1, 1])).toEqual([-334, -333, -333]);
  });

  it('rejects invalid weights', () => {
    expect(() => allocateLargestRemainder(100, [0, 0])).toThrow();
    expect(() => allocateLargestRemainder(100, [-1, 2])).toThrow();
    expect(allocateLargestRemainder(100, [])).toEqual([]);
  });
});

describe('manual-rate conversion', () => {
  it('converts with exact decimal rates and half-up rounding', () => {
    expect(convertMinor(10000, 'USD', 'INR', '83.25')).toBe(832500);
    expect(convertMinor(100, 'USD', 'JPY', '151.5')).toBe(152); // 1.00 USD → 151.5 → 152 JPY
    expect(convertMinor(1000, 'JPY', 'USD', '0.0066')).toBe(660); // 1000 JPY → 6.60 USD
    expect(convertMinor(500, 'INR', 'INR', '1')).toBe(500);
    expect(convertMinor(500, 'INR', 'USD', 'abc')).toBeNull();
  });
});

describe('formatting', () => {
  it('uses lakh/crore grouping for Indian locales', () => {
    expect(formatMoney(1234567890, 'INR', 'en-IN')).toContain('1,23,45,678.90');
    expect(formatMoney(1234567890, 'INR', 'en')).toContain('12,345,678.90');
    expect(formatMoney(1234567890, 'INR', 'hi')).toContain('1,23,45,678.90');
  });

  it('formats zero-decimal currencies and trims zero fractions on request', () => {
    expect(formatMoney(1500, 'JPY', 'ja')).toMatch(/1,500/);
    expect(formatMoney(120000, 'INR', 'en-IN', { trimZeroFraction: true })).toBe(
      '\u2068₹1,200\u2069',
    );
    // Arabic formatting adds an RLM; amounts stay isolated without leaking direction.
    const arabic = formatMoney(123456, 'INR', 'ar');
    expect(arabic.startsWith('\u2068')).toBe(true);
    expect(arabic.endsWith('\u2069')).toBe(true);
    expect(arabic).not.toContain('\u200f');
  });

  it('resolves the number formatting locale', () => {
    expect(resolveNumberLocale('en', 'indian')).toBe('en-IN');
    expect(resolveNumberLocale('hi', 'international')).toBe('en');
    expect(resolveNumberLocale('en', 'auto', ['en-IN', 'en'])).toBe('en-IN');
    expect(resolveNumberLocale('te', 'auto', [])).toBe('te');
    expect(resolveNumberLocale('zh-CN', 'auto', ['zh-CN'])).toBe('zh-CN');
  });
});
