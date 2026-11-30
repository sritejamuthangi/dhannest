'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { toast } from 'sonner';
import type { DeletionReceipt } from '@/core/services';
import { useServices } from '@/hooks/use-live-query';
import { useErrorToast } from './use-error-toast';

/**
 * Shows the 5-second Undo toast after a soft delete. The receipt restores exactly the records
 * that were removed (including cascaded transactions).
 */
export function useUndoDelete(): (message: string, receipt: DeletionReceipt) => void {
  const services = useServices();
  const t = useTranslations('common');
  const tToasts = useTranslations('toasts');
  const showError = useErrorToast();
  return useCallback(
    (message, receipt) => {
      toast(message, {
        duration: 5000,
        action: {
          label: t('undo'),
          onClick: () => {
            void services
              .undo(receipt)
              .then(() => toast.success(tToasts('restored')))
              .catch(showError);
          },
        },
      });
    },
    [services, t, tToasts, showError],
  );
}
