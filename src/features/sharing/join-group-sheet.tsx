'use client';

import { ShieldCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { SharedGroupError } from '@/core/domain';
import type { LiveInvite, OpenedInvite, SharedGroupPreview } from '@/core/services';
import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/display';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useServices } from '@/hooks/use-live-query';
import { useRouter } from '@/i18n/navigation';
import { GroupPreview } from './group-preview';
import { useSharingError } from './use-sharing-error';

type Step =
  | { status: 'invalid'; message: string }
  | { status: 'start' | 'opening'; invite: LiveInvite }
  | { status: 'preview'; invite: LiveInvite; opened: OpenedInvite; preview: SharedGroupPreview };

/**
 * Joins a live group from an invite link: sign in with Google, pick the group file in the Google
 * Picker (that is what lets DhanNest open a file someone else owns), preview, choose who I am.
 */
export function JoinGroupSheet({ token, onClose }: { token: string; onClose: () => void }) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <JoinGroupBody token={token} onClose={onClose} />
    </Sheet>
  );
}

function JoinGroupBody({ token, onClose }: { token: string; onClose: () => void }) {
  const t = useTranslations('sharedGroups');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const services = useServices();
  const router = useRouter();
  const sharingError = useSharingError();
  const live = services.sharing.live;
  const [step, setStep] = useState<Step>(() => {
    if (!live.isConfigured()) {
      return { status: 'invalid', message: sharingError(new SharedGroupError('notConfigured')) };
    }
    try {
      return { status: 'start', invite: live.readInvite(token) };
    } catch (error) {
      const invalid = error instanceof SharedGroupError && error.code === 'invalid';
      return { status: 'invalid', message: invalid ? t('invalidInvite') : sharingError(error) };
    }
  });
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Load Google's sign-in script early so the click can open the consent window at once.
  useEffect(() => {
    if (live.isConfigured()) void live.prepare().catch(() => undefined);
  }, [live]);

  if (step.status === 'invalid') {
    return (
      <SheetContent
        title={t('joinTitle')}
        description={step.message}
        footer={
          <Button variant="secondary" className="w-full" onClick={onClose}>
            {tCommon('close')}
          </Button>
        }
      />
    );
  }

  const { invite } = step;

  async function openGroup() {
    if (step.status !== 'start') return;
    setStep({ status: 'opening', invite });
    try {
      const opened = await live.openInvite(invite, locale);
      if (!opened) {
        toast.error(t('pickCancelled'));
        setStep({ status: 'start', invite });
        return;
      }
      const preview = await services.sharing.preview(opened.file);
      setStep({ status: 'preview', invite, opened, preview });
    } catch (error) {
      toast.error(sharingError(error));
      setStep({ status: 'start', invite });
    }
  }

  async function join() {
    if (step.status !== 'preview' || busy) return;
    const selfMemberId = step.preview.selfMemberId ?? chosenId;
    if (!selfMemberId) {
      toast.error(t('errors.invalidMember'));
      return;
    }
    setBusy(true);
    try {
      const result = await live.join(step.opened, selfMemberId);
      toast.success(t('joined', { name: step.preview.name }));
      onClose();
      router.push(`/app/people?group=${result.groupId}`);
    } catch (error) {
      toast.error(sharingError(error));
      setBusy(false);
    }
  }

  if (step.status === 'preview') {
    const { preview } = step;
    return (
      <SheetContent
        title={t('joinTitle')}
        description={t('importNew', { name: preview.name })}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
              {tCommon('cancel')}
            </Button>
            <Button
              variant="gradient"
              className="flex-[1.4]"
              disabled={busy || !(preview.selfMemberId ?? chosenId)}
              onClick={() => void join()}
            >
              {busy ? tCommon('saving') : t('join')}
            </Button>
          </div>
        }
      >
        <GroupPreview
          preview={preview}
          chosenId={chosenId}
          onChoose={setChosenId}
          note={t('joinConsent')}
        />
      </SheetContent>
    );
  }

  const opening = step.status === 'opening';
  return (
    <SheetContent
      title={t('joinTitle')}
      description={
        invite.from
          ? t('joinBody', { name: invite.from, group: invite.groupName })
          : t('joinBodyAnonymous', { group: invite.groupName })
      }
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={opening}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant="gradient"
            className="flex-[1.4]"
            disabled={opening}
            onClick={() => void openGroup()}
          >
            {opening ? t('opening') : t('continueWithGoogle')}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <div className="flex items-center gap-3 rounded-3xl border border-border/60 bg-surface/50 p-3">
          <IconTile icon="users" color="violet" size="lg" />
          <p className="min-w-0 flex-1 truncate text-base font-semibold" dir="auto">
            {invite.groupName}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">{t('pickHint')}</p>
        <p className="flex gap-2.5 text-xs leading-relaxed text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-positive" aria-hidden="true" />
          {t('joinConsent')}
        </p>
      </div>
    </SheetContent>
  );
}
