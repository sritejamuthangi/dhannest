'use client';

import { useTranslations } from 'next-intl';
import { PageHeader } from '@/components/layout/page-header';
import { BackupSection } from '@/features/backup/backup-section';
import { DriveSection } from '@/features/backup/drive-section';
import { SyncSection } from './sync-section';
import { TrashSection } from './trash-section';
import { DangerZoneSection } from './danger-zone';
import { FeedbackSection } from './feedback-section';
import { AboutSection, SampleDataSection } from './info-sections';
import { InstallSection } from './install-section';
import { AppearanceSection, GeneralSection } from './preferences-sections';
import { ReminderSection } from './reminder-section';
import { StorageSection } from './storage-section';

/** Settings: preferences, storage/offline status and app info (backup, Drive and danger zone
 * sections are added by their own features). */
export function SettingsScreen() {
  const t = useTranslations('settings');
  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8">
        <GeneralSection />
        <ReminderSection />
        <AppearanceSection />
        <BackupSection />
        <DriveSection />
        <SyncSection />
        <FeedbackSection />
        <TrashSection />
        <DangerZoneSection />
        <StorageSection />
        <InstallSection />
        <SampleDataSection />
        <AboutSection />
      </div>
    </>
  );
}
