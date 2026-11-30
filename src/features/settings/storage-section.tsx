'use client';

import {
  CloudCheck,
  CloudOff,
  HardDrive,
  LoaderCircle,
  ShieldCheck,
  ShieldExclamationPoint,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { StorageEstimateInfo } from '@/core/repositories';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/display';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useFormat } from '@/hooks/use-format';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { formatBytes } from '@/lib/utils';
import { SettingsRow, SettingsSection } from './settings-ui';

type OfflineState = 'ready' | 'pending' | 'unsupported';

function subscribeController(onChange: () => void): () => void {
  if (!('serviceWorker' in navigator)) return () => {};
  navigator.serviceWorker.addEventListener('controllerchange', onChange);
  return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
}

/** Whether a service worker controls this page, i.e. the app is cached for offline use. */
function useOfflineState(): OfflineState {
  return useSyncExternalStore<OfflineState>(
    subscribeController,
    () => {
      if (!('serviceWorker' in navigator)) return 'unsupported';
      return navigator.serviceWorker.controller ? 'ready' : 'pending';
    },
    () => 'pending',
  );
}

interface StorageStatus extends StorageEstimateInfo {
  persisted: boolean | null;
}

export function StorageSection() {
  const t = useTranslations('storage');
  const services = useServices();
  const format = useFormat();
  const showError = useErrorToast();
  const sectionId = useId();
  const offline = useOfflineState();
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const records = useLiveQuery(async (svc) => {
    const { repos } = svc;
    const lists = await Promise.all([
      repos.accounts.list(),
      repos.categories.list(),
      repos.transactions.list(),
      repos.budgets.list(),
      repos.recurringRules.list(),
      repos.templates.list(),
      repos.people.list(),
      repos.groups.list(),
      repos.sharedExpenses.list(),
      repos.settlements.list(),
    ]);
    return lists.reduce((total, list) => total + list.length, 0);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([services.storage.isPersisted(), services.storage.estimate()])
      .then(([persisted, estimate]) => {
        if (!cancelled) setStatus({ persisted, ...estimate });
      })
      .catch(() => {
        if (!cancelled) setStatus({ persisted: null, usage: null, quota: null });
      });
    return () => {
      cancelled = true;
    };
  }, [services, refresh]);

  async function requestPersistence() {
    setRequesting(true);
    try {
      const granted = await services.storage.requestPersistence();
      if (granted) toast.success(t('granted'));
      else toast(t('denied'), { duration: 8000 });
      setRefresh((value) => value + 1);
    } catch (error) {
      showError(error);
    } finally {
      setRequesting(false);
    }
  }

  const usage =
    status?.usage != null && status.quota != null && status.quota > 0
      ? {
          text: t('usage', {
            used: formatBytes(status.usage, format.numberLocale),
            quota: formatBytes(status.quota, format.numberLocale),
          }),
          ratio: status.usage / status.quota,
        }
      : null;

  return (
    <SettingsSection id={sectionId} title={t('title')}>
      <SettingsRow
        label={t('offlineLabel')}
        hint={
          offline === 'ready'
            ? t('offlineReady')
            : offline === 'pending'
              ? t('offlinePending')
              : t('offlineUnsupported')
        }
      >
        <StatusIcon state={offline === 'ready' ? 'ok' : offline === 'pending' ? 'busy' : 'warn'}>
          {offline === 'ready' ? (
            <CloudCheck />
          ) : offline === 'pending' ? (
            <LoaderCircle />
          ) : (
            <CloudOff />
          )}
        </StatusIcon>
      </SettingsRow>

      <SettingsRow
        label={t('persistenceLabel')}
        hint={
          status === null
            ? t('checking')
            : status.persisted === true
              ? t('persisted')
              : status.persisted === false
                ? t('notPersisted')
                : t('unsupported')
        }
      >
        {status?.persisted === false ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={requesting}
            onClick={() => void requestPersistence()}
          >
            <ShieldCheck />
            {t('request')}
          </Button>
        ) : (
          <StatusIcon state={status?.persisted ? 'ok' : 'warn'}>
            {status?.persisted ? <ShieldCheck /> : <ShieldExclamationPoint />}
          </StatusIcon>
        )}
      </SettingsRow>

      <SettingsRow
        label={t('usageLabel')}
        hint={
          <span className="grid gap-1.5">
            <span>{usage ? usage.text : status === null ? t('checking') : t('usageUnknown')}</span>
            {usage ? <Progress value={usage.ratio} label={usage.text} className="h-1.5" /> : null}
            {records !== undefined ? <span>{t('records', { count: records })}</span> : null}
          </span>
        }
      >
        <StatusIcon state="neutral">
          <HardDrive />
        </StatusIcon>
      </SettingsRow>
    </SettingsSection>
  );
}

function StatusIcon({
  state,
  children,
}: {
  state: 'ok' | 'warn' | 'busy' | 'neutral';
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={
        state === 'ok'
          ? 'grid size-9 place-items-center rounded-full bg-positive/12 text-positive [&_svg]:size-5'
          : state === 'warn'
            ? 'grid size-9 place-items-center rounded-full bg-warning/15 text-warning [&_svg]:size-5'
            : state === 'busy'
              ? 'grid size-9 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5 [&_svg]:animate-spin'
              : 'grid size-9 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5'
      }
    >
      {children}
    </span>
  );
}
