'use client';

import { useTranslations } from 'next-intl';
import { BackupError } from '@/core/backup/errors';

export function useBackupError() {
  const t = useTranslations('backup');
  return (error: unknown): string => {
    if (!(error instanceof BackupError)) return t('errors.failed');
    if (error.code === 'passwordRequired') return t('encrypted');
    if (error.code === 'passwordTooShort') return t('passwordTooShort');
    if (error.code === 'validation') return t('errors.validation', { details: error.details });
    return t(`errors.${error.code}`);
  };
}
