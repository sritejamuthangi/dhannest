'use client';

import { Copy, FileDown, Printer } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { currencyExponent, minorToDecimalString, todayIsoDate, type Person } from '@/core/domain';
import { personLedger, toCsv, type LedgerEntry } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Avatar, Skeleton } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { useLiveQuery } from '@/hooks/use-live-query';
import { downloadCsv } from '@/lib/download';
import { copyText } from '@/lib/utils';

/** Bidi isolate marks from money formatting are invisible but noisy in plain text exports. */
const stripIsolates = (text: string) => text.replace(/[⁦-⁩]/g, '');

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * A plain-text/CSV summary of the history with one friend, meant to be sent outside the app.
 * It contains only what is shared with that friend — never the rest of your finances.
 */
export function ShareSummarySheet({
  open,
  onOpenChange,
  person,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person: Person | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open && person ? <ShareSummaryBody person={person} /> : null}
    </Sheet>
  );
}

function ShareSummaryBody({ person }: { person: Person }) {
  const t = useTranslations('shareSummary');
  const tPeople = useTranslations('people');
  const tToasts = useTranslations('toasts');
  const format = useFormat();
  const labels = useLabels();
  const { selfIds, groupsById } = useAppData();
  const name = labels.person(person.id);

  const data = useLiveQuery(async (svc) => {
    const [expenses, settlements] = await Promise.all([
      svc.repos.sharedExpenses.list(),
      svc.repos.settlements.list(),
    ]);
    return { expenses, settlements };
  }, []);

  const ledger = useMemo(() => {
    if (!data) return null;
    return personLedger(selfIds, person.id, data.expenses, data.settlements);
  }, [data, selfIds, person.id]);

  const groupName = (entry: LedgerEntry) =>
    entry.groupId ? (groupsById.get(entry.groupId)?.name ?? '') : '';

  const summaryText = useMemo(() => {
    if (!ledger) return '';
    const money = (value: number, currency: string) =>
      format.money(value, currency, { trimZeroFraction: true });
    const lines = [t('heading', { name }), ''];
    if (ledger.entries.length === 0) {
      lines.push(t('empty'));
    } else {
      for (const entry of ledger.entries) {
        let title = entry.title;
        let effect: string;
        if (entry.kind === 'groupAdjustment') {
          title = tPeople('groupAdjustment', { group: groupName(entry) });
          effect =
            entry.effect >= 0
              ? tPeople('youLent', { amount: money(entry.effect, entry.currency) })
              : tPeople('youBorrowed', { amount: money(-entry.effect, entry.currency) });
        } else if (entry.kind === 'settlement') {
          title = title || tPeople('settleUp');
          effect =
            entry.effect >= 0
              ? tPeople('settlementFromYou', { name, amount: money(entry.effect, entry.currency) })
              : tPeople('settlementFromThem', {
                  name,
                  amount: money(-entry.effect, entry.currency),
                });
        } else if (entry.effect > 0) {
          effect = tPeople('youLent', { amount: money(entry.effect, entry.currency) });
        } else if (entry.effect < 0) {
          effect = tPeople('youBorrowed', { amount: money(-entry.effect, entry.currency) });
        } else {
          effect = tPeople('noBalanceChange');
        }
        lines.push(t('line', { date: format.date(entry.date), title, effect }));
      }
      lines.push('');
      for (const summary of ledger.summaries) {
        lines.push(
          summary.net > 0
            ? t('owesYouLine', { amount: money(summary.net, summary.currency) })
            : summary.net < 0
              ? t('youOweLine', { amount: money(-summary.net, summary.currency) })
              : t('settledLine'),
        );
      }
    }
    lines.push('', t('generatedBy'));
    return stripIsolates(lines.join('\n'));
    // groupName only depends on groupsById.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledger, t, tPeople, name, format, groupsById]);

  async function copy() {
    const ok = await copyText(summaryText);
    if (ok) toast.success(tToasts('copied'));
    else toast.error(tToasts('copyFailed'));
  }

  function exportCsv() {
    if (!ledger) return;
    const decimal = (value: number, currency: string) =>
      minorToDecimalString(value, currencyExponent(currency));
    const rows: (string | number)[][] = [
      [
        t('columns.date'),
        t('columns.description'),
        t('columns.group'),
        t('columns.currency'),
        t('columns.change'),
        t('columns.balance'),
      ],
      ...ledger.entries.map((entry) => [
        entry.date,
        entry.kind === 'groupAdjustment'
          ? tPeople('groupAdjustment', { group: groupName(entry) })
          : entry.title || (entry.kind === 'settlement' ? tPeople('settleUp') : ''),
        groupName(entry),
        entry.currency,
        decimal(entry.effect, entry.currency),
        decimal(entry.balance, entry.currency),
      ]),
    ];
    const slug = person.name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '');
    downloadCsv(`dhannest-${slug || 'friend'}-${todayIsoDate()}.csv`, toCsv(rows));
  }

  function print() {
    const win = window.open('', '_blank', 'width=720,height=900');
    if (!win) return;
    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(
        stripIsolates(t('heading', { name })),
      )}</title><style>body{font:14px/1.6 system-ui,sans-serif;padding:32px;white-space:pre-wrap;max-width:640px;margin:0 auto}</style></head><body dir="auto">${escapeHtml(
        summaryText,
      )}</body></html>`,
    );
    win.document.close();
    win.focus();
    win.print();
  }

  const nets = ledger?.summaries.filter((summary) => summary.net !== 0) ?? [];

  return (
    <SheetContent
      title={t('title')}
      description={t('body', { name })}
      footer={
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button variant="gradient" onClick={() => void copy()} disabled={!ledger}>
            <Copy />
            {t('copyText')}
          </Button>
          <Button variant="secondary" onClick={exportCsv} disabled={!ledger}>
            <FileDown />
            {t('exportCsv')}
          </Button>
          <Button variant="secondary" onClick={print} disabled={!ledger}>
            <Printer />
            {t('exportPdf')}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={name} color={person.avatarColor} size="lg" label={name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold">{name}</p>
            {nets.length > 0 ? (
              <div className="grid grid-cols-1 gap-0.5">
                {nets.map((summary) => (
                  <p
                    key={summary.currency}
                    dir="auto"
                    className={
                      summary.net > 0
                        ? 'tabular text-sm font-semibold text-positive'
                        : 'tabular text-sm font-semibold text-negative'
                    }
                  >
                    {summary.net > 0
                      ? tPeople('netOwesYou', {
                          name,
                          amount: format.money(summary.net, summary.currency, {
                            trimZeroFraction: true,
                          }),
                        })
                      : tPeople('netYouOwe', {
                          amount: format.money(-summary.net, summary.currency, {
                            trimZeroFraction: true,
                          }),
                        })}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('settledLine')}</p>
            )}
          </div>
        </div>

        {ledger ? (
          <pre
            dir="auto"
            className="max-h-80 overflow-y-auto rounded-2xl border border-border/60 bg-surface/50 p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap"
          >
            {summaryText}
          </pre>
        ) : (
          <Skeleton className="h-48" />
        )}
      </div>
    </SheetContent>
  );
}
