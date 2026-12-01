'use client';

import { Copy, ExternalLink, MessageSquare } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { APP_VERSION } from '@/config/app';
import { SITE } from '@/config/site';
import { detectPlatform, isStandaloneDisplay } from '@/lib/platform';

/** Best-effort human browser name (never the full UA in the composed text). */
function browserName(userAgent: string): string {
  if (/edg\//i.test(userAgent)) return 'Edge';
  if (/opr\/|opera/i.test(userAgent)) return 'Opera';
  if (/firefox/i.test(userAgent)) return 'Firefox';
  if (/chrome|chromium/i.test(userAgent) && !/edg\//i.test(userAgent)) return 'Chrome';
  if (/safari/i.test(userAgent)) return 'Safari';
  if (/msie|trident/i.test(userAgent)) return 'Internet Explorer';
  return 'Browser';
}

/**
 * Feedback dialog: honest note about what's shared, direct contact links and a copy action that
 * produces the feedback template with version/language/browser/platform only — never financial
 * data.
 */
export function FeedbackDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('feedback');
  const tToasts = useTranslations('toasts');
  const locale = useLocale();
  const [busy, setBusy] = useState(false);

  async function copyFeedback() {
    setBusy(true);
    try {
      const template = t.raw('template') as string;
      const nav = typeof navigator === 'undefined' ? undefined : navigator;
      const text = template
        .replaceAll('{version}', APP_VERSION)
        .replaceAll('{locale}', locale)
        .replaceAll('{browser}', browserName(nav?.userAgent ?? ''))
        .replaceAll('{platform}', detectPlatform(nav))
        .replaceAll('{standalone}', isStandaloneDisplay() ? 'yes' : 'no');
      await navigator.clipboard.writeText(text);
      toast.success(t('copied'));
    } catch {
      toast.error(tToasts('copyFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={t('title')} description={t('body')}>
        <div className="grid gap-4">
          <p className="flex items-start gap-2 rounded-2xl border border-border/70 bg-surface/50 px-3 py-2.5 text-xs text-muted-foreground">
            <MessageSquare className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t('privacy')}
          </p>
          <Button
            variant="gradient"
            className="w-full"
            disabled={busy}
            onClick={() => void copyFeedback()}
          >
            <Copy />
            {t('copy')}
          </Button>
          <ul className="grid gap-2">
            <li>
              <a
                href={SITE.linkedin}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border/70 bg-surface/50 px-4 text-sm font-medium transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
              >
                {t('linkedin')}
                <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
              </a>
            </li>
            <li>
              <a
                href={SITE.github}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-border/70 bg-surface/50 px-4 text-sm font-medium transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
              >
                {t('github')}
                <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
              </a>
            </li>
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
