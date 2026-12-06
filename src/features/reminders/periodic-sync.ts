'use client';

/**
 * The best-effort periodic background sync registration and a preview notification. All of this
 * is optional: in-app reminders and the calendar file work without any of it, and nothing leaves
 * the device.
 */

import { readNotificationPermission } from './notification-permission';

const TAG = 'dhannest-reminders';
const MIN_INTERVAL_MS = 3 * 60 * 60 * 1000;

interface PeriodicSyncManagerLike {
  register(tag: string, options: { minInterval: number }): Promise<void>;
  unregister(tag: string): Promise<void>;
}

interface PeriodicSyncRegistration extends ServiceWorkerRegistration {
  periodicSync?: PeriodicSyncManagerLike;
}

async function getRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<undefined>((resolve) => {
      window.setTimeout(() => resolve(undefined), 5000);
    }),
  ]);
}

/**
 * Chrome/Android can wake the installed app a few times a day. The browser decides the real
 * frequency (often once a day), so this is a bonus on top of in-app reminders and calendar
 * alarms, never the only channel.
 */
export async function syncPeriodicReminders(enabled: boolean): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = (await getRegistration()) as PeriodicSyncRegistration | undefined;
    const periodicSync = registration?.periodicSync;
    if (!periodicSync) return;
    if (!enabled) {
      await periodicSync.unregister(TAG);
      return;
    }
    if (readNotificationPermission() !== 'granted') return;
    const status = await navigator.permissions.query({
      name: 'periodic-background-sync' as PermissionName,
    });
    if (status.state !== 'granted') return;
    await periodicSync.register(TAG, { minInterval: MIN_INTERVAL_MS });
  } catch {
    // Not installed, no permission, or the browser declined: keep the other reminder channels.
  }
}

/** Shows a system notification when allowed; returns false so the caller can fall back to a toast. */
export async function showReminderNotification(title: string, body: string): Promise<boolean> {
  if (readNotificationPermission() !== 'granted') return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) {
      await registration.showNotification(title, {
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: 'dhannest-reminder-test',
      });
      return true;
    }
    new Notification(title, { body, icon: '/icons/icon-192.png' });
    return true;
  } catch {
    return false;
  }
}
