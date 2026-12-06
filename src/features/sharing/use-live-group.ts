'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { SharedGroupError, type Group } from '@/core/domain';
import type { LiveGroupConnection } from '@/core/repositories';
import { useLiveQuery, useServices } from '@/hooks/use-live-query';
import { useSharingError } from './use-sharing-error';

/** Local edits sync this long after the last change. */
const CHANGE_DELAY_MS = 2_000;
/** While the group is on screen, others' changes arrive at least this often. */
const POLL_MS = 90_000;

export interface LiveGroupState {
  /** Live groups are available on this deployment. */
  configured: boolean;
  /** undefined while loading; null = this device isn't connected to a live group. */
  connection: LiveGroupConnection | null | undefined;
  /** Signed in with Google in this session (tokens live in memory only). */
  connected: boolean;
  syncing: boolean;
  /** Manual syncs report success; quiet ones only report problems worth acting on. */
  sync: (options?: { quiet?: boolean }) => Promise<void>;
  /** Interactive Google sign-in (call from a click). */
  connect: () => Promise<boolean>;
  connectDevice: () => Promise<void>;
  /** Owner: create the group's Drive file and connect it. */
  start: (groupId: string) => Promise<LiveGroupConnection>;
  /** Invite a Google account by email. */
  invite: (groupId: string, email: string, message: string) => Promise<string>;
  /** The invite-link token for the group. */
  inviteToken: (groupId: string) => Promise<string>;
  /** Owner: remove sharing. */
  stop: (groupId: string) => Promise<void>;
}

/**
 * Live state of one group on this device, with automatic syncing while the group is open: when it
 * opens, shortly after local changes, when the app comes back to the foreground or online, and
 * every 90 seconds. Background syncs never open a sign-in popup.
 */
export function useLiveGroup(group: Group): LiveGroupState {
  const t = useTranslations('sharedGroups');
  const services = useServices();
  const live = services.sharing.live;
  const sharingError = useSharingError();
  const configured = live.isConfigured();
  const connection = useLiveQuery((svc) => svc.sharing.live.connection(group.id), [group.id]);
  // Latest change to the group's records here; a change schedules a sync.
  const stamp = useLiveQuery(
    async (svc) => {
      const [expenses, settlements] = await Promise.all([
        svc.repos.sharedExpenses.listByGroup(group.id, { includeDeleted: true }),
        svc.repos.settlements.listByGroup(group.id, { includeDeleted: true }),
      ]);
      let latest = '';
      for (const record of [...expenses, ...settlements]) {
        if (record.updatedAt > latest) latest = record.updatedAt;
      }
      return latest;
    },
    [group.id],
  );
  const [connected, setConnected] = useState(() => live.isConnected());
  const [syncing, setSyncing] = useState(false);
  const pulledRef = useRef(false);
  const live$ = Boolean(configured && connection && connected);

  const sync = useCallback(
    async ({ quiet = false }: { quiet?: boolean } = {}) => {
      setSyncing(true);
      try {
        const result = await live.sync(group.id);
        // Pulled records change the stamp; that change needs no sync of its own.
        pulledRef.current = result.pulled > 0;
        if (!quiet) toast.success(t('syncDone'));
      } catch (error) {
        const code = error instanceof SharedGroupError ? error.code : null;
        if (code === 'signedOut') setConnected(false);
        if (code === 'notFound') toast.message(t('noLongerShared', { name: group.name }));
        else if (!quiet || (code !== 'offline' && code !== 'signedOut')) {
          toast.error(sharingError(error));
        }
      } finally {
        setSyncing(false);
      }
    },
    [live, group.id, group.name, t, sharingError],
  );

  const start = useCallback(async (groupId: string) => live.start(groupId), [live]);
  const invite = useCallback(
    async (groupId: string, email: string, message: string) => live.invite(groupId, email, message),
    [live],
  );
  const inviteToken = useCallback(async (groupId: string) => live.inviteToken(groupId), [live]);
  const stop = useCallback(
    async (groupId: string) => {
      await live.stop(groupId);
    },
    [live],
  );

  const connect = useCallback(async () => {
    try {
      await live.connect();
      setConnected(true);
      return true;
    } catch (error) {
      toast.error(sharingError(error));
      return false;
    }
  }, [live, sharingError]);

  const connectDevice = useCallback(async () => {
    try {
      const found = await live.connectDevice(group.id);
      setConnected(live.isConnected());
      if (found) toast.success(t('syncDone'));
      else toast.error(t('connectDeviceMissing'));
    } catch (error) {
      setConnected(live.isConnected());
      toast.error(sharingError(error));
    }
  }, [live, group.id, t, sharingError]);

  // Open (and every reconnect): catch up at once.
  useEffect(() => {
    if (!live$) return;
    const timer = window.setTimeout(() => void sync({ quiet: true }), 0);
    return () => window.clearTimeout(timer);
  }, [live$, sync]);

  // Local changes: sync shortly after the last one.
  const firstStamp = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (stamp === undefined) return;
    if (firstStamp.current === undefined) {
      firstStamp.current = stamp;
      return;
    }
    if (!live$) return;
    if (pulledRef.current) {
      pulledRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => void sync({ quiet: true }), CHANGE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [stamp, live$, sync]);

  // Foreground, back online, and a slow poll while visible.
  useEffect(() => {
    if (!live$) return;
    const wake = () => {
      if (document.visibilityState === 'visible') void sync({ quiet: true });
    };
    const timer = window.setInterval(wake, POLL_MS);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [live$, sync]);

  return {
    configured,
    connection,
    connected,
    syncing,
    sync,
    connect,
    connectDevice,
    start,
    invite,
    inviteToken,
    stop,
  };
}
