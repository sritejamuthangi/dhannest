'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useUiStore } from '@/lib/stores/ui';

/** Always within reach, above the phone tabs and clear of the device's safe area. */
export function QuickAddButton() {
  const t = useTranslations('nav');
  const openEntry = useUiStore((state) => state.openEntry);
  return (
    <Button
      variant="gradient"
      size="icon"
      className="fixed end-4 bottom-[calc(env(safe-area-inset-bottom)_+_5rem)] z-40 size-14 rounded-full shadow-float md:end-6 md:bottom-6 [&_svg]:size-7"
      aria-label={t('quickAdd')}
      data-tour="add"
      data-testid="quick-add"
      onClick={() => openEntry({})}
    >
      <Plus aria-hidden="true" />
    </Button>
  );
}
