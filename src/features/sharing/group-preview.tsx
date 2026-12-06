'use client';

import { Check, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { SharedGroupPreview } from '@/core/services';
import { Avatar, IconTile } from '@/components/ui/display';
import { useFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';

/**
 * What a shared group contains, before anything is stored: name, size, totals and members. The
 * first time, the user picks which member they are.
 */
export function GroupPreview({
  preview,
  chosenId,
  onChoose,
  note,
}: {
  preview: SharedGroupPreview;
  chosenId: string | null;
  onChoose: (memberId: string) => void;
  note: ReactNode;
}) {
  const t = useTranslations('sharedGroups');
  const format = useFormat();

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex items-center gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
        <IconTile icon={preview.icon || 'users'} color={preview.color} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold" dir="auto">
            {preview.name}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('stats', { members: preview.members.length, expenses: preview.expenseCount })}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('lastChange', { date: format.timestamp(preview.updatedAt) })}
          </p>
        </div>
        {preview.totals.length > 0 ? (
          <div className="grid shrink-0 grid-cols-1 gap-0.5 text-end">
            {preview.totals.map((total) => (
              <span key={total.currency} className="tabular text-sm font-semibold" dir="auto">
                {format.money(total.amount, total.currency, { trimZeroFraction: true })}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {preview.selfMemberId === null ? (
        <fieldset className="grid grid-cols-1 gap-2">
          <legend className="mb-1 text-sm font-semibold">{t('whoAreYou')}</legend>
          <p className="text-xs text-muted-foreground">{t('whoAreYouHint')}</p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {preview.members.map((member) => {
              const checked = chosenId === member.id;
              return (
                <label
                  key={member.id}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border p-2 pe-3 text-sm font-medium transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring',
                    checked
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-border/60 bg-surface/50 hover:bg-accent',
                  )}
                >
                  <input
                    type="radio"
                    name="shared-group-self"
                    value={member.id}
                    checked={checked}
                    onChange={() => onChoose(member.id)}
                    className="sr-only"
                  />
                  <span aria-hidden="true" className="contents">
                    <Avatar name={member.name} color={member.avatarColor} size="sm" />
                  </span>
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {member.name}
                  </span>
                  {checked ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label={t('members')}>
          {preview.members.map((member) => (
            <li
              key={member.id}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/60 bg-surface/60 py-1 ps-1 pe-3 text-[13px] font-medium"
            >
              <span aria-hidden="true" className="contents">
                <Avatar
                  name={member.name}
                  color={member.avatarColor}
                  size="sm"
                  className="size-7"
                />
              </span>
              <span dir="auto">
                {member.id === preview.selfMemberId
                  ? t('memberYou', { name: member.name })
                  : member.name}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="flex gap-2.5 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden="true" />
        {note}
      </p>
    </div>
  );
}
