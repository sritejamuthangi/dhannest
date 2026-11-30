'use client';

import { Target } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function BudgetsScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('budgets')} icon={<Target />} />;
}
