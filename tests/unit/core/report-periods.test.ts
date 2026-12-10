import { describe, expect, it } from 'vitest';
import { reportDayCount, reportRange, reportTrend, type SpendingItem } from '@/core/services';

const item = (date: string, amount: number, extra: Partial<SpendingItem> = {}): SpendingItem => ({
  id: date,
  date,
  amount,
  currency: 'INR',
  kind: 'expense',
  source: 'transaction',
  categoryId: null,
  ...extra,
});

describe('report periods', () => {
  it('resolves complete calendar months, leap years and inclusive custom ranges', () => {
    expect(reportRange({ period: 'monthly', month: '2028-02' })).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(reportRange({ period: 'yearly', year: '2026' })).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(reportRange({ period: 'custom', from: '2026-12-31', to: '2027-01-01' })).toEqual({
      from: '2026-12-31',
      to: '2027-01-01',
    });
    expect(reportRange({ period: 'monthly', month: '2026-13' })).toBeNull();
    expect(reportRange({ period: 'yearly', year: '' })).toBeNull();
    expect(reportRange({ period: 'custom', from: '2026-02-29', to: '2026-03-01' })).toBeNull();
    expect(reportRange({ period: 'custom', from: '2026-02-01', to: '' })).toBeNull();
    expect(reportRange({ period: 'custom', from: '2026-02-01', to: '2026-01-01' })).toBeNull();
    expect(reportRange({ period: 'monthly', month: '0099-01' })).toBeNull();
  });

  it('uses calendar days for averages, including leap days and current periods', () => {
    const february = { from: '2028-02-01', to: '2028-02-29' };
    expect(reportDayCount(february, '2028-02-10')).toBe(10);
    expect(reportDayCount(february, '2028-03-01')).toBe(29);
    expect(reportDayCount(february, '2028-01-01')).toBe(29);
    expect(reportDayCount({ from: '2026-03-08', to: '2026-03-09' }, '2026-03-09')).toBe(2);
  });

  it('daily charts exclude neighboring dates and other currencies', () => {
    const points = reportTrend(
      [
        item('2026-02-28', 100),
        item('2026-03-01', 200),
        item('2026-03-03', 300),
        item('2026-03-01', 999, { currency: 'USD' }),
        item('2026-03-02', 450, { kind: 'income' }),
      ],
      'INR',
      { from: '2026-03-01', to: '2026-03-02' },
    );
    expect(points).toEqual([
      { from: '2026-03-01', to: '2026-03-01', unit: 'day', income: 0, expense: 200 },
      { from: '2026-03-02', to: '2026-03-02', unit: 'day', income: 450, expense: 0 },
    ]);
    expect(reportTrend([], 'INR', { from: '2026-03-01', to: '2026-03-01' })[0]?.expense).toBe(0);
  });

  it('monthly buckets clip partial months and large ranges keep all amounts', () => {
    const rows = [
      item('2026-01-14', 999),
      item('2026-01-15', 100),
      item('2026-04-02', 200),
      item('2026-04-03', 999),
    ];
    const points = reportTrend(rows, 'INR', { from: '2026-01-15', to: '2026-04-02' });
    expect(points).toHaveLength(4);
    expect(points[0]?.from).toBe('2026-01-15');
    expect(points[3]?.to).toBe('2026-04-02');
    expect(points.reduce((sum, point) => sum + point.expense, 0)).toBe(300);
    const large = reportTrend([item('2099-12-31', 500)], 'INR', {
      from: '2000-01-01',
      to: '2099-12-31',
    });
    expect(large.length).toBeLessThanOrEqual(24);
    expect(large.reduce((sum, point) => sum + point.expense, 0)).toBe(500);
    expect(reportTrend([], 'INR', { from: '2026-01-01', to: '2026-12-31' })).toHaveLength(12);
  });
});
