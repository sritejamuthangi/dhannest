'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { SettingsRow, SettingsSection } from '@/features/settings/settings-ui';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useServices } from '@/hooks/use-live-query';
import { defaultSettings } from '@/core/services';

/**
 * Settings > Danger zone: typed confirmation for the irreversible "clear all data" action, app
 * preference reset and permanent purge of soft-deleted records. Financial data is only ever removed
 * through explicit, confirmed actions.
 */
export function DangerZoneSection() {
  const t = useTranslations('danger');
  const common = useTranslations('common');
  const services = useServices();
  const errorToast = useErrorToast();
  const sectionId = useId();

  const [clearOpen, setClearOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeBusy, setPurgeBusy] = useState(false);

  async function handleClearAll() {
    setClearBusy(true);
    try {
      await services.maintenance.clearAllTables();
      toast.success(t('cleared'));
      setClearOpen(false);
    } catch (error) {
      errorToast(error);
    } finally {
      setClearBusy(false);
    }
  }

  async function handleReset() {
    setResetBusy(true);
    try {
      const next = defaultSettings(new Date(), { onboardingCompleted: false });
      await services.settings.update(next);
      toast.success(t('resetDone'));
      setResetOpen(false);
    } catch (error) {
      errorToast(error);
    } finally {
      setResetBusy(false);
    }
  }

  async function handlePurge() {
    setPurgeBusy(true);
    try {
      const count = await services.maintenance.purgeDeleted();
      toast.success(t('purged', { count }));
    } catch (error) {
      errorToast(error);
    } finally {
      setPurgeBusy(false);
    }
  }

  return (
    <SettingsSection id={sectionId} title={t('title')}>
      <SettingsRow label={t('clearTitle')} hint={t('clearBody')}>
        <Button
          variant="destructive"
          size="sm"
          disabled={clearBusy}
          onClick={() => setClearOpen(true)}
        >
          <Trash2 />
          {t('clearAction')}
        </Button>
      </SettingsRow>
      <SettingsRow label={t('resetTitle')} hint={t('resetBody')}>
        <Button
          variant="secondary"
          size="sm"
          disabled={resetBusy}
          onClick={() => setResetOpen(true)}
        >
          {t('resetTitle')}
        </Button>
      </SettingsRow>
      <SettingsRow label={t('purgeTitle')} hint={t('purgeBody')}>
        <Button
          variant="secondary"
          size="sm"
          disabled={purgeBusy}
          onClick={() => setPurgeOpen(true)}
        >
          <Trash2 />
          {t('purgeTitle')}
        </Button>
      </SettingsRow>

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={t('clearConfirmTitle')}
        description={t('clearConfirmBody')}
        confirmLabel={clearBusy ? t('clearing') : t('clearAction')}
        confirmWord={t('confirmWord')}
        confirmWordLabel={t('typeToConfirm', { word: t('confirmWord') })}
        acknowledgement={t('acknowledge')}
        destructive
        busy={clearBusy}
        onConfirm={() => void handleClearAll()}
      />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={t('resetConfirmTitle')}
        description={t('resetConfirmBody')}
        confirmLabel={common('confirm')}
        destructive={false}
        busy={resetBusy}
        onConfirm={() => void handleReset()}
      />
      <ConfirmDialog
        open={purgeOpen}
        onOpenChange={setPurgeOpen}
        title={t('purgeConfirmTitle')}
        description={t('purgeConfirmBody')}
        confirmLabel={common('delete')}
        destructive
        busy={purgeBusy}
        onConfirm={() => void handlePurge()}
      />
    </SettingsSection>
  );
}
