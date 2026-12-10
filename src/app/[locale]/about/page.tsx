import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { SITE } from '@/config/site';

/** About page: who builds DhanNest, why it exists, open-source and contact info. */
export default async function AboutPage() {
  const t = await getTranslations('about');
  const footer = await getTranslations('footer');
  const common = await getTranslations('common');

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <section className="rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('lead')}</p>
      </section>

      <section className="mt-8 rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur">
        <h2 className="text-xl font-semibold">{t('whyTitle')}</h2>
        <p className="mt-1.5 text-muted-foreground">{t('whyBody')}</p>
      </section>

      <section className="mt-8 rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur">
        <h2 className="text-xl font-semibold">{t('builtTitle')}</h2>
        <p className="mt-1.5 text-muted-foreground">{t('builtBody', { author: SITE.author })}</p>
      </section>

      <section className="mt-8 rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur">
        <h2 className="text-xl font-semibold">{t('openSourceTitle')}</h2>
        <p className="mt-1.5 text-muted-foreground">{t('openSourceBody')}</p>
      </section>

      <section className="mt-8 rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur">
        <h2 className="text-xl font-semibold">{t('contactTitle')}</h2>
        <p className="mt-1.5 text-muted-foreground">{t('contactBody')}</p>
        <ul className="mt-4 grid gap-2">
          <li>
            <a
              href={SITE.linkedin}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline"
            >
              {footer('linkedin')}
            </a>
          </li>
          <li>
            <a
              href={SITE.github}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline"
            >
              {footer('github')}
            </a>
          </li>
        </ul>
      </section>

      <div className="mt-8 flex gap-2">
        <Link
          href="/app"
          className="inline-flex min-h-12 items-center rounded-2xl border border-border bg-surface/70 px-6 text-base font-semibold transition-colors hover:bg-accent"
        >
          {common('openApp')}
        </Link>
      </div>
    </main>
  );
}
