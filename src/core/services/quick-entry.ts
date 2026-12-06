import {
  addDays,
  isIsoDate,
  parseAmount,
  type CategoryKind,
  type CurrencyCode,
  type IsoDate,
  type TransactionType,
} from '@/core/domain';

/** Category shape the parser needs (labels already localized by the caller). */
export interface QuickEntryCategory {
  id: string;
  label: string;
  kind: CategoryKind;
  keywords: readonly string[];
  parentId: string | null;
}

export interface QuickEntryPerson {
  id: string;
  name: string;
  isSelf: boolean;
}

/** Localized trigger words, typically split from the `nlp` message namespace. */
export interface QuickEntryWords {
  with: readonly string[];
  paidBy: readonly string[];
  today: readonly string[];
  yesterday: readonly string[];
  income: readonly string[];
  transfer: readonly string[];
}

export interface QuickEntryInput {
  text: string;
  locale: string;
  currency: CurrencyCode;
  today: IsoDate;
  categories: readonly QuickEntryCategory[];
  people: readonly QuickEntryPerson[];
  words: QuickEntryWords;
}

export interface QuickEntryResult {
  /** Minor units, or null when no amount was found. */
  amount: number | null;
  type: TransactionType;
  categoryId: string | null;
  personIds: string[];
  /** The friend named right after a "paid by" word ("dinner 900 paid by Priya"), if any. */
  payerId: string | null;
  date: IsoDate;
  note: string;
  /** What the parser understood, for a subtle "filled from your text" hint. */
  matched: {
    amount: boolean;
    categoryId: string | null;
    personIds: string[];
    date: boolean;
    type: TransactionType | null;
  };
}

interface Range {
  start: number;
  end: number;
}

const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;
const NUMBER_SEQUENCE = /[\p{N}][\p{N}\p{M}.,٬٫'’]*/gu;
const DATE_LIKE = /[\p{N}][-\/:][\p{N}]/u;

function normalize(value: string, locale: string): string {
  return value.normalize('NFKC').toLocaleLowerCase(locale);
}

function isWordCharAt(text: string, index: number): boolean {
  const char = text[index];
  return char !== undefined && WORD_CHAR.test(char);
}

/** Finds a whole-word/phrase occurrence, returning its range or null. */
export function findPhrase(text: string, phrase: string): Range | null {
  const needle = phrase.trim();
  if (!needle) return null;
  let from = 0;
  while (from <= text.length - needle.length) {
    const start = text.indexOf(needle, from);
    if (start === -1) return null;
    const end = start + needle.length;
    const beforeOk = start === 0 || !isWordCharAt(text, start - 1);
    const afterOk = end === text.length || !isWordCharAt(text, end);
    if (beforeOk && afterOk) return { start, end };
    from = start + 1;
  }
  return null;
}

function containsPhrase(text: string, phrase: string): boolean {
  return findPhrase(text, phrase) !== null;
}

function mask(text: string, range: Range): string {
  return `${text.slice(0, range.start)}${' '.repeat(range.end - range.start)}${text.slice(range.end)}`;
}

function removeRanges(text: string, ranges: readonly Range[]): string {
  if (ranges.length === 0) return text;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const parts: string[] = [];
  let cursor = 0;
  for (const range of sorted) {
    if (range.start > cursor) parts.push(text.slice(cursor, range.start));
    cursor = Math.max(cursor, range.end);
  }
  parts.push(text.slice(cursor));
  return parts.join(' ');
}

function expandCurrencySymbols(text: string, range: Range): Range {
  let { start, end } = range;
  while (start > 0 && /[\p{Sc}\p{Sk}]/u.test(text[start - 1] ?? '')) start--;
  while (end < text.length && /[\p{Sc}\p{Sk}]/u.test(text[end] ?? '')) end++;
  return { start, end };
}

/** First plausible money token in the text (skips dates, times and fractions of dates). */
function findAmount(
  text: string,
  currency: CurrencyCode,
  locale: string,
): (Range & { amount: number }) | null {
  const tokenRe = /\S+/gu;
  for (const tokenMatch of text.matchAll(tokenRe)) {
    const token = tokenMatch[0];
    const tokenStart = tokenMatch.index ?? 0;
    if (DATE_LIKE.test(token)) continue;
    const numbers = [...token.matchAll(NUMBER_SEQUENCE)];
    for (const numberMatch of numbers) {
      const raw = numberMatch[0];
      const numberStart = tokenStart + (numberMatch.index ?? 0);
      const negative =
        text[numberStart - 1] === '-' &&
        (numberStart < 2 || /\s/.test(text[numberStart - 2] ?? ''));
      const amount = parseAmount(negative ? `-${raw}` : raw, currency, locale);
      if (amount === null || amount <= 0) continue;
      const start = negative ? numberStart - 1 : numberStart;
      return {
        ...expandCurrencySymbols(text, { start, end: numberStart + raw.length }),
        amount,
      };
    }
  }
  return null;
}

function findExplicitDate(text: string): (Range & { date: IsoDate }) | null {
  const match = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (!match || !match[1] || !isIsoDate(match[1])) return null;
  const start = match.index;
  return { start, end: start + match[1].length, date: match[1] };
}

/** Longest localized date word ("yesterday", "कल", "నిన్న"…) found in the text. */
function findDateWord(text: string, words: readonly string[], locale: string): Range | null {
  const sorted = words
    .map((word) => normalize(word, locale).trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const word of sorted) {
    const range = findPhrase(text, word);
    if (range) return range;
  }
  return null;
}

function matchCategory(
  text: string,
  categories: readonly QuickEntryCategory[],
  locale: string,
  type: TransactionType | null,
): QuickEntryCategory | null {
  let best: { category: QuickEntryCategory; score: number } | null = null;
  for (const category of categories) {
    if (type && type !== 'transfer' && category.kind !== type) continue;
    const terms = [category.label, ...category.keywords]
      .map((term) => normalize(term, locale).trim())
      .filter((term) => term.length >= 2);
    for (const term of terms) {
      if (!containsPhrase(text, term)) continue;
      // Longer terms win; subcategories win ties so "restaurant" picks Dining out.
      const score = term.length * 10 + (category.parentId ? 3 : 0);
      if (!best || score > best.score) best = { category, score };
    }
  }
  return best?.category ?? null;
}

function matchPeople(
  text: string,
  people: readonly QuickEntryPerson[],
  locale: string,
): { ids: string[]; ranges: Range[]; masked: string } {
  const candidates = people
    .filter((person) => !person.isSelf)
    .map((person) => ({ person, name: normalize(person.name, locale).trim() }))
    .filter((candidate) => candidate.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);
  let masked = text;
  const matches: { id: string; range: Range }[] = [];
  for (const { person, name } of candidates) {
    const range = findPhrase(masked, name);
    if (!range) continue;
    matches.push({ id: person.id, range });
    masked = mask(masked, range);
  }
  matches.sort((a, b) => a.range.start - b.range.start);
  return {
    ids: matches.map((match) => match.id),
    ranges: matches.map((match) => match.range),
    masked,
  };
}

function matchWordRanges(text: string, words: readonly string[]): Range[] {
  const ranges: Range[] = [];
  for (const word of [...words].filter(Boolean).sort((a, b) => b.length - a.length)) {
    let cursor = text;
    let offset = 0;
    while (cursor.length > 0) {
      const range = findPhrase(cursor, word);
      if (!range) break;
      ranges.push({ start: offset + range.start, end: offset + range.end });
      offset += range.end;
      cursor = cursor.slice(range.end);
    }
  }
  return ranges;
}

function cleanNote(text: string, ranges: readonly Range[], locale: string): string {
  const cleaned = removeRanges(text, ranges)
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:!?·•\-–—]+|[\s,.;:!?·•\-–—]+$/g, '')
    .trim();
  if (!cleaned) return '';
  const first = cleaned.charAt(0);
  return `${first.toLocaleUpperCase(locale)}${cleaned.slice(1)}`;
}

/**
 * Offline "smart entry": understands an amount, category, friends, date and income/transfer
 * words in the user's language. Everything is plain string matching over stored keywords and
 * localized labels — no network, no model, deterministic.
 *
 * `lunch 450 with Ravi yesterday` → 450.00, Food & Drinks, Ravi, yesterday, note "Lunch".
 */
export function parseQuickEntry(input: QuickEntryInput): QuickEntryResult {
  const { locale, currency, today, categories, people, words } = input;
  const original = input.text.trim();
  const lower = normalize(original, locale);
  // NFKC/lowercasing is length-preserving for practical input; fall back to the normalized
  // text if it ever changes length so ranges still line up.
  const noteSource = lower.length === original.length ? original : lower;
  const empty: QuickEntryResult = {
    amount: null,
    type: 'expense',
    categoryId: null,
    personIds: [],
    payerId: null,
    date: today,
    note: '',
    matched: { amount: false, categoryId: null, personIds: [], date: false, type: null },
  };
  if (!lower) return empty;

  const amountMatch = findAmount(lower, currency, locale);
  let masked = amountMatch ? mask(lower, amountMatch) : lower;

  const explicitDate = findExplicitDate(masked);
  if (explicitDate) masked = mask(masked, explicitDate);
  const yesterdayMatch = explicitDate ? null : findDateWord(masked, words.yesterday, locale);
  if (yesterdayMatch) masked = mask(masked, yesterdayMatch);
  const todayMatch =
    explicitDate || yesterdayMatch ? null : findDateWord(masked, words.today, locale);
  if (todayMatch) masked = mask(masked, todayMatch);

  const transfer = words.transfer.some((word) => containsPhrase(masked, normalize(word, locale)));
  const income = words.income.some((word) => containsPhrase(masked, normalize(word, locale)));
  const category = transfer
    ? null
    : matchCategory(masked, categories, locale, income ? 'income' : null);
  const type: TransactionType = transfer
    ? 'transfer'
    : (category?.kind ?? (income ? 'income' : 'expense'));

  const personMatch = matchPeople(masked, people, locale);
  masked = personMatch.masked;
  const connectorRanges = personMatch.ids.length
    ? matchWordRanges(
        masked,
        [...words.with, ...words.paidBy].map((word) => normalize(word, locale)),
      )
    : [];
  const paidByRanges = personMatch.ids.length
    ? matchWordRanges(
        masked,
        words.paidBy.map((word) => normalize(word, locale)),
      ).sort((a, b) => a.start - b.start)
    : [];
  let payerId: string | null = null;
  for (const connector of paidByRanges) {
    // The payer is the name that directly follows "paid by" (spaces and light punctuation only).
    const index = personMatch.ranges.findIndex(
      (range) =>
        range.start >= connector.end && /^[\s:,-]*$/u.test(lower.slice(connector.end, range.start)),
    );
    if (index >= 0) {
      payerId = personMatch.ids[index] ?? null;
      break;
    }
  }

  const date = explicitDate ? explicitDate.date : yesterdayMatch ? addDays(today, -1) : today;

  const removal: Range[] = [
    ...(amountMatch ? [amountMatch] : []),
    ...(explicitDate ? [explicitDate] : []),
    ...(yesterdayMatch ? [yesterdayMatch] : []),
    ...(todayMatch ? [todayMatch] : []),
    ...personMatch.ranges,
    ...connectorRanges,
  ];

  return {
    amount: amountMatch?.amount ?? null,
    type,
    categoryId: category?.id ?? null,
    personIds: personMatch.ids,
    payerId,
    date,
    note: cleanNote(noteSource, removal, locale),
    matched: {
      amount: amountMatch !== null,
      categoryId: category?.id ?? null,
      personIds: personMatch.ids,
      date: explicitDate !== null || yesterdayMatch !== null || todayMatch !== null,
      type: transfer ? 'transfer' : income ? 'income' : category ? category.kind : null,
    },
  };
}

/** Splits a comma-separated localized trigger list ("with, and") into words. */
export function splitTriggerWords(value: string): string[] {
  return value
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);
}
