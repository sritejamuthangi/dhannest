'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { useAppData } from '@/components/providers/app-data';
import { useUiStore } from '@/lib/stores/ui';
import { readShareHash } from './share-link';

const ImportGroupSheet = dynamic(() =>
  import('./import-group-sheet').then((mod) => mod.ImportGroupSheet),
);
const JoinGroupSheet = dynamic(() =>
  import('./join-group-sheet').then((mod) => mod.JoinGroupSheet),
);

/**
 * Picks up `#group=…` share links and `#join=…` invites on any app page. The fragment leaves the
 * address bar (and the history entry) at once because it can hold group data, and stays in memory
 * until the sheet closes. It waits for onboarding; the guided tour waits for it.
 */
export function SharedLinkOverlay() {
  const link = useUiStore((state) => state.sharedLink);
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

  if (!link || !settings.onboardingCompleted || tourOpen) return null;
  return link.kind === 'invite' ? (
    <JoinGroupSheet key={link.payload} token={link.payload} onClose={close} />
  ) : (
    <ImportGroupSheet key={link.payload} payload={link.payload} onClose={close} />
  );
}
