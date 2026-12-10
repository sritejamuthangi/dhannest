'use client';

import { diffInDays, type Statement } from '@/core/domain';
import { useTranslations } from 'next-intl';
import { SITE } from '@/config/site';
import { useFormat } from '@/hooks/use-format';
import { useLabels } from '@/hooks/use-labels';
import { cn } from '@/lib/utils';
import { CategoryShareBar, StatementTrend } from './statement-charts';

/**
 * The printable "paper" part of a saved statement. Explicit light colours keep it legible on
 * paper and in dark mode; the surrounding app chrome is hidden by `@media print` in globals.css.
 */
export function StatementDocument({ statement }: { statement: Statement }) {
  const t = useTranslations('statements');
  const format = useFormat();
  const labels = useLabels();
  const days = diffInDays(statement.from, statement.to) + 1;
  const net = statement.income - statement.expense;
  const mode = statement.mode === 'share' ? t('modeShare') : t('modeCash');

  return (
    <article
      aria-label={`${t('statement')}: ${statement.title}`}
      className="statement-paper rounded-3xl border border-border/60 bg-white p-5 text-slate-900 shadow-sm sm:p-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-slate-500 uppercase">
            {SITE.name}
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">{t('statement')}</h2>
          <p
            className="mt-0.5 text-sm font-medium [overflow-wrap:anywhere] text-slate-600"
            dir="auto"
          >
            {statement.title}
          </p>
        </div>
        <div className="text-end text-xs leading-relaxed text-slate-500">
          <p>{t('generated', { date: format.timestamp(statement.generatedAt) })}</p>
          <p className="font-semibold text-slate-700">{statement.currency}</p>
        </div>
      </header>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-b border-slate-200 pb-4 text-sm sm:grid-cols-4">
        <Meta
          label={t('period')}
          value={`${format.date(statement.from)} – ${format.date(statement.to)}`}
        />
        <Meta label={t('daysLabel')} value={t('days', { count: days })} />
        <Meta label={t('basis')} value={mode} />
        <Meta label={t('entriesLabel')} value={t('entries', { count: statement.count })} />
      </dl>

      <section className="mt-4 grid grid-cols-3 gap-3" aria-label={t('net')}>
        <Summary label={t('moneyIn')} value={format.money(statement.income, statement.currency)} />
        <Summary
          label={t('moneyOut')}
          value={format.money(statement.expense, statement.currency)}
        />
        <Summary
          label={t('net')}
          value={format.money(net, statement.currency, { signDisplay: 'exceptZero' })}
          tone={net < 0 ? 'text-rose-700' : 'text-emerald-700'}
        />
      </section>

      <StatementTrend statement={statement} />

      {statement.categories.length > 0 ? (
        <section className="mt-6" aria-label={t('spendingByCategory')}>
          <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            {t('spendingByCategory')}
          </h3>
          <CategoryShareBar statement={statement} label={t('spendingByCategory')} />
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-start text-xs font-semibold text-slate-500">
                <th className="py-1.5 pe-3 text-start font-semibold">{t('category')}</th>
                <th className="w-20 py-1.5 text-end font-semibold">%</th>
                <th className="w-28 py-1.5 text-end font-semibold">{t('amount')}</th>
              </tr>
            </thead>
            <tbody>
              {statement.categories.map((row) => (
                <tr key={row.categoryId ?? 'none'} className="border-b border-slate-100">
                  <td className="py-1.5 pe-3 [overflow-wrap:anywhere]" dir="auto">
                    {labels.category(row.categoryId)}
                  </td>
                  <td className="py-1.5 text-end tabular text-slate-500">
                    {format.percent(
                      statement.expense > 0
                        ? Math.round((row.amount * 10_000) / statement.expense)
                        : 0,
                    )}
                  </td>
                  <td className="py-1.5 text-end tabular font-medium">
                    {format.money(row.amount, statement.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="mt-6" aria-label={t('details')}>
        <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {t('details')}
        </h3>
        {statement.lines.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">{t('noLines')}</p>
        ) : (
          <table className="mt-2 w-full table-fixed text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-start text-xs font-semibold text-slate-500">
                <th className="w-[6.5rem] py-1.5 pe-2 text-start font-semibold">{t('date')}</th>
                <th className="py-1.5 pe-2 text-start font-semibold">{t('description')}</th>
                <th className="hidden w-28 py-1.5 pe-2 text-start font-semibold sm:table-cell print:table-cell">
                  {t('category')}
                </th>
                <th className="w-24 py-1.5 text-end font-semibold">{t('amount')}</th>
              </tr>
            </thead>
            <tbody>
              {statement.lines.map((line, index) => (
                <tr key={`${line.date}-${index}`} className="border-b border-slate-100 align-top">
                  <td className="py-2 pe-2 tabular text-xs text-slate-500">
                    {format.date(line.date, { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td
                    className="py-2 pe-2 text-[13px] leading-snug [overflow-wrap:anywhere]"
                    dir="auto"
                  >
                    {line.title || labels.category(line.categoryId)}
                  </td>
                  <td
                    className="hidden py-2 pe-2 text-xs [overflow-wrap:anywhere] text-slate-500 sm:table-cell print:table-cell"
                    dir="auto"
                  >
                    {labels.category(line.categoryId)}
                  </td>
                  <td
                    className={cn(
                      'py-2 text-end tabular text-[13px] font-semibold',
                      line.kind === 'income' ? 'text-emerald-700' : 'text-rose-700',
                    )}
                  >
                    {format.money(
                      line.kind === 'income' ? line.amount : -line.amount,
                      statement.currency,
                      {
                        signDisplay: 'exceptZero',
                      },
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <footer className="mt-6 border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500">
        <p>{t('privateNote')}</p>
        <p className="mt-0.5">{SITE.url.replace(/^https?:\/\//, '')}</p>
      </footer>
    </article>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className="mt-0.5 font-medium [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

function Summary({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 px-3 py-2.5">
      <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{label}</p>
      <p className={cn('mt-1 tabular text-base font-bold tracking-tight', tone)}>{value}</p>
    </div>
  );
}
