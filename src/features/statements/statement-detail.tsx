'use client';

import { FileText, MoreHorizontal, Printer, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, Skeleton } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/overlays';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { Link } from '@/i18n/navigation';
import { StatementDocument } from './statement-document';

/** One saved statement with the printable document and a Save as PDF action. */
export function StatementDetail({ statementId }: { statementId: string }) {
  const t = useTranslations('statements');
  const services = useServices();
  const format = useFormat();
  const showError = useErrorToast();
  const undoDelete = useUndoDelete();
  const statement = useLiveQuery(
    async (svc) => {
      const record = await svc.repos.statements.get(statementId);
      return record && !record.deletedAt ? record : null;
    },
    [statementId],
  );
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function confirmDelete() {
    try {
      const receipt = await services.statements.remove(statementId);
      setDeleteOpen(false);
      // Stay on this page so the Undo toast survives the service-worker document navigation
      // that a route change would trigger. Undo restores the statement in place.
      undoDelete(t('deleted'), receipt);
    } catch (error) {
      showError(error);
    }
  }

  if (statement === undefined) {
    return (
      <div className="grid gap-3 pt-8">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (statement === null) {
    return (
      <>
        <PageHeader title={t('title')} backHref="/app/statements" />
        <EmptyState
          icon={<FileText />}
          title={t('notFound')}
          action={
            <Button asChild variant="secondary">
              <Link href="/app/statements">{t('title')}</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title={statement.title}
          subtitle={`${format.date(statement.from)} – ${format.date(statement.to)}`}
          backHref="/app/statements"
          actions={
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => window.print()}
                aria-label={t('savePdf')}
                data-testid="print-statement"
              >
                <Printer />
                <span className="hidden sm:inline">{t('savePdf')}</span>
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label={t('delete')}>
                    <MoreHorizontal />
                  </Button>
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem destructive onSelect={() => setDeleteOpen(true)}>
                    <Trash2 />
                    {t('delete')}
                  </MenuItem>
                </MenuContent>
              </Menu>
            </>
          }
        />
        <p className="mb-3 text-xs text-muted-foreground">{t('printHint')}</p>
      </div>

      <StatementDocument statement={statement} />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t('deleteTitle')}
        description={t('deleteBody')}
        confirmLabel={t('delete')}
        destructive
        onConfirm={confirmDelete}
      />
    </>
  );
}
