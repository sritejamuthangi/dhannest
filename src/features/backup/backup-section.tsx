'use client';

import { Download, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { SettingsRow, SettingsSection } from '@/features/settings/settings-ui';
import { useFormat } from '@/hooks/use-format';
import { ExportBackupSheet } from './export-sheet';
import { RestoreBackupSheet } from './restore-sheet';

export function BackupSection() {
  const t = useTranslations('backup');
  const id = useId();
  const format = useFormat();
  const { settings } = useAppData();
  const [exportOpen, setExportOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  return (
    <>
      <SettingsSection
        id={id}
        title={t('title')}
        footer={
          settings.lastBackupAt
            ? t('lastBackup', { date: format.timestamp(settings.lastBackupAt) })
            : t('neverBackedUp')
        }
      >
        <SettingsRow label={t('exportTitle')} hint={t('exportBody')}>
          <Button variant="secondary" size="sm" onClick={() => setExportOpen(true)}>
            <Download />
            {t('exportTitle')}
          </Button>
        </SettingsRow>
        <SettingsRow label={t('importTitle')} hint={t('importBody')}>
          <Button variant="secondary" size="sm" onClick={() => setRestoreOpen(true)}>
            <Upload />
            {t('importTitle')}
          </Button>
        </SettingsRow>
      </SettingsSection>
      <ExportBackupSheet open={exportOpen} onOpenChange={setExportOpen} />
      <RestoreBackupSheet open={restoreOpen} onOpenChange={setRestoreOpen} />
    </>
  );
}
