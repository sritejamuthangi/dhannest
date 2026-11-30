import { describe, expect, it } from 'vitest';
import { applyKeypad, formatKeypadValue, keypadMinor } from '@/lib/money-input';

describe('applyKeypad', () => {
  it('builds a decimal amount', () => {
    let value = '';
    for (const key of ['1', '2', '3', '4', '.', '5', '0'] as const) {
      value = applyKeypad(value, key, 2);
    }
    expect(value).toBe('1234.50');
    expect(keypadMinor(value, 2)).toBe(123450);
  });

  it('drops leading zeros', () => {
    expect(applyKeypad('0', '5', 2)).toBe('5');
    expect(applyKeypad('0', '0', 2)).toBe('0');
    expect(applyKeypad('', '0', 2)).toBe('0');
  });

  it('starts a decimal from empty', () => {
    expect(applyKeypad('', '.', 2)).toBe('0.');
    expect(applyKeypad('12', '.', 2)).toBe('12.');
  });

  it('limits fraction digits to the currency exponent', () => {
    expect(applyKeypad('1.23', '4', 2)).toBe('1.23');
    expect(applyKeypad('1.23', '4', 3)).toBe('1.234');
    expect(applyKeypad('10', '.', 0)).toBe('10');
  });

  it('handles backspace and clear', () => {
    expect(applyKeypad('123', 'backspace', 2)).toBe('12');
    expect(applyKeypad('', 'backspace', 2)).toBe('');
    expect(applyKeypad('123', 'clear', 2)).toBe('');
  });

  it('caps the integer length', () => {
    expect(applyKeypad('123456789012', '3', 2)).toBe('123456789012');
  });
});

describe('formatKeypadValue', () => {
  it('groups digits and keeps the decimal separator', () => {
    expect(formatKeypadValue('1234567', 'en-IN')).toBe('12,34,567');
    expect(formatKeypadValue('1234.5', 'en-US')).toBe('1,234.5');
    expect(formatKeypadValue('12.', 'en-US')).toBe('12.');
  });

  it('renders the locale decimal separator', () => {
    expect(formatKeypadValue('1234.5', 'de-DE')).toBe('1.234,5');
  });

  it('returns an empty string for no value', () => {
    expect(formatKeypadValue('', 'en')).toBe('');
  });
});
