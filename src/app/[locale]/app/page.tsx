'use client';

import { useTranslations } from 'next-intl';

export default function DashboardPage() {
  const t = useTranslations('dashboard');
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-3xl font-semibold">{t('title')}</h1>
      <p className="mt-2 opacity-70">{t('noTransactionsBody')}</p>
    </main>
  );
}
