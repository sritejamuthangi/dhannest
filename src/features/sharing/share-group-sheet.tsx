'use client';

import { Check, Copy, Link2, QrCode, RefreshCw, Share2, ShieldCheck, Zap } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { SharedGroupError, type Group } from '@/core/domain';
import { groupSelfId } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { IconTile, Skeleton } from '@/components/ui/display';
import { Field, Input } from '@/components/ui/form';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useServices } from '@/hooks/use-live-query';
import { copyText, formatBytes } from '@/lib/utils';
import { MAX_QR_LINK_LENGTH, inviteLinkUrl, shareLinkUrl } from './share-link';
import { useLiveGroup } from './use-live-group';
import { useSharingError } from './use-sharing-error';

const LinkQrCode = dynamic(() => import('./link-qr-code').then((mod) => mod.LinkQrCode), {
  ssr: false,
  loading: () => <Skeleton className="size-58 rounded-2xl" />,
});

/**
 * Share a group as a link, or live through Google Drive. Nothing is created or sent before the
 * user asks for it; the link itself holds the snapshot (in the URL fragment), so no server ever
 * sees the data.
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
  const [tab, setTab] = useState<'link' | 'live'>('link');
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
      description={tab === 'live' ? t('body') : t('linkBody')}
      footer={
        tab === 'live' ? undefined : link ? (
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
        <SegmentedControl
          value={tab}
          onChange={setTab}
          label={t('title')}
          options={[
            { value: 'link', label: t('tabLink') },
            { value: 'live', label: t('live') },
          ]}
        />

        {tab === 'live' ? (
          <LivePanel group={group} />
        ) : (
          <>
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
          </>
        )}
      </div>
    </SheetContent>
  );
}

/**
 * The live sharing tab: start the group's Google Drive file here, invite friends by email, or
 * stop sharing. Everything here talks to the sharing service through the live port.
 */
function LivePanel({ group }: { group: Group }) {
  const t = useTranslations('sharedGroups');
  const tSync = useTranslations('sync');
  const tToasts = useTranslations('toasts');
  const sharingError = useSharingError();
  const live = useLiveGroup(group);
  const [consent, setConsent] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [starting, setStarting] = useState(false);

  async function start() {
    if (starting) return;
    setStarting(true);
    try {
      await live.start(group.id);
      setToken(await live.inviteToken(group.id));
      toast.success(t('syncDone'));
      void live.sync({ quiet: true });
    } catch (error) {
      toast.error(sharingError(error));
    } finally {
      setStarting(false);
    }
  }

  async function sendInvite() {
    const email = inviteEmail.trim();
    if (!email || inviteBusy) return;
    setInviteBusy(true);
    try {
      await live.invite(group.id, email, t('shareMessage', { name: group.name }));
      toast.success(t('invited', { email }));
    } catch (error) {
      toast.error(sharingError(error));
    } finally {
      setInviteBusy(false);
    }
  }

  async function stop() {
    try {
      await live.stop(group.id);
      setToken(null);
      toast.success(t('syncDone'));
    } catch (error) {
      toast.error(sharingError(error));
    }
  }

  async function copyInvite() {
    if (!token) return;
    if (await copyText(inviteLinkUrl(token))) toast.success(tToasts('copied'));
    else toast.error(tToasts('copyFailed'));
  }

  if (!live.configured) {
    return (
      <div className="grid grid-cols-1 gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
        <p className="text-sm text-muted-foreground">{t('errors.notConfigured')}</p>
      </div>
    );
  }

  if (!live.connection) {
    return (
      <div className="grid grid-cols-1 gap-4">
        <p className="text-sm text-muted-foreground">{t('consent')}</p>
        <label className="flex min-h-12 items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-2 pe-3 text-sm font-medium">
          <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} />
          <span>{t('consent')}</span>
        </label>
        <Button
          variant="gradient"
          className="w-full"
          disabled={starting || !consent}
          onClick={() => void start()}
        >
          {starting ? t('creating') : t('start')}
        </Button>
      </div>
    );
  }

  const busy = live.syncing;
  const errorMessage = live.connection.lastError
    ? sharingError(new SharedGroupError(live.connection.lastError))
    : null;

  if (!live.connected) {
    return (
      <div className="grid grid-cols-1 gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
        <p className="text-sm font-medium">{t('errors.signedOut')}</p>
        <Button variant="gradient" className="w-full" onClick={() => void live.connect()}>
          {t('continueWithGoogle')}
        </Button>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="grid grid-cols-1 gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
        <p className="text-sm font-medium text-negative">{errorMessage}</p>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => void live.sync({ quiet: true })}
        >
          {t('retry')}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex items-center gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-2xl bg-positive/12 text-positive">
          <Zap className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" dir="auto">
            {group.name}
          </p>
          <p className="text-xs text-muted-foreground">{t('shared')}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => void live.sync({ quiet: true })}
        >
          {busy ? t('syncing') : tSync('syncNow')}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
        <label className="flex min-h-12 items-center gap-3 rounded-2xl border border-border/60 bg-surface/50 p-2 pe-3 text-sm font-medium">
          <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} />
          <span>{t('consent')}</span>
        </label>
        <div className="grid grid-cols-1 gap-2">
          <Input
            value={inviteEmail}
            onChange={(event) => setInviteEmail(event.target.value)}
            placeholder={t('inviteEmail')}
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            className="h-10"
          />
          <Button
            variant="secondary"
            className="w-full"
            disabled={inviteBusy}
            onClick={() => void sendInvite()}
          >
            {inviteBusy ? t('creating') : t('invite')}
          </Button>
        </div>
        {token ? (
          <div className="grid justify-items-center gap-2 py-1">
            <InviteLink value={inviteLinkUrl(token)} />
            <Button variant="secondary" size="sm" onClick={() => void copyInvite()}>
              {t('copyLink')}
            </Button>
          </div>
        ) : null}
        <Button variant="destructive-soft" className="w-full" onClick={() => void stop()}>
          {t('stopSharing')}
        </Button>
      </div>
    </div>
  );
}

function InviteLink({ value }: { value: string }) {
  const t = useTranslations('sharedGroups');
  if (value.length > MAX_QR_LINK_LENGTH) {
    return <p className="text-xs text-muted-foreground">{t('qrTooLarge')}</p>;
  }
  return <LinkQrCode value={value} label={t('qr')} />;
}
