'use client';

import { ArrowLeftRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function TransactionsScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('transactions')} icon={<ArrowLeftRight />} />;
}
