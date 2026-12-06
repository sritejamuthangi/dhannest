'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { isDomainError, SharedGroupError } from '@/core/domain';

/** Maps a sharing failure to a translated message (stable codes only, never data). */
export function useSharingError(): (error: unknown) => string {
  const t = useTranslations('sharedGroups.errors');
  const tErrors = useTranslations('errors');
  return useCallback(
    (error: unknown) => {
      if (error instanceof SharedGroupError) return t(error.code);
      if (isDomainError(error)) return tErrors(error.code);
      return t('generic');
    },
    [t, tErrors],
  );
}
