import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

export default async function LocaleNotFound() {
  const t = await getTranslations('notFound');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="text-6xl font-bold tracking-tight opacity-20">404</p>
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="opacity-70">{t('body')}</p>
      <Link href="/" className="rounded-full border px-5 py-2.5 font-medium">
        {t('home')}
      </Link>
    </main>
  );
}
