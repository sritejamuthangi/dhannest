'use client';

import { useTranslations } from 'next-intl';
import { DriveError } from '@/core/repositories';

/** Maps a Drive failure to a translated, user-safe message (never logs URLs, names or amounts). */
export function useDriveError() {
  const t = useTranslations('drive');
  return (error: unknown): string => {
    if (!(error instanceof DriveError)) return t('errors.generic');
    switch (error.code) {
      case 'offline':
        return t('errors.offline');
      case 'popupBlocked':
        return t('errors.popupBlocked');
      case 'denied':
        return t('errors.denied');
      case 'expired':
        return t('errors.expired');
      case 'quota':
        return t('errors.quota');
      case 'rateLimit':
        return t('errors.rateLimit');
      case 'notFound':
        return t('errors.notFound');
      default:
        return t('errors.generic');
    }
  };
}
