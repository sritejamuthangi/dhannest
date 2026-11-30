'use client';

import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function PeopleScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('people')} icon={<Users />} />;
}
