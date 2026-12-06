'use client';

import { ExternalLink, FlaskConical, Info, Route, Shield } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { todayIsoDate } from '@/core/domain';
import { GitHubIcon } from '@/components/brand';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { APP_VERSION } from '@/config/app';
import { SITE } from '@/config/site';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { Link } from '@/i18n/navigation';
import { useUiStore } from '@/lib/stores/ui';
import { SettingsRow, SettingsSection } from './settings-ui';

export function SampleDataSection() {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const tSample = useTranslations('sample');
  const services = useServices();
  const showError = useErrorToast();
  const { settings } = useAppData();
  const sectionId = useId();
  const hasSample = useLiveQuery((svc) => svc.sampleData.has(), []);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function add() {
    setBusy(true);
    try {
      await services.sampleData.load({
        translate: tSample,
        currency: settings.primaryCurrency,
        today: todayIsoDate(),
      });
      toast.success(t('sampleDataAdded'));
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await services.sampleData.remove();
      toast.success(t('sampleDataRemoved'));
      setConfirmOpen(false);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsSection id={sectionId} title={t('sampleData')}>
      <SettingsRow label={t('sampleData')} hint={t('sampleDataHint')}>
        {hasSample === undefined ? null : hasSample ? (
          <Button
            variant="destructive-soft"
            size="sm"
            disabled={busy}
            onClick={() => setConfirmOpen(true)}
          >
            {t('removeSampleData')}
          </Button>
        ) : (
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void add()}>
            <FlaskConical />
            {t('addSampleData')}
          </Button>
        )}
      </SettingsRow>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('removeSampleDataTitle')}
        description={t('removeSampleDataBody')}
        confirmLabel={tCommon('delete')}
        destructive
        busy={busy}
        onConfirm={remove}
      />
    </SettingsSection>
  );
}

export function AboutSection() {
  const t = useTranslations('settings');
  const tCommon = useTranslations('common');
  const tNav = useTranslations('nav');
  const tTour = useTranslations('tour');
  const startTour = useUiStore((state) => state.startTour);
  const sectionId = useId();
  const linkClass =
    'flex min-h-11 items-center gap-3 px-4 py-3 text-[15px] font-medium transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground';
  return (
    <SettingsSection id={sectionId} title={t('sections.about')}>
      <SettingsRow label={SITE.name} hint={tCommon('tagline')}>
        <span className="tabular text-sm text-muted-foreground" dir="ltr">
          {tCommon('version', { version: APP_VERSION })}
        </span>
      </SettingsRow>
      <SettingsRow label={tTour('replay')} hint={tTour('replayHint')}>
        <Button variant="secondary" size="sm" onClick={startTour}>
          <Route />
          {tTour('replay')}
        </Button>
      </SettingsRow>
      <Link href="/about" className={linkClass}>
        <Info aria-hidden="true" />
        <span className="flex-1">{tNav('about')}</span>
      </Link>
      <Link href="/privacy" className={linkClass}>
        <Shield aria-hidden="true" />
        <span className="flex-1">{tNav('privacy')}</span>
      </Link>
      <a href={SITE.github} target="_blank" rel="noopener noreferrer" className={linkClass}>
        <GitHubIcon aria-hidden="true" />
        <span className="flex-1">{t('sourceCode')}</span>
        <ExternalLink aria-hidden="true" className="!size-4" />
      </a>
    </SettingsSection>
  );
}
