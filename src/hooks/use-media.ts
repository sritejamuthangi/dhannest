'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { detectPlatform, isStandaloneDisplay, type Platform } from '@/lib/platform';

export function useMediaQuery(query: string, serverValue = false): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** navigator.onLine with live updates (true during SSR). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

const noopSubscribe = () => () => {};

export function usePlatform(): Platform {
  return useSyncExternalStore(
    noopSubscribe,
    () => detectPlatform(),
    () => 'desktop' as Platform,
  );
}

export function useStandalone(): boolean {
  return useSyncExternalStore(noopSubscribe, isStandaloneDisplay, () => false);
}

/** True after hydration (client only). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
