'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { SharedGroupFile } from '@/core/domain';
import type { SharedGroupPreview } from '@/core/services';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/display';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useServices } from '@/hooks/use-live-query';
import { useRouter } from '@/i18n/navigation';
import { GroupPreview } from './group-preview';
import { useSharingError } from './use-sharing-error';

type Loaded =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; file: SharedGroupFile; preview: SharedGroupPreview };

/**
 * Preview of a share link before anything is stored. The first time, the user picks which member
 * they are. Importing merges into this device only; nothing is uploaded.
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

  if (loaded.status !== 'ready') {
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

  const { file, preview } = loaded;
  const selfMemberId = preview.selfMemberId ?? chosenId;

  async function confirm() {
    if (busy) return;
    if (!selfMemberId) {
      toast.error(t('errors.invalidMember'));
      return;
    }
    setBusy(true);
    try {
      const result = await services.sharing.importFile(file, { selfMemberId });
      const name = preview.name;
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
      <GroupPreview
        preview={preview}
        chosenId={chosenId}
        onChoose={setChosenId}
        note={t('importPrivacy')}
      />
    </SheetContent>
  );
}
