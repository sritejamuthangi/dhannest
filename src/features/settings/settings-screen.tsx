'use client';

import { Settings } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function SettingsScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('settings')} icon={<Settings />} />;
}
