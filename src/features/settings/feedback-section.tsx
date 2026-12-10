'use client';

import { MessageSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FeedbackDialog } from '@/features/feedback/feedback-dialog';
import { SettingsRow, SettingsSection } from './settings-ui';

/** Feedback lives in Settings so the floating action can focus on adding expenses. */
export function FeedbackSection() {
  const t = useTranslations('settings');
  const tFeedback = useTranslations('feedback');
  const sectionId = useId();
  const [open, setOpen] = useState(false);

  return (
    <SettingsSection id={sectionId} title={t('sections.feedback')}>
      <SettingsRow label={tFeedback('title')} hint={tFeedback('privacy')}>
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          <MessageSquare aria-hidden="true" />
          {tFeedback('button')}
        </Button>
      </SettingsRow>
      <FeedbackDialog open={open} onOpenChange={setOpen} />
    </SettingsSection>
  );
}
