/**
 * Scaffolds/updates every locale file from en.json:
 * - adds missing keys with the English text as a fallback (to be translated),
 * - removes keys that no longer exist in en.json,
 * - keeps existing translations and follows en.json's key order.
 *
 * Usage: pnpm i18n:sync
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LOCALES, LOCALE_META } from '../src/i18n/config';

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const DIR = path.join(process.cwd(), 'src', 'i18n', 'messages');

const isObject = (value: Json | undefined): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function merge(
  source: JsonObject,
  target: Json | undefined,
  stats: { filled: number },
): JsonObject {
  const existing = isObject(target) ? target : {};
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(source)) {
    if (isObject(value)) {
      out[key] = merge(value, existing[key], stats);
    } else if (typeof existing[key] === 'string' && existing[key] !== '') {
      out[key] = existing[key];
    } else {
      out[key] = value;
      stats.filled++;
    }
  }
  return out;
}

function countKeys(value: Json): number {
  return isObject(value)
    ? Object.values(value).reduce<number>((sum, child) => sum + countKeys(child), 0)
    : 1;
}

const source = JSON.parse(readFileSync(path.join(DIR, 'en.json'), 'utf8')) as JsonObject;

for (const locale of LOCALES) {
  if (locale === 'en') continue;
  const file = path.join(DIR, `${locale}.json`);
  const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Json) : {};
  const stats = { filled: 0 };
  const merged = merge(source, before, stats);
  const removed = Math.max(0, countKeys(before) - (countKeys(merged) - stats.filled));
  writeFileSync(file, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  const status = LOCALE_META[locale].status;
  console.log(
    `${locale.padEnd(6)} ${status.padEnd(12)} +${stats.filled} English fallback(s), -${removed} removed`,
  );
}
