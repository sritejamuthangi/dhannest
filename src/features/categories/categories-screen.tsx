'use client';

import { Tags } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function CategoriesScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('categories')} icon={<Tags />} />;
}
