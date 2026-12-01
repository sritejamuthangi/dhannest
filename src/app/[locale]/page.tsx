import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { SITE } from '@/config/site';

const FEATURES = [
  'offline',
  'private',
  'fastEntry',
  'splits',
  'budgets',
  'reports',
  'multilingual',
  'backup',
  'openSource',
] as const;

const HOW_STEPS = ['one', 'two', 'three'] as const;

const PRIVACY_POINTS = ['noAccount', 'noTracking', 'encryption', 'export'] as const;

const FAQ_ITEMS = ['free', 'where', 'offline', 'devices'] as const;

const section = 'mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16';
const card = 'rounded-3xl border border-border/70 bg-surface/60 p-5 backdrop-blur';

const CURRENT_YEAR = new Date().getFullYear();

/** Landing page: hero, features, how it works, privacy, FAQ, call to action, attribution. */
export default async function LandingPage() {
  const t = await getTranslations('landing');
  const footer = await getTranslations('footer');

  return (
    <main className="min-h-dvh pb-16">
      <section className="mx-auto flex min-h-[80dvh] w-full max-w-3xl flex-col justify-center gap-6 px-4 py-12 sm:px-6">
        <p className="inline-flex w-fit items-center rounded-full border border-border bg-surface/70 px-4 py-1.5 text-sm font-medium text-muted-foreground">
          {t('badge')}
        </p>
        <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
          {t('heroTitle')}
        </h1>
        <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {t('heroSubtitle')}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/app"
            className="inline-flex min-h-12 items-center rounded-2xl bg-[linear-gradient(135deg,var(--primary),var(--primary-2))] px-6 text-base font-semibold text-white shadow-[0_10px_24px_-10px_var(--primary)] transition hover:brightness-110"
          >
            {t('ctaPrimary')}
          </Link>
          <a
            href="#how"
            className="inline-flex min-h-12 items-center rounded-2xl border border-border bg-surface/70 px-6 text-base font-semibold transition-colors hover:bg-accent"
          >
            {t('ctaSecondary')}
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/60 px-3 py-1.5">
            {t('privacyPill')}
          </span>
          <span>{t('installHint')}</span>
        </div>
      </section>

      <section aria-labelledby="features-title" className={section}>
        <h2 id="features-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
          {t('featuresTitle')}
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">{t('featuresSubtitle')}</p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((key) => (
            <li key={key} className={card}>
              <h3 className="text-base font-semibold">{t(`features.${key}.title`)}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t(`features.${key}.body`)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section id="how" aria-labelledby="how-title" className={`${section} scroll-mt-8`}>
        <h2 id="how-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
          {t('howTitle')}
        </h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {HOW_STEPS.map((key, index) => (
            <li key={key} className={card}>
              <p className="text-sm font-semibold text-primary">{index + 1}</p>
              <h3 className="mt-1 text-base font-semibold">{t(`howSteps.${key}.title`)}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t(`howSteps.${key}.body`)}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="privacy-title" className={section}>
        <h2 id="privacy-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
          {t('privacyTitle')}
        </h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">{t('privacyBody')}</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {PRIVACY_POINTS.map((key) => (
            <li key={key} className={`${card} flex items-start gap-3`}>
              <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
              <span className="text-sm leading-relaxed">{t(`privacyPoints.${key}`)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="faq-title" className={section}>
        <h2 id="faq-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
          {t('faqTitle')}
        </h2>
        <div className="mt-8 grid gap-3">
          {FAQ_ITEMS.map((key) => (
            <details key={key} className={`${card} group`}>
              <summary className="cursor-pointer list-none text-base font-semibold [&::-webkit-details-marker]:hidden">
                {t(`faq.${key}.q`)}
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {t(`faq.${key}.a`)}
              </p>
            </details>
          ))}
        </div>
      </section>

      <section className={section}>
        <div className="rounded-3xl border border-border/70 bg-surface/60 p-8 text-center backdrop-blur">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('ctaTitle')}</h2>
          <p className="mt-2 text-muted-foreground">{t('ctaBody')}</p>
          <Link
            href="/app"
            className="mt-6 inline-flex min-h-12 items-center rounded-2xl bg-[linear-gradient(135deg,var(--primary),var(--primary-2))] px-6 text-base font-semibold text-white shadow-[0_10px_24px_-10px_var(--primary)] transition hover:brightness-110"
          >
            {t('ctaPrimary')}
          </Link>
        </div>
      </section>

      <footer className={`${section} pt-0`}>
        <div className="flex flex-col gap-3 border-t border-border/60 pt-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            {footer('rights', { year: CURRENT_YEAR, author: SITE.author })} ·{' '}
            {footer('madeOffline')}
          </p>
          <ul className="flex flex-wrap items-center gap-4">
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
            <li>
              <span>{footer('license')}</span>
            </li>
          </ul>
        </div>
      </footer>
    </main>
  );
}
