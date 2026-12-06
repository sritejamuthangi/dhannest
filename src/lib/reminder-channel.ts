import type { ReminderSlot, ReminderTimes } from '@/core/services/reminders';

/**
 * The small hand-off between the app and the service worker. The page mirrors the current
 * reminder settings into the Cache API (no network, no financial data) so a background wake-up
 * can show the right localized notification. Both sides also share one "last notified" key so a
 * slot is never announced twice.
 */
export interface ReminderChannelConfig {
  enabled: boolean;
  times: ReminderTimes;
  locale: string;
  /** Locale-prefixed app home, e.g. `/en/app`. */
  url: string;
  labels: Record<ReminderSlot, { title: string; body: string }>;
}

export interface ReminderChannelState {
  /** `YYYY-MM-DD:slot`, or null when nothing was announced yet. */
  lastNotified: string | null;
}

export const REMINDER_NOTIFICATION_TAG = 'dhannest-reminder';

const CACHE_NAME = 'dhannest-reminders-v1';
const CONFIG_URL = '/__dhannest/reminders.json';
const STATE_URL = '/__dhannest/reminders-state.json';

async function readJson<T>(url: string): Promise<T | null> {
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(url);
    return response ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

async function writeJson(url: string, value: unknown): Promise<void> {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(
      url,
      new Response(JSON.stringify(value), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  } catch {
    /* Cache API unavailable (private mode): in-app reminders still work. */
  }
}

export function readReminderConfig(): Promise<ReminderChannelConfig | null> {
  return readJson<ReminderChannelConfig>(CONFIG_URL);
}

export function writeReminderConfig(config: ReminderChannelConfig): Promise<void> {
  return writeJson(CONFIG_URL, config);
}

export async function readReminderState(): Promise<ReminderChannelState> {
  return (await readJson<ReminderChannelState>(STATE_URL)) ?? { lastNotified: null };
}

export function writeReminderState(state: ReminderChannelState): Promise<void> {
  return writeJson(STATE_URL, state);
}
