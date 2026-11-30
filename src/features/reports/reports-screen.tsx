'use client';

import { ChartPie } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function ReportsScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('reports')} icon={<ChartPie />} />;
}
