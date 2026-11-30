'use client';

import { LayoutDashboard } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function DashboardScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('home')} icon={<LayoutDashboard />} />;
}
