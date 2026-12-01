'use client';

import { MessageSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useSettings } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { FeedbackDialog } from './feedback-dialog';

/**
 * Floating feedback button. Hidden when the user turns it off in Settings
 * (`settings.showFeedbackButton`). Opens a dialog with contact links and a privacy-preserving
 * copy action — only app version and browser info are shared, never financial data.
 */
export function FeedbackButton() {
  const t = useTranslations('feedback');
  const showFeedbackButton = useSettings().showFeedbackButton;
  const [open, setOpen] = useState(false);

  if (!showFeedbackButton) return null;

  return (
    <>
      <Button
        variant="gradient"
        className="fixed end-4 bottom-[calc(env(safe-area-inset-bottom)_+_5.5rem)] z-40 rounded-full md:bottom-6"
        aria-label={t('button')}
        onClick={() => setOpen(true)}
      >
        <MessageSquare />
        <span className="hidden sm:inline">{t('button')}</span>
      </Button>
      <FeedbackDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
