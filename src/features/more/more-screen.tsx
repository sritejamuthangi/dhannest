'use client';

import { ChevronRight, Info, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/layout/page-header';
import { MORE_ITEMS } from '@/components/layout/nav';
import { LanguageMenu, ThemeMenu } from '@/components/layout/preference-menus';
import { Card } from '@/components/ui/card';
import { useServices } from '@/hooks/use-live-query';
import { Link } from '@/i18n/navigation';

const rowClass =
  'flex min-h-14 items-center gap-3 px-4 text-[15px] font-medium transition-colors hover:bg-accent/60 focus-visible:bg-accent focus-visible:outline-none';

/** Phone "More" tab: secondary destinations in an iOS grouped list. */
export function MoreScreen() {
  const t = useTranslations('nav');
  const services = useServices();
  return (
    <>
      <PageHeader
        title={t('more')}
        actions={
          <>
            <LanguageMenu
              compact
              onChange={(locale) => void services.settings.update({ locale })}
            />
            <ThemeMenu onChange={(theme) => void services.settings.update({ theme })} />
          </>
        }
      />
      <Card className="overflow-hidden">
        <ul className="divide-y divide-border/70">
          {MORE_ITEMS.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className={rowClass} data-tour={`more-${item.key}`}>
                <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
                  <item.icon className="size-5" aria-hidden="true" />
                </span>
                <span className="flex-1">{t(item.key)}</span>
                <ChevronRight
                  className="size-4 text-muted-foreground rtl:rotate-180"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="mt-4 overflow-hidden">
        <ul className="divide-y divide-border/70">
          <li>
            <Link href="/about" className={rowClass}>
              <span className="grid size-9 place-items-center rounded-xl bg-muted text-muted-foreground">
                <Info className="size-5" aria-hidden="true" />
              </span>
              <span className="flex-1">{t('about')}</span>
              <ChevronRight
                className="size-4 text-muted-foreground rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
          </li>
          <li>
            <Link href="/privacy" className={rowClass}>
              <span className="grid size-9 place-items-center rounded-xl bg-muted text-muted-foreground">
                <ShieldCheck className="size-5" aria-hidden="true" />
              </span>
              <span className="flex-1">{t('privacy')}</span>
              <ChevronRight
                className="size-4 text-muted-foreground rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
          </li>
        </ul>
      </Card>
    </>
  );
}
