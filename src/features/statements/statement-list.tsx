'use client';

import { FilePlus2, FileText, MoreHorizontal, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import type { Statement } from '@/core/domain';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, IconTile, Skeleton } from '@/components/ui/display';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/overlays';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { Link } from '@/i18n/navigation';

/** Saved bank-style statements, newest period first. Opening one shows the printable document. */
export function StatementList() {
  const t = useTranslations('statements');
  const services = useServices();
  const format = useFormat();
  const showError = useErrorToast();
  const undoDelete = useUndoDelete();
  const statements = useLiveQuery((svc) => svc.repos.statements.list(), []);
  const [deleteTarget, setDeleteTarget] = useState<Statement | null>(null);

  const ordered = useMemo(
    () =>
      statements
        ?.slice()
        .sort((a, b) => b.to.localeCompare(a.to) || b.createdAt.localeCompare(a.createdAt)),
    [statements],
  );

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      const receipt = await services.statements.remove(deleteTarget.id);
      undoDelete(t('deleted'), receipt);
      setDeleteTarget(null);
    } catch (error) {
      showError(error);
    }
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={
          <Button asChild variant="gradient" size="sm">
            <Link href="/app/reports">
              <FilePlus2 />
              {t('goToReports')}
            </Link>
          </Button>
        }
      />

      {ordered === undefined ? (
        <div className="grid gap-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : ordered.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title={t('empty')}
          body={t('emptyBody')}
          action={
            <Button asChild variant="secondary">
              <Link href="/app/reports">{t('goToReports')}</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3" data-testid="statement-list">
          {ordered.map((statement) => (
            <li key={statement.id}>
              <Card className="p-4" data-testid="statement-card">
                <div className="flex min-w-0 items-start gap-3">
                  <IconTile icon="file-text" color="sky" />
                  <div className="min-w-0 flex-1">
                    <p
                      className="font-semibold [overflow-wrap:anywhere] whitespace-pre-wrap"
                      dir="auto"
                    >
                      {statement.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {format.date(statement.from)} – {format.date(statement.to)} ·{' '}
                      {statement.mode === 'share' ? t('modeShare') : t('modeCash')}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t('generated', { date: format.timestamp(statement.generatedAt) })}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="tabular font-bold">
                      {format.money(statement.expense, statement.currency)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t('entries', { count: statement.count })}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Button asChild variant="secondary" size="sm" className="flex-1">
                    <Link href={`/app/statements?statement=${statement.id}`}>{t('statement')}</Link>
                  </Button>
                  <Menu>
                    <MenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`${t('delete')}: ${statement.title}`}
                      >
                        <MoreHorizontal />
                      </Button>
                    </MenuTrigger>
                    <MenuContent align="end">
                      <MenuItem destructive onSelect={() => setDeleteTarget(statement)}>
                        <Trash2 />
                        {t('delete')}
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t('deleteTitle')}
        description={t('deleteBody')}
        confirmLabel={t('delete')}
        destructive
        onConfirm={confirmDelete}
      />
    </>
  );
}
