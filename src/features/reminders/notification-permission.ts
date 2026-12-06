'use client';

import { useSyncExternalStore } from 'react';

export type ReminderPermission = NotificationPermission | 'unsupported';

const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function readNotificationPermission(): ReminderPermission {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  let status: PermissionStatus | undefined;
  let disposed = false;
  if ('permissions' in navigator) {
    void navigator.permissions
      .query({ name: 'notifications' })
      .then((next) => {
        if (disposed) return;
        status = next;
        next.addEventListener('change', onChange);
      })
      .catch(() => {});
  }
  return () => {
    disposed = true;
    listeners.delete(onChange);
    status?.removeEventListener('change', onChange);
  };
}

/** Reactive `Notification.permission`; `default` during SSR. */
export function useNotificationPermission(): ReminderPermission {
  return useSyncExternalStore(subscribe, readNotificationPermission, () => 'default');
}

/** Must be called from a user gesture. Never throws. */
export async function requestNotificationPermission(): Promise<ReminderPermission> {
  if (!('Notification' in window)) return 'unsupported';
  try {
    const next = await Notification.requestPermission();
    emit();
    return next;
  } catch {
    return readNotificationPermission();
  }
}
