'use client';

import { useCallback, useState } from 'react';
import { currencyExponent, toInputString, type CurrencyCode } from '@/core/domain';
import { applyKeypad, keypadMinor, type KeypadKey } from '@/lib/money-input';

/** Decimal-string state driven by the fast-entry keypad. */
export function useMoneyInput(currency: CurrencyCode, initialMinor = 0) {
  const exponent = currencyExponent(currency);
  const [value, setValue] = useState(() =>
    initialMinor > 0 ? toInputString(initialMinor, currency) : '',
  );
  const press = useCallback(
    (key: KeypadKey) => setValue((current) => applyKeypad(current, key, exponent)),
    [exponent],
  );
  const reset = useCallback(
    (minor = 0) => setValue(minor > 0 ? toInputString(minor, currency) : ''),
    [currency],
  );
  return {
    value,
    setValue,
    press,
    reset,
    minor: keypadMinor(value, exponent),
    exponent,
  };
}
