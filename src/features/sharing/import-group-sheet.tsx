'use client';

import { Check, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { SharedGroupFile } from '@/core/domain';
import type { SharedGroupPreview } from '@/core/services';
import { Button } from '@/components/ui/button';
import { Avatar, IconTile, Skeleton } from '@/components/ui/display';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useFormat } from '@/hooks/use-format';
import { useServices } from '@/hooks/use-live-query';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { useSharingError } from './use-sharing-error';

type Loaded =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; file: SharedGroupFile; preview: SharedGroupPreview };

/**
 * Preview of a shared-group link before anything is stored: the group, its members and totals.
 * The first time, the user picks which member they are. Importing merges into this device only.
 */
export function ImportGroupSheet({ payload, onClose }: { payload: string; onClose: () => void }) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <ImportGroupBody payload={payload} onClose={onClose} />
    </Sheet>
  );
}

function ImportGroupBody({ payload, onClose }: { payload: string; onClose: () => void }) {
  const t = useTranslations('sharedGroups');
  const tCommon = useTranslations('common');
  const services = useServices();
  const router = useRouter();
  const format = useFormat();
  const sharingError = useSharingError();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const file = await services.sharing.readLink(payload);
        const preview = await services.sharing.preview(file);
        if (active) setLoaded({ status: 'ready', file, preview });
      } catch (error) {
        if (active) setLoaded({ status: 'error', message: sharingError(error) });
      }
    })();
    return () => {
      active = false;
    };
  }, [payload, services, sharingError]);

  const preview = loaded.status === 'ready' ? loaded.preview : null;
  const selfMemberId = preview?.selfMemberId ?? chosenId;

  async function confirm() {
    if (loaded.status !== 'ready' || busy) return;
    if (!selfMemberId) {
      toast.error(t('errors.invalidMember'));
      return;
    }
    setBusy(true);
    try {
      const result = await services.sharing.importFile(loaded.file, { selfMemberId });
      const name = loaded.preview.name;
      toast.success(
        result.changes === 0
          ? t('upToDate', { name })
          : result.state === 'existing'
            ? t('updated', { name })
            : t('added', { name }),
      );
      onClose();
      router.push(`/app/people?group=${result.groupId}`);
    } catch (error) {
      toast.error(sharingError(error));
      setBusy(false);
    }
  }

  if (loaded.status !== 'ready' || !preview) {
    return (
      <SheetContent
        title={t('importTitle')}
        description={loaded.status === 'error' ? loaded.message : t('loading')}
        footer={
          <Button variant="secondary" className="w-full" onClick={onClose}>
            {tCommon('close')}
          </Button>
        }
      >
        {loaded.status === 'loading' ? (
          <div className="grid grid-cols-1 gap-3" aria-busy="true">
            <Skeleton className="h-20" />
            <Skeleton className="h-32" />
          </div>
        ) : null}
      </SheetContent>
    );
  }

  const description =
    preview.state === 'existing'
      ? t('importExisting', { name: preview.name })
      : preview.state === 'deleted'
        ? t('importDeleted', { name: preview.name })
        : t('importNew', { name: preview.name });
  const action =
    preview.state === 'existing'
      ? t('update')
      : preview.state === 'deleted'
        ? t('restore')
        : t('add');

  return (
    <SheetContent
      title={t('importTitle')}
      description={description}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant="gradient"
            className="flex-[1.4]"
            disabled={busy || !selfMemberId}
            onClick={() => void confirm()}
          >
            {busy ? tCommon('saving') : action}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <div className="flex items-center gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
          <IconTile icon={preview.icon || 'users'} color={preview.color} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold" dir="auto">
              {preview.name}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('stats', {
                members: preview.members.length,
                expenses: preview.expenseCount,
              })}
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
                      onChange={() => setChosenId(member.id)}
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
          {t('importPrivacy')}
        </p>
      </div>
    </SheetContent>
  );
}
