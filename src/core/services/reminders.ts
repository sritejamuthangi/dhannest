/**
 * Reminder schedule and calendar export (pure, no DOM).
 *
 * Reminders are three daily nudges (morning, afternoon, night). Times are local wall-clock
 * `HH:mm` strings, so they follow the device's timezone without storing one. The calendar file
 * uses floating local times for the same reason.
 */

export const REMINDER_SLOTS = ['morning', 'afternoon', 'night'] as const;
export type ReminderSlot = (typeof REMINDER_SLOTS)[number];
export type ReminderTimes = Record<ReminderSlot, string>;

export const DEFAULT_REMINDER_TIMES: ReminderTimes = {
  morning: '08:00',
  afternoon: '13:00',
  night: '20:30',
};

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isReminderTime(value: string): boolean {
  return TIME_PATTERN.test(value);
}

/** Minutes after local midnight, or null for an invalid `HH:mm` string. */
export function parseReminderTime(value: string): number | null {
  const match = TIME_PATTERN.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export interface OrderedReminderSlot {
  slot: ReminderSlot;
  /** Minutes after local midnight. */
  minutes: number;
  /** Declaration order, used as a stable tie-breaker. */
  index: number;
}

/** Slots sorted by their configured time. Invalid values fall back to the defaults. */
export function orderedReminderSlots(times: ReminderTimes): OrderedReminderSlot[] {
  return REMINDER_SLOTS.map((slot, index) => ({
    slot,
    minutes: parseReminderTime(times[slot]) ?? parseReminderTime(DEFAULT_REMINDER_TIMES[slot]) ?? 0,
    index,
  })).sort((a, b) => a.minutes - b.minutes || a.index - b.index);
}

/**
 * The slot that is currently active: the latest one whose start time has passed. Opening the app
 * at 22:00 shows the night reminder even if morning and afternoon were missed; opening it at
 * 06:00 before the first slot shows nothing.
 */
export function dueReminderSlot(now: Date, times: ReminderTimes): ReminderSlot | null {
  const minutes = now.getHours() * 60 + now.getMinutes();
  let due: ReminderSlot | null = null;
  for (const entry of orderedReminderSlots(times)) {
    if (entry.minutes <= minutes) due = entry.slot;
  }
  return due;
}

/** Stable local key for "already shown today", e.g. `2026-12-06:morning`. */
export function reminderKey(now: Date, slot: ReminderSlot): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}:${slot}`;
}

/** The next time a slot starts (today, or the first slot tomorrow). */
export function nextReminderAt(now: Date, times: ReminderTimes): Date {
  const ordered = orderedReminderSlots(times);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const next = ordered.find((entry) => entry.minutes > minutes);
  const chosen = next ?? ordered[0];
  const target = new Date(now);
  target.setSeconds(0, 0);
  if (!chosen) return target;
  if (!next) target.setDate(target.getDate() + 1);
  target.setHours(Math.floor(chosen.minutes / 60), chosen.minutes % 60, 0, 0);
  return target;
}

/* ------------------------------------------------------------ calendar export */

export interface ReminderCalendarCopy {
  calendarName: string;
  events: Record<ReminderSlot, { title: string; description: string }>;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** UTC timestamp for DTSTAMP (`20261206T101500Z`). */
function utcStamp(now: Date): string {
  return `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(
    now.getUTCHours(),
  )}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
}

/** Floating local timestamp (`20261206T080000`), interpreted in the device's timezone. */
function localStamp(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}00`;
}

/**
 * A daily recurring event per reminder, each with a display alarm at its start. Importing the
 * file into a calendar gives exact alarms even when DhanNest is closed (the iPhone case), and
 * works in every calendar app without a server.
 */
export function buildReminderCalendar(
  now: Date,
  times: ReminderTimes,
  copy: ReminderCalendarCopy,
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DhanNest//Reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(copy.calendarName)}`,
  ];

  for (const slot of REMINDER_SLOTS) {
    const minutes =
      parseReminderTime(times[slot]) ?? parseReminderTime(DEFAULT_REMINDER_TIMES[slot]) ?? 0;
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      Math.floor(minutes / 60),
      minutes % 60,
      0,
      0,
    );
    const end = new Date(start.getTime() + 15 * 60 * 1000);
    const event = copy.events[slot];
    lines.push(
      'BEGIN:VEVENT',
      `UID:dhannest-reminder-${slot}`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART:${localStamp(start)}`,
      `DTEND:${localStamp(end)}`,
      'RRULE:FREQ=DAILY',
      `SUMMARY:${escapeIcsText(event.title)}`,
      `DESCRIPTION:${escapeIcsText(event.description)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'TRIGGER:PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(event.title)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
