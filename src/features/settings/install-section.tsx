'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { InstallSteps } from '@/components/pwa/install-steps';
import { SettingsSection } from './settings-ui';

export function InstallSection() {
  const t = useTranslations('pwa');
  const id = useId();

  return (
    <SettingsSection id={id} title={t('installTitle')}>
      <div className="px-4 py-4">
        <InstallSteps />
      </div>
    </SettingsSection>
  );
}
