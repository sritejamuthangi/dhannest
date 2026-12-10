import { describe, expect, it } from 'vitest';
import { budgetSchema, newBase, type Budget } from '@/core/domain';
import { budgetWindow, budgetsForDate, type SpendingItem } from '@/core/services';
import { createTestServices } from '../helpers/services';

function budget(overrides: Partial<Budget> = {}): Budget {
  return budgetSchema.parse({
    ...newBase(crypto.randomUUID(), new Date('2026-01-01T00:00:00Z')),
    categoryId: null,
    amount: 10000,
    currency: 'INR',
    period: 'monthly',
    startMonth: '2026-01',
    endMonth: null,
    alertPercent: 80,
    ...overrides,
  });
}

describe('budget cycles', () => {
  it('keeps existing monthly limits and includes the final active month', () => {
    const row = budget({ endMonth: '2028-02' });
    expect(row.startDate).toBeNull();
    expect(budgetWindow(row, '2028-02-29')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(budgetWindow(row, '2028-03-01')).toBeNull();
    expect(budgetWindow(row, '2025-12-31')).toBeNull();
    expect(budgetWindow(row, '')).toBeNull();
    expect(budgetWindow({ ...row, deletedAt: row.createdAt }, '2026-01-01')).toBeNull();
  });

  it('anchors weekly cycles across months and caps a final partial week', () => {
    const row = budget({ period: 'weekly', startDate: '2026-12-29', endDate: '2027-01-07' });
    expect(budgetWindow(row, '2027-01-04')).toEqual({ from: '2026-12-29', to: '2027-01-04' });
    expect(budgetWindow(row, '2027-01-05')).toEqual({ from: '2027-01-05', to: '2027-01-07' });
    expect(budgetWindow(row, '2026-12-28')).toBeNull();
    expect(budgetWindow(row, '2027-01-08')).toBeNull();
    expect(budgetWindow({ ...row, endDate: null }, '2027-01-05')?.to).toBe('2027-01-11');
    expect(budgetWindow({ ...row, startDate: null }, '2027-01-05')).toBeNull();
  });

  it('yearly limits reset in January and custom ranges never repeat', () => {
    const yearly = budget({ period: 'yearly', startDate: '2026-04-01', endDate: '2028-06-30' });
    expect(budgetWindow(yearly, '2026-07-01')).toEqual({ from: '2026-04-01', to: '2026-12-31' });
    expect(budgetWindow(yearly, '2027-01-01')).toEqual({ from: '2027-01-01', to: '2027-12-31' });
    expect(budgetWindow(yearly, '2028-02-29')).toEqual({ from: '2028-01-01', to: '2028-06-30' });
    const custom = budget({ period: 'custom', startDate: '2026-03-10', endDate: '2026-04-12' });
    expect(budgetWindow(custom, '2026-04-12')).toEqual({ from: '2026-03-10', to: '2026-04-12' });
    expect(budgetWindow(custom, '2026-04-13')).toBeNull();
    expect(budgetWindow({ ...custom, endDate: null }, '2026-04-12')).toBeNull();
  });

  it('counts only expenses within the cycle and in the budget currency', () => {
    const weekly = budget({ period: 'weekly', startDate: '2026-03-01' });
    const rows: SpendingItem[] = [
      {
        id: 'one',
        kind: 'expense',
        date: '2026-03-07',
        amount: 8500,
        currency: 'INR',
        source: 'share',
        categoryId: null,
      },
      {
        id: 'next',
        kind: 'expense',
        date: '2026-03-08',
        amount: 11000,
        currency: 'INR',
        source: 'transaction',
        categoryId: null,
      },
      {
        id: 'income',
        kind: 'income',
        date: '2026-03-07',
        amount: 999,
        currency: 'INR',
        source: 'transaction',
        categoryId: null,
      },
      {
        id: 'other',
        kind: 'expense',
        date: '2026-03-07',
        amount: 999,
        currency: 'USD',
        source: 'transaction',
        categoryId: null,
      },
    ];
    expect(budgetsForDate([weekly], '2026-03-07', rows, [])[0]).toMatchObject({
      spent: 8500,
      remaining: 1500,
      ratio: 8500,
      status: 'warning',
    });
    expect(budgetsForDate([weekly], '2026-03-08', rows, [])[0]).toMatchObject({
      spent: 11000,
      remaining: -1000,
      status: 'over',
    });
    expect(budgetsForDate([weekly], '2026-03-15', rows, [])[0]).toMatchObject({
      spent: 0,
      remaining: 10000,
      status: 'ok',
    });
  });

  it('validates date bounds and switches periods without stale fields', async () => {
    const { services, db } = createTestServices();
    const fields = { categoryId: null, amount: 10000, currency: 'INR' };
    const monthly = await services.budgets.create({ ...fields, startMonth: '2026-01' });
    const custom = await services.budgets.update(monthly.id, {
      ...fields,
      period: 'custom',
      startDate: '2026-01-15',
      endDate: '2026-02-10',
    });
    expect(custom.period).toBe('custom');
    expect(custom.startDate).toBe('2026-01-15');
    const restored = await services.budgets.update(monthly.id, {
      ...fields,
      period: 'monthly',
      startMonth: '2026-02',
    });
    expect(restored).toMatchObject({
      startDate: null,
      endDate: null,
      endMonth: null,
      period: 'monthly',
    });
    for (const dates of [
      { startDate: '2026-02-29', endDate: '2026-03-01' },
      { startDate: '2026-03-01', endDate: '2026-02-28' },
      { startDate: '2026-03-01', endDate: null },
    ]) {
      await expect(
        services.budgets.create({ ...fields, period: 'custom', ...dates }),
      ).rejects.toMatchObject({ code: 'invalidDate' });
    }
    expect(budgetSchema.safeParse({ ...custom, endDate: null }).success).toBe(false);
    expect(budgetSchema.safeParse({ ...restored, startDate: '2026-01-01' }).success).toBe(false);
    await db.delete();
  });
});
