'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { useAppData } from '@/components/providers/app-data';
import { useUiStore } from '@/lib/stores/ui';
import { readShareHash } from './share-link';

const ImportGroupSheet = dynamic(() =>
  import('./import-group-sheet').then((mod) => mod.ImportGroupSheet),
);

/**
 * Picks up `#group=…` share links on any app page. The payload leaves the address bar (and the
 * history entry) at once because it holds group data, and stays in memory until the preview
 * closes. It waits for onboarding and the guided tour, which defers itself while a link waits.
 */
export function SharedLinkOverlay() {
  const payload = useUiStore((state) => state.sharedLink);
  const openSharedLink = useUiStore((state) => state.openSharedLink);
  const close = useUiStore((state) => state.closeSharedLink);
  const tourOpen = useUiStore((state) => state.tourOpen);
  const { settings } = useAppData();

  useEffect(() => {
    function pickUp() {
      const found = readShareHash(window.location.hash);
      if (!found) return;
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
      openSharedLink(found);
    }
    pickUp();
    window.addEventListener('hashchange', pickUp);
    return () => window.removeEventListener('hashchange', pickUp);
  }, [openSharedLink]);

  if (!payload || !settings.onboardingCompleted || tourOpen) return null;
  return <ImportGroupSheet key={payload} payload={payload} onClose={close} />;
}
