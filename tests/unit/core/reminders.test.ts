import { describe, expect, it } from 'vitest';
import {
  buildReminderCalendar,
  DEFAULT_REMINDER_TIMES,
  dueReminderSlot,
  isReminderTime,
  nextReminderAt,
  orderedReminderSlots,
  parseReminderTime,
  reminderKey,
  type ReminderTimes,
} from '@/core/services/reminders';

const at = (hours: number, minutes = 0) => new Date(2026, 11, 6, hours, minutes, 0, 0);

describe('reminder times', () => {
  it('accepts 24-hour HH:mm values only', () => {
    expect(isReminderTime('08:00')).toBe(true);
    expect(isReminderTime('00:00')).toBe(true);
    expect(isReminderTime('23:59')).toBe(true);
    expect(isReminderTime('24:00')).toBe(false);
    expect(isReminderTime('8:00')).toBe(false);
    expect(isReminderTime('08:60')).toBe(false);
    expect(isReminderTime('')).toBe(false);
    expect(parseReminderTime('13:05')).toBe(785);
    expect(parseReminderTime('nope')).toBeNull();
  });

  it('orders slots by time and keeps declaration order for ties', () => {
    const times: ReminderTimes = { morning: '20:00', afternoon: '08:00', night: '08:00' };
    expect(orderedReminderSlots(times).map((entry) => entry.slot)).toEqual([
      'afternoon',
      'night',
      'morning',
    ]);
  });

  it('falls back to defaults for invalid stored values', () => {
    const times: ReminderTimes = { morning: 'bad', afternoon: '', night: '25:00' };
    expect(orderedReminderSlots(times).map((entry) => entry.slot)).toEqual([
      'morning',
      'afternoon',
      'night',
    ]);
  });
});

describe('dueReminderSlot', () => {
  it('is null before the first reminder', () => {
    expect(dueReminderSlot(at(6, 30), DEFAULT_REMINDER_TIMES)).toBeNull();
  });

  it('returns the slot that just started', () => {
    expect(dueReminderSlot(at(8, 0), DEFAULT_REMINDER_TIMES)).toBe('morning');
    expect(dueReminderSlot(at(12, 59), DEFAULT_REMINDER_TIMES)).toBe('morning');
    expect(dueReminderSlot(at(13, 0), DEFAULT_REMINDER_TIMES)).toBe('afternoon');
    expect(dueReminderSlot(at(20, 30), DEFAULT_REMINDER_TIMES)).toBe('night');
    expect(dueReminderSlot(at(23, 59), DEFAULT_REMINDER_TIMES)).toBe('night');
  });

  it('follows a custom order', () => {
    const times: ReminderTimes = { morning: '20:00', afternoon: '08:00', night: '13:00' };
    expect(dueReminderSlot(at(9, 0), times)).toBe('afternoon');
    expect(dueReminderSlot(at(14, 0), times)).toBe('night');
    expect(dueReminderSlot(at(21, 0), times)).toBe('morning');
  });
});

describe('reminder keys and the next slot', () => {
  it('builds a local day key', () => {
    expect(reminderKey(at(9, 5), 'morning')).toBe('2026-12-06:morning');
  });

  it('finds the next slot today', () => {
    expect(nextReminderAt(at(9, 0), DEFAULT_REMINDER_TIMES)).toEqual(at(13, 0));
    expect(nextReminderAt(at(19, 0), DEFAULT_REMINDER_TIMES)).toEqual(at(20, 30));
  });

  it('wraps to tomorrow after the last slot', () => {
    const next = nextReminderAt(at(22, 0), DEFAULT_REMINDER_TIMES);
    expect(next.getDate()).toBe(7);
    expect(next.getHours()).toBe(8);
    expect(next.getMinutes()).toBe(0);
  });
});

describe('buildReminderCalendar', () => {
  const copy = {
    calendarName: 'DhanNest reminders',
    events: {
      morning: { title: 'Good morning', description: 'Log yesterday; comma, semicolon; done' },
      afternoon: { title: 'Afternoon check-in', description: 'Log today' },
      night: { title: 'Nightly wrap-up', description: 'Close the day' },
    },
  };

  it('writes one daily event with an alarm per slot', () => {
    const ics = buildReminderCalendar(at(9, 0), DEFAULT_REMINDER_TIMES, copy);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(3);
    expect(ics.match(/RRULE:FREQ=DAILY/g)).toHaveLength(3);
    expect(ics).toContain('DTSTART:20261206T080000');
    expect(ics).toContain('DTSTART:20261206T130000');
    expect(ics).toContain('DTSTART:20261206T203000');
    expect(ics).toContain('UID:dhannest-reminder-morning');
    expect(ics).toContain('SUMMARY:Good morning');
  });

  it('escapes text and uses a UTC timestamp', () => {
    const ics = buildReminderCalendar(at(9, 5), DEFAULT_REMINDER_TIMES, copy);
    expect(ics).toContain('DESCRIPTION:Log yesterday\\; comma\\, semicolon\\; done');
    expect(ics).toContain('DTSTAMP:20261206T');
    expect(ics).toContain('Z\r\n');
  });
});
