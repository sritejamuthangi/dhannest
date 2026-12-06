import { describe, expect, it } from 'vitest';
import {
  parseQuickEntry,
  splitTriggerWords,
  type QuickEntryInput,
} from '@/core/services/quick-entry';

const categories = [
  {
    id: 'food',
    label: 'Food & Drinks',
    kind: 'expense' as const,
    keywords: ['food', 'lunch', 'dinner', 'coffee'],
    parentId: null,
  },
  {
    id: 'groceries',
    label: 'Groceries',
    kind: 'expense' as const,
    keywords: ['groceries', 'milk'],
    parentId: 'food',
  },
  {
    id: 'dining',
    label: 'Dining out',
    kind: 'expense' as const,
    keywords: ['restaurant', 'dining'],
    parentId: 'food',
  },
  {
    id: 'transport',
    label: 'Transport',
    kind: 'expense' as const,
    keywords: ['auto', 'metro', 'uber'],
    parentId: null,
  },
  {
    id: 'salary',
    label: 'Salary',
    kind: 'income' as const,
    keywords: ['salary', 'paycheck'],
    parentId: null,
  },
];

const people = [
  { id: 'self', name: 'Me', isSelf: true },
  { id: 'ravi', name: 'Ravi', isSelf: false },
  { id: 'priya', name: 'Priya', isSelf: false },
  { id: 'ravi-k', name: 'Ravi Kumar', isSelf: false },
];

const words = {
  with: ['with', 'and'],
  paidBy: ['paid by'],
  today: ['today'],
  yesterday: ['yesterday'],
  income: ['salary', 'income', 'received'],
  transfer: ['transfer', 'moved'],
};

function parse(text: string, overrides: Partial<QuickEntryInput> = {}) {
  return parseQuickEntry({
    text,
    locale: 'en',
    currency: 'INR',
    today: '2026-03-15',
    categories,
    people,
    words,
    ...overrides,
  });
}

describe('parseQuickEntry', () => {
  it('reads who paid after "paid by"', () => {
    const result = parse('dinner 900 with Ravi paid by Priya');
    expect(result.personIds).toEqual(['ravi', 'priya']);
    expect(result.payerId).toBe('priya');
    expect(result.note).toBe('Dinner');
    expect(parse('dinner 900 paid by: Ravi Kumar').payerId).toBe('ravi-k');
    expect(parse('lunch 450 with Ravi').payerId).toBeNull();
    // "paid by" with no name right after it doesn't pick a payer.
    expect(parse('Priya paid by card 300').payerId).toBeNull();
  });

  it('reads amount, category, friend and note', () => {
    const result = parse('lunch 450 with Ravi');
    expect(result.amount).toBe(45000);
    expect(result.categoryId).toBe('food');
    expect(result.personIds).toEqual(['ravi']);
    expect(result.date).toBe('2026-03-15');
    expect(result.type).toBe('expense');
    expect(result.note).toBe('Lunch');
    expect(result.matched).toMatchObject({ amount: true, categoryId: 'food', date: false });
  });

  it('handles localized separators and a decimal amount', () => {
    const result = parse('Groceries 1,234.50', { locale: 'en-IN' });
    expect(result.amount).toBe(123450);
    expect(result.categoryId).toBe('groceries');
    expect(result.note).toBe('Groceries');
  });

  it('respects currencies without decimals', () => {
    const result = parse('lunch 500', { currency: 'JPY' });
    expect(result.amount).toBe(500);
  });

  it('reads yesterday and multiple people', () => {
    const result = parse('coffee 120 with Ravi and Priya yesterday');
    expect(result.amount).toBe(12000);
    expect(result.personIds).toEqual(['ravi', 'priya']);
    expect(result.date).toBe('2026-03-14');
    expect(result.note).toBe('Coffee');
  });

  it('prefers the longest person name', () => {
    const result = parse('dinner 900 with Ravi Kumar');
    expect(result.personIds).toEqual(['ravi-k']);
    expect(result.note).toBe('Dinner');
  });

  it('picks the most specific category for the same keyword', () => {
    const result = parse('restaurant 800');
    expect(result.categoryId).toBe('dining');
  });

  it('detects income from a category', () => {
    const result = parse('salary 65000');
    expect(result.type).toBe('income');
    expect(result.categoryId).toBe('salary');
  });

  it('detects income from a trigger word even without a category', () => {
    const result = parse('received 2000');
    expect(result.type).toBe('income');
    expect(result.categoryId).toBeNull();
    expect(result.note).toBe('Received');
  });

  it('detects transfers and ignores categories', () => {
    const result = parse('transfer 3000 to savings');
    expect(result.type).toBe('transfer');
    expect(result.categoryId).toBeNull();
    expect(result.amount).toBe(300000);
  });

  it('accepts a currency symbol and ISO date', () => {
    const result = parse('₹250 auto on 2026-03-10');
    expect(result.amount).toBe(25000);
    expect(result.categoryId).toBe('transport');
    expect(result.date).toBe('2026-03-10');
    expect(result.note).toBe('Auto on');
  });

  it('does not treat dates or times as amounts', () => {
    expect(parse('lunch 12/03').amount).toBeNull();
    expect(parse('lunch at 10:30').amount).toBeNull();
  });

  it('handles CJK text without spaces', () => {
    const result = parse('餐饮450', {
      locale: 'zh-CN',
      categories: [
        {
          id: 'food',
          label: '餐饮',
          kind: 'expense',
          keywords: [],
          parentId: null,
        },
      ],
    });
    expect(result.amount).toBe(45000);
    expect(result.categoryId).toBe('food');
    expect(result.note).toBe('餐饮');
  });

  it('understands Hindi trigger words, names and category keywords', () => {
    const result = parse('चाय 20 रवि के साथ कल', {
      locale: 'hi',
      categories: [
        {
          id: 'food',
          label: 'खाना-पीना',
          kind: 'expense',
          keywords: ['tea', 'चाय'],
          parentId: null,
        },
      ],
      people: [
        { id: 'self', name: 'Me', isSelf: true },
        { id: 'ravi', name: 'रवि', isSelf: false },
      ],
      words: {
        with: ['with', 'के साथ'],
        paidBy: ['ने चुकाया'],
        today: ['आज'],
        yesterday: ['कल'],
        income: ['वेतन'],
        transfer: ['ट्रांसफ़र'],
      },
    });
    expect(result.amount).toBe(2000);
    expect(result.categoryId).toBe('food');
    expect(result.personIds).toEqual(['ravi']);
    expect(result.date).toBe('2026-03-14');
    expect(result.note).toBe('चाय');
  });

  it('matches Telugu date words without breaking on vowel signs', () => {
    const result = parse('భోజనం 300 నిన్న', {
      locale: 'te',
      categories: [
        {
          id: 'food',
          label: 'ఆహారం',
          kind: 'expense',
          keywords: ['భోజనం'],
          parentId: null,
        },
      ],
      words: { ...words, yesterday: ['yesterday', 'నిన్న'], today: ['today', 'ఈరోజు'] },
    });
    expect(result.amount).toBe(30000);
    expect(result.categoryId).toBe('food');
    expect(result.date).toBe('2026-03-14');
    expect(result.note).toBe('భోజనం');
  });

  it('returns safe defaults for empty text', () => {
    const result = parse('   ');
    expect(result).toMatchObject({
      amount: null,
      type: 'expense',
      categoryId: null,
      personIds: [],
      date: '2026-03-15',
      note: '',
    });
  });

  it('ignores unknown people and negative amounts', () => {
    const result = parse('lunch -50 with Nobody');
    expect(result.amount).toBeNull();
    expect(result.personIds).toEqual([]);
    expect(result.note).toBe('Lunch -50 with Nobody');
  });
});

describe('splitTriggerWords', () => {
  it('splits and trims comma-separated words', () => {
    expect(splitTriggerWords('with, and , ')).toEqual(['with', 'and']);
    expect(splitTriggerWords('')).toEqual([]);
  });
});
