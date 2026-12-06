'use client';

import { Check, Copy, Link2, QrCode, RefreshCw, Share2, ShieldCheck } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Group } from '@/core/domain';
import { groupSelfId } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { IconTile, Skeleton } from '@/components/ui/display';
import { Field, Input } from '@/components/ui/form';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useServices } from '@/hooks/use-live-query';
import { copyText, formatBytes } from '@/lib/utils';
import { MAX_QR_LINK_LENGTH, shareLinkUrl } from './share-link';
import { useSharingError } from './use-sharing-error';

const LinkQrCode = dynamic(() => import('./link-qr-code').then((mod) => mod.LinkQrCode), {
  ssr: false,
  loading: () => <Skeleton className="size-58 rounded-2xl" />,
});

/**
 * Share a group as a link. Nothing is created or sent until the user asks for a link, and the
 * link itself holds the snapshot (in the URL fragment), so no server ever sees the data.
 */
export function ShareGroupSheet({
  open,
  onOpenChange,
  group,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group: Group;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? <ShareGroupBody group={group} /> : null}
    </Sheet>
  );
}

function ShareGroupBody({ group }: { group: Group }) {
  const t = useTranslations('sharedGroups');
  const tPeople = useTranslations('people');
  const tToasts = useTranslations('toasts');
  const locale = useLocale();
  const services = useServices();
  const sharingError = useSharingError();
  const { peopleById, selfIds, self } = useAppData();
  // Inside the group I may be known by the group's own member id (groups shared with me).
  const meId = groupSelfId(group, selfIds) ?? self?.id;
  const me = meId ? peopleById.get(meId) : undefined;
  const [name, setName] = useState(me?.name ?? '');
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const memberCount = group.memberIds.filter((id) => {
    const person = peopleById.get(id);
    return person && !person.deletedAt;
  }).length;

  async function createLink() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error(t('errors.selfNameRequired'));
      return;
    }
    setBusy(true);
    try {
      if (me && trimmed !== me.name) await services.people.update(me.id, { name: trimmed });
      setLink(shareLinkUrl(await services.sharing.createLink(group.id)));
      setShowQr(false);
    } catch (error) {
      toast.error(sharingError(error));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    if (await copyText(link)) toast.success(tToasts('copied'));
    else toast.error(tToasts('copyFailed'));
  }

  async function share() {
    if (!link) return;
    try {
      await navigator.share({
        title: group.name,
        text: t('shareMessage', { name: group.name }),
        url: link,
      });
    } catch (error) {
      // Cancelling the share sheet is fine; anything else falls back to copying.
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy();
    }
  }

  return (
    <SheetContent
      title={t('title')}
      description={t('linkBody')}
      footer={
        link ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {canShare ? (
              <Button variant="gradient" onClick={() => void share()}>
                <Share2 />
                {t('shareLink')}
              </Button>
            ) : null}
            <Button
              variant={canShare ? 'secondary' : 'gradient'}
              className={canShare ? undefined : 'sm:col-span-2'}
              onClick={() => void copy()}
            >
              <Copy />
              {t('copyLink')}
            </Button>
          </div>
        ) : (
          <Button
            variant="gradient"
            className="w-full"
            disabled={busy}
            onClick={() => void createLink()}
          >
            <Link2 />
            {busy ? t('creating') : t('createLink')}
          </Button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <div className="flex items-center gap-3">
          <IconTile icon={group.icon || 'users'} color={group.color} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold" dir="auto">
              {group.name}
            </p>
            <p className="text-xs text-muted-foreground">
              {tPeople('membersCount', { count: memberCount })}
            </p>
          </div>
        </div>

        <Field label={t('yourName')} hint={t('yourNameHint')}>
          {(props) => (
            <Input
              {...props}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setLink(null);
              }}
              maxLength={80}
              autoComplete="name"
              dir="auto"
            />
          )}
        </Field>

        <ul className="grid grid-cols-1 gap-2.5 text-xs leading-relaxed text-muted-foreground">
          <li className="flex gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden="true" />
            {t('privacy')}
          </li>
          <li className="flex gap-2.5">
            <Link2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            {t('linkPrivate')}
          </li>
          <li className="flex gap-2.5">
            <RefreshCw className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            {t('snapshot')}
          </li>
        </ul>

        {link ? (
          <div className="grid grid-cols-1 gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Check className="size-4 text-positive" aria-hidden="true" />
              {t('linkReady', { size: formatBytes(link.length, locale) })}
            </p>
            <Input
              readOnly
              value={link}
              aria-label={t('linkLabel')}
              dir="ltr"
              className="h-10 font-mono text-xs"
              onFocus={(event) => event.currentTarget.select()}
            />
            {link.length <= MAX_QR_LINK_LENGTH ? (
              showQr ? (
                <div className="grid justify-items-center gap-2 py-1">
                  <LinkQrCode value={link} label={t('qr')} />
                  <p className="text-xs text-muted-foreground">{t('qrHint')}</p>
                </div>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setShowQr(true)}>
                  <QrCode />
                  {t('showQr')}
                </Button>
              )
            ) : (
              <p className="text-xs text-muted-foreground">{t('qrTooLarge')}</p>
            )}
            <p className="text-xs font-medium text-warning">{t('linkWarning')}</p>
          </div>
        ) : null}
      </div>
    </SheetContent>
  );
}
