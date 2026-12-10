'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { isStandaloneDisplay } from '@/lib/platform';

/**
 * Old home-screen icons may still launch the landing page. Send only that page to the app;
 * About and Privacy must remain reachable from Settings, including offline.
 */
export function StandaloneRedirect() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!isStandaloneDisplay() || pathname !== '/') return;
    router.replace('/app');
  }, [pathname, router]);

  return null;
}
