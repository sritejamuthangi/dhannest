'use client';

import { Wallet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ScreenPlaceholder } from '@/components/layout/screen-placeholder';

export function AccountsScreen() {
  const t = useTranslations('nav');
  return <ScreenPlaceholder title={t('accounts')} icon={<Wallet />} />;
}
