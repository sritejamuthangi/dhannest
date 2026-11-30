'use client';

import { useEffect, useState, type DependencyList } from 'react';
import { getServices, type AppServices } from '@/lib/services';

/** The app's services (browser only; used inside the client-rendered app shell). */
export function useServices(): AppServices {
  return getServices();
}

/**
 * Subscribes to a reactive query through the LiveQueryPort. Re-runs whenever data it read
 * changes — including changes made in other tabs. Returns undefined until the first result.
 */
export function useLiveQuery<T>(
  query: (services: AppServices) => Promise<T>,
  deps: DependencyList,
): T | undefined {
  const [result, setResult] = useState<{ deps: DependencyList; value: T } | undefined>(undefined);

  useEffect(() => {
    const services = getServices();
    const snapshot = deps;
    return services.live.observe(
      () => query(services),
      (value) => setResult({ deps: snapshot, value }),
      (error) => console.error('Live query failed', error),
    );
    // The caller controls re-subscription through `deps`, like useEffect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return result?.value;
}
