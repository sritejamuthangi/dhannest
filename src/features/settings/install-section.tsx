'use client';

import { Download, Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { installApp, useInstallState } from '@/components/pwa/install';
import { Button } from '@/components/ui/button';
import { useErrorToast } from '@/hooks/use-error-toast';
import { usePlatform, useStandalone } from '@/hooks/use-media';
import { SettingsRow, SettingsSection } from './settings-ui';

export function InstallSection() {
  const t = useTranslations('pwa');
  const id = useId();
  const state = useInstallState();
  const platform = usePlatform();
  const standalone = useStandalone();
  const showError = useErrorToast();
  const [busy, setBusy] = useState(false);
  const installed = standalone || state === 'installed';
  const canPrompt = state !== null && state !== 'installed';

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

  return (
    <SettingsSection id={id} title={t('installTitle')}>
      <SettingsRow
        label={installed ? t('installed') : t('installBody')}
        hint={
          installed || canPrompt ? undefined : platform === 'ios' ? t('iosHint') : t('menuHint')
        }
      >
        {installed ? (
          <Check className="size-5 text-positive" aria-hidden="true" />
        ) : canPrompt ? (
          <Button variant="gradient" size="sm" disabled={busy} onClick={() => void install()}>
            <Download />
            {t('install')}
          </Button>
        ) : null}
      </SettingsRow>
    </SettingsSection>
  );
}
