'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { toast } from 'sonner';
import { isDomainError } from '@/core/domain';

/** Shows a translated message for any thrown error, using stable domain error codes. */
export function useErrorToast(): (error: unknown) => void {
  const t = useTranslations('errors');
  return useCallback(
    (error: unknown) => {
      toast.error(isDomainError(error) ? t(error.code) : t('generic'));
    },
    [t],
  );
}
