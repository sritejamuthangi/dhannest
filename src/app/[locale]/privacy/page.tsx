import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { SITE } from '@/config/site';

const PRIVACY_SECTIONS = ['data', 'network', 'drive', 'feedback', 'deletion', 'contact'] as const;

/** Privacy policy page: what data DhanNest stores, network use, Drive, feedback, deletion, contact. */
export default async function PrivacyPage() {
  const t = await getTranslations('privacy');
  const footer = await getTranslations('footer');
  const common = await getTranslations('common');

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <section className="rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('title')}</h1>
        <p className="mt-1 text-xs text-muted-foreground">{t('updated', { date: '2026' })}</p>
        <p className="mt-2 text-muted-foreground">{t('summary')}</p>
      </section>

      {PRIVACY_SECTIONS.map((key) => (
        <section
          key={key}
          className="mt-6 rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur"
        >
          <h2 className="text-lg font-semibold">{t(`sections.${key}.title`)}</h2>
          <p className="mt-1.5 text-muted-foreground">{t(`sections.${key}.body`)}</p>
        </section>
      ))}

      <div className="mt-8 flex gap-2">
        <Link
          href="/app"
          className="inline-flex min-h-12 items-center rounded-2xl border border-border bg-surface/70 px-6 text-base font-semibold transition-colors hover:bg-accent"
        >
          {common('openApp')}
        </Link>
      </div>

      <footer className="mt-8 border-t border-border/60 pt-8 text-sm text-muted-foreground">
        <p>
          {footer('rights', { year: '2026', author: SITE.author })} · {footer('madeOffline')}
        </p>
        <ul className="mt-2 flex gap-4">
          <li>
            <a
              href={SITE.github}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center underline-offset-4 hover:text-foreground hover:underline"
            >
              {footer('sourceCode')}
            </a>
          </li>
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
        </ul>
      </footer>
    </main>
  );
}
