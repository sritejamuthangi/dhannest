'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { isStandaloneDisplay } from '@/lib/platform';

/**
 * An installed app must never open the marketing pages, even when it was launched through an
 * old bookmark or a home-screen icon created before `start_url` pointed at the app. Runs only
 * in standalone display mode and only outside `/app`.
 */
export function StandaloneRedirect() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!isStandaloneDisplay()) return;
    if (pathname === '/app' || pathname.startsWith('/app/')) return;
    router.replace('/app');
  }, [pathname, router]);

  return null;
}
