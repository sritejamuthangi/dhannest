'use client';

import dynamic from 'next/dynamic';
import { useUiStore } from '@/lib/stores/ui';

const SharedRecordSheet = dynamic(() =>
  import('./shared-record-sheet').then((mod) => mod.SharedRecordSheet),
);

export function SharedRecordOverlay() {
  const target = useUiStore((state) => state.sharedRecord);
  const close = useUiStore((state) => state.closeSharedRecord);
  return target ? (
    <SharedRecordSheet
      key={`${target.kind}-${target.id}-${target.view ?? 'detail'}`}
      target={target}
      onClose={close}
    />
  ) : null;
}
