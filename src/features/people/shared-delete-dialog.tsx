'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { Settlement, SharedExpense } from '@/core/domain';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';

export type SharedDeleteTarget =
  { kind: 'expense'; expense: SharedExpense } | { kind: 'settlement'; settlement: Settlement };

/** Confirms and soft-deletes a shared expense or settle-up payment, with a 5s Undo toast. */
export function SharedDeleteDialog({
  target,
  onClose,
}: {
  target: SharedDeleteTarget;
  onClose: (deleted?: boolean) => void;
}) {
  const tPeople = useTranslations('people');
  const tSettle = useTranslations('settle');
  const tCommon = useTranslations('common');
  const services = useServices();
  const showError = useErrorToast();
  const undo = useUndoDelete();
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      if (target.kind === 'expense') {
        const receipt = await services.sharedExpenses.remove(target.expense.id);
        undo(tPeople('expenseDeleted'), receipt);
      } else {
        const receipt = await services.sharedExpenses.removeSettlement(target.settlement.id);
        undo(tSettle('deleted'), receipt);
      }
      onClose(true);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={target.kind === 'expense' ? tPeople('expenseDeleteTitle') : tSettle('deleteTitle')}
      description={target.kind === 'expense' ? tPeople('expenseDeleteBody') : undefined}
      confirmLabel={tCommon('delete')}
      busy={busy}
      onConfirm={confirm}
    />
  );
}
