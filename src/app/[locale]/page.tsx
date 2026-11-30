import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function LandingPage() {
  const t = await getTranslations('landing');
  const common = await getTranslations('common');
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 p-8">
      <p className="text-sm font-medium opacity-70">{t('badge')}</p>
      <h1 className="text-4xl font-semibold tracking-tight">{t('heroTitle')}</h1>
      <p className="text-lg opacity-80">{t('heroSubtitle')}</p>
      <Link
        href="/app"
        className="w-fit rounded-full bg-black px-5 py-3 text-white dark:bg-white dark:text-black"
      >
        {common('openApp')}
      </Link>
    </main>
  );
}
