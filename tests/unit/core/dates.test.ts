import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  diffInDays,
  isIsoDate,
  monthEnd,
  monthGrid,
  monthRange,
  startOfWeek,
  todayIsoDate,
} from '@/core/domain/dates';
import { stableId } from '@/core/domain/stable-id';
import { isUuid } from '@/core/domain/ids';

describe('calendar dates', () => {
  it('validates real dates only', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('26-1-1')).toBe(false);
  });

  it('adds days and months with month-end clamping', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 2, 31)).toBe('2026-03-31');
    expect(addMonths('2026-03-15', -3)).toBe('2025-12-15');
    expect(monthEnd('2028-02')).toBe('2028-02-29');
    expect(diffInDays('2026-01-01', '2026-03-01')).toBe(59);
  });

  it('builds month ranges and calendar grids with a configurable week start', () => {
    expect(monthRange('2025-11', '2026-02')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(startOfWeek('2026-03-15', 1)).toBe('2026-03-09'); // Sunday → Monday start
    expect(startOfWeek('2026-03-15', 0)).toBe('2026-03-15');
    const grid = monthGrid('2026-03', 1);
    expect(grid[0]?.[0]).toBe('2026-02-23');
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid.flat()).toContain('2026-03-31');
  });

  it('uses the local calendar day for today', () => {
    expect(todayIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('stable ids', () => {
  it('are deterministic, distinct and valid UUIDs (v8)', () => {
    const a = stableId('dhannest:category:default:food');
    expect(a).toBe(stableId('dhannest:category:default:food'));
    expect(a).not.toBe(stableId('dhannest:category:default:transport'));
    expect(isUuid(a)).toBe(true);
    expect(a[14]).toBe('8');
  });
});
