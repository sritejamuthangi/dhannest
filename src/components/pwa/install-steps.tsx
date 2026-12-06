'use client';

import { Check, Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useErrorToast } from '@/hooks/use-error-toast';
import { usePlatform, useStandalone } from '@/hooks/use-media';
import { cn } from '@/lib/utils';
import { installApp, useInstallState } from './install';

/**
 * Platform-specific home-screen instructions, with the browser's install prompt when it is
 * available. Used by first-run setup and Settings, so the steps can never drift apart.
 */
export function InstallSteps({ className }: { className?: string }) {
  const t = useTranslations('pwa');
  const platform = usePlatform();
  const standalone = useStandalone();
  const state = useInstallState();
  const showError = useErrorToast();
  const [busy, setBusy] = useState(false);
  const installed = standalone || state === 'installed';
  const canPrompt = state !== null && state !== 'installed';
  const steps =
    platform === 'android'
      ? [t('installAndroid1'), t('installAndroid2'), t('installAndroid3')]
      : platform === 'ios'
        ? [t('installIos1'), t('installIos2'), t('installIos3')]
        : [t('installDesktop1'), t('installDesktop2'), t('installDesktop3')];

  async function install() {
    setBusy(true);
    try {
      await installApp();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  if (installed) {
    return (
      <p className={cn('flex items-center gap-2 text-sm font-medium text-positive', className)}>
        <Check className="size-5 shrink-0" aria-hidden="true" />
        {t('installed')}
      </p>
    );
  }

  return (
    <div className={cn('grid gap-4', className)}>
      <ol className="grid gap-2.5">
        {steps.map((step, index) => (
          <li key={step} className="flex items-start gap-3 text-sm">
            <span
              aria-hidden="true"
              className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary"
            >
              {index + 1}
            </span>
            <span className="min-w-0 pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      {canPrompt ? (
        <Button
          variant="gradient"
          className="min-h-11"
          disabled={busy}
          onClick={() => void install()}
        >
          <Download />
          {t('install')}
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">{t('installLater')}</p>
    </div>
  );
}
