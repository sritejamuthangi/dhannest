'use client';

import { AlertTriangle, Loader2, RefreshCw, Users, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SharedGroupError, type Group } from '@/core/domain';
import { useLiveGroup } from './use-live-group';
import { useSharingError } from './use-sharing-error';
import { cn } from '@/lib/utils';

/**
 * Live status of one group on this device. Renders nothing when live sharing is off or not
 * configured on this deployment; otherwise it shows the sign-in action, the syncing state or the
 * last sync of the group's Google Drive file.
 */
export function LiveGroupBar({ group }: { group: Group }) {
  const t = useTranslations('sharedGroups');
  const tDrive = useTranslations('drive');
  const live = useLiveGroup(group);
  const sharingError = useSharingError();

  if (!live.configured || !group.shared) return null;

  const errorMessage = live.connection?.lastError
    ? sharingError(new SharedGroupError(live.connection.lastError))
    : null;

  const tone = !live.connected
    ? 'action'
    : live.syncing
      ? 'busy'
      : live.connection?.lastError
        ? 'error'
        : 'live';
  const Icon =
    tone === 'busy' ? Loader2 : tone === 'error' ? AlertTriangle : tone === 'live' ? Zap : Users;

  return (
    <Card className="flex items-center gap-3 p-3">
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-2xl',
          tone === 'live' && 'bg-positive/12 text-positive',
          tone === 'busy' && 'bg-primary-soft text-primary',
          tone === 'error' && 'bg-negative/12 text-negative',
          tone === 'action' && 'bg-primary-soft text-primary',
        )}
      >
        <Icon className={cn('size-5', tone === 'busy' && 'animate-spin')} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium" data-live-tone={tone}>
          {tone === 'live'
            ? t('liveStatus', { time: live.connection?.lastSyncedAt ?? new Date().toISOString() })
            : tone === 'busy'
              ? t('syncing')
              : tone === 'error'
                ? errorMessage
                : t('errors.signedOut')}
        </p>
      </div>
      {tone === 'action' ? (
        <Button variant="gradient" size="sm" onClick={() => void live.connect()}>
          <Users className="size-4" aria-hidden="true" />
          {tDrive('connect')}
        </Button>
      ) : null}
      {tone === 'error' ? (
        <Button variant="secondary" size="sm" onClick={() => void live.sync({ quiet: true })}>
          <RefreshCw />
          {t('retry')}
        </Button>
      ) : null}
    </Card>
  );
}
