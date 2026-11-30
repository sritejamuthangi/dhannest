'use client';

import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallState = InstallPromptEvent | 'installed' | null;
let state: InstallState = null;
const listeners = new Set<() => void>();

function publish(next: InstallState) {
  state = next;
  for (const listener of listeners) listener();
}

/** Capture once at the root, before Settings is opened. Prompts are never persisted. */
export function captureInstallEvents(): () => void {
  const beforeInstall = (event: Event) => {
    if (!('prompt' in event) || typeof event.prompt !== 'function' || !('userChoice' in event)) {
      return;
    }
    event.preventDefault();
    publish(event as InstallPromptEvent);
  };
  const installed = () => publish('installed');
  window.addEventListener('beforeinstallprompt', beforeInstall);
  window.addEventListener('appinstalled', installed);
  return () => {
    window.removeEventListener('beforeinstallprompt', beforeInstall);
    window.removeEventListener('appinstalled', installed);
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
}

/** Must be called directly from a user gesture. A browser prompt can only be used once. */
export async function installApp(): Promise<void> {
  const prompt = state;
  if (!prompt || prompt === 'installed') return;
  publish(null);
  await prompt.prompt();
  await prompt.userChoice;
}
