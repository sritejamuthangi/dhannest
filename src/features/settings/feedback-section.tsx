'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { useAppData } from '@/components/providers/app-data';
import { Switch } from '@/components/ui/controls';
import { useServices } from '@/hooks/use-live-query';
import { SettingsRow, SettingsSection } from './settings-ui';

/** Feedback preferences: show or hide the floating feedback button. */
export function FeedbackSection() {
  const t = useTranslations('settings');
  const tFeedback = useTranslations('feedback');
  const services = useServices();
  const { settings } = useAppData();
  const sectionId = useId();
  const switchId = `${sectionId}-feedback`;

  return (
    <SettingsSection id={sectionId} title={t('sections.feedback')}>
      <SettingsRow label={tFeedback('button')} hint={tFeedback('privacy')} htmlFor={switchId}>
        <Switch
          id={switchId}
          checked={settings.showFeedbackButton}
          onCheckedChange={(checked) =>
            void services.settings.update({ showFeedbackButton: checked })
          }
          aria-label={tFeedback('button')}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
