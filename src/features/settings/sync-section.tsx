'use client';

import { ShieldCheck, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input } from '@/components/ui/form';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { SettingsRow, SettingsSection } from '@/features/settings/settings-ui';
import { useServices } from '@/hooks/use-live-query';
import type { AppServices } from '@/core/services';
import type { SyncConflict, SyncErrorCode } from '@/core/repositories';

type SyncStatus = Awaited<ReturnType<AppServices['sync']['status']>>;

function syncErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code as SyncErrorCode | undefined;
  switch (code) {
    case 'notConfigured':
      return "Google Drive isn't configured.";
    case 'signedOut':
      return 'Sign in to sync.';
    case 'offline':
      return "You're offline. Changes will sync when you're back online.";
    case 'passphraseRequired':
      return 'Enter your sync passphrase to continue.';
    case 'passphraseWrong':
      return "That passphrase can't decrypt your sync data.";
    case 'passphraseTooShort':
      return 'Use at least 8 characters.';
    case 'quota':
      return 'Drive is full.';
    case 'rateLimit':
      return 'Drive is busy. Try again later.';
    default:
      return 'Sync failed.';
  }
}

/** Settings > Sync: sign in, turn sync on/off, sync now, resolve conflicts. */
export function SyncSection() {
  const tCommon = useTranslations('common');
  const tSync = useTranslations('sync');
  const tDrive = useTranslations('drive');
  const services = useServices();
  const sectionId = useId();

  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [enableOpen, setEnableOpen] = useState(false);
  const [enableBusy, setEnableBusy] = useState(false);
  const [encrypt, setEncrypt] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [passphraseOpen, setPassphraseOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableBusy, setDisableBusy] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [resolveBusy, setResolveBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const [st, conflictList] = await Promise.all([
          services.sync.status(),
          services.sync.listConflicts(),
        ]);
        if (mounted) {
          setStatus(st);
          setConflicts(conflictList);
        }
      } catch {
        /* keep stale status */
      }
    })();
    return () => {
      mounted = false;
    };
  }, [services]);

  useEffect(() => {
    if (status?.configured) {
      void services.sync.prepare().catch(() => undefined);
    }
  }, [services, status?.configured]);

  const reload = async () => {
    const [st, conflictList] = await Promise.all([
      services.sync.status(),
      services.sync.listConflicts(),
    ]);
    setStatus(st);
    setConflicts(conflictList);
  };

  async function handleConnect() {
    setError('');
    try {
      await services.sync.connect();
      await reload();
      toast.success(tDrive('connected'));
    } catch (error) {
      setError(syncErrorMessage(error));
    }
  }

  async function handleEnable() {
    setError('');
    try {
      await services.sync.enable({ passphrase: encrypt ? passphrase || undefined : undefined });
      setPassphrase('');
      setEnableOpen(false);
      await reload();
      toast.success(tSync('turnOn'));
    } catch (error) {
      setError(syncErrorMessage(error));
    } finally {
      setEnableBusy(false);
    }
  }

  async function handleDisable() {
    setError('');
    try {
      await services.sync.disable();
      await reload();
      setDisableOpen(false);
    } catch (error) {
      setError(syncErrorMessage(error));
    } finally {
      setDisableBusy(false);
    }
  }

  async function handleSyncNow() {
    setError('');
    try {
      await services.sync.syncNow();
      await reload();
      const next = status;
      if ((next?.conflicts ?? 0) > 0) {
        setConflictOpen(true);
      }
      const pending = next?.pending ?? 0;
      toast.success(
        pending > 0 ? tSync('newActivity', { count: pending }) : tSync('status.synced'),
      );
    } catch (error) {
      setError(syncErrorMessage(error));
    }
  }

  async function handleResolve(conflictId: string, choice: 'mine' | 'theirs') {
    setResolveBusy(true);
    try {
      await services.sync.resolveConflict(conflictId, choice);
      toast.success(tSync('resolved'));
      setConflicts((prev) => prev.filter((c) => c.id !== conflictId));
      await reload();
    } catch (error) {
      setError(syncErrorMessage(error));
    } finally {
      setResolveBusy(false);
    }
  }

  const connected = status?.connected ?? false;
  const enabled = status?.enabled ?? false;
  const configured = status?.configured ?? false;

  return (
    <SettingsSection id={sectionId} title={tSync('title')}>
      <p className="px-4 py-3 text-sm text-muted-foreground">{tSync('body')}</p>

      {!configured ? (
        <SettingsRow label={tDrive('notConfigured')}>
          <span className="text-xs text-muted-foreground">{tSync('status.signedOut')}</span>
        </SettingsRow>
      ) : connected ? (
        <>
          <SettingsRow
            label={tSync('status.synced')}
            hint={
              status?.lastSyncedAt
                ? tSync('lastSynced', { time: status.lastSyncedAt })
                : tSync('firstSyncBody')
            }
          >
            <span className="flex items-center gap-2 text-xs font-medium">
              {enabled ? (
                <ShieldCheck className="size-4 text-positive" />
              ) : (
                <Trash2 className="size-4 text-muted-foreground" />
              )}
              {enabled ? tSync('enabled') : tSync('status.off')}
              {status?.encrypted ? ` · ${tSync('encryptedOn')}` : ` · ${tSync('encryptedOff')}`}
            </span>
          </SettingsRow>
          <SettingsRow label={tSync('pending')} hint={tSync('deviceName')}>
            <Button
              variant="outline"
              size="sm"
              disabled={enableBusy}
              onClick={() => void handleSyncNow()}
            >
              {tSync('syncNow')}
            </Button>
            {(status?.pending ?? 0) > 0 ? (
              <span className="ml-2 text-xs font-medium text-primary">
                {tSync('newActivity', { count: status?.pending ?? 0 })}
              </span>
            ) : null}
          </SettingsRow>
          {status?.needsPassphrase ? (
            <SettingsRow label={tSync('passphraseRequired')} hint={tSync('passphraseHint')}>
              <Button variant="outline" size="sm" onClick={() => setPassphraseOpen(true)}>
                {tSync('passphrase')}
              </Button>
            </SettingsRow>
          ) : null}
          <SettingsRow label={tSync('turnOff')} hint={tSync('turnOffBody')}>
            <Button
              variant="destructive"
              size="sm"
              disabled={disableBusy}
              onClick={() => setDisableOpen(true)}
            >
              {disableBusy ? tSync('status.syncing') : tSync('turnOff')}
            </Button>
          </SettingsRow>
          {status?.lastError ? (
            <p role="alert" className="px-4 py-2 text-sm text-destructive">
              {syncErrorMessage(status.lastError)}
            </p>
          ) : null}
        </>
      ) : (
        <SettingsRow label={tSync('status.signedOut')}>
          <Button
            variant="outline"
            size="sm"
            disabled={enableBusy}
            onClick={() => void handleConnect()}
          >
            {tSync('turnOn')}
          </Button>
        </SettingsRow>
      )}

      {error ? (
        <p role="alert" className="px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Sheet open={passphraseOpen} onOpenChange={setPassphraseOpen}>
        <SheetContent title={tSync('passphraseRequired')} description={tSync('passphraseHint')}>
          <Field label={tSync('passphrase')}>
            {({ ...props }) => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                maxLength={1024}
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
              />
            )}
          </Field>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setPassphraseOpen(false)}>
              {tCommon('cancel')}
            </Button>
            <Button
              variant="gradient"
              size="sm"
              disabled={enableBusy}
              onClick={() => void handleEnable()}
            >
              {enableBusy ? tSync('status.syncing') : tSync('turnOn')}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={enableOpen}
        onOpenChange={setEnableOpen}
        title={tSync('enableTitle')}
        description={tSync('enableBody')}
        confirmLabel={enableBusy ? tSync('status.syncing') : tSync('turnOn')}
        acknowledgement={
          <>
            <label className="flex cursor-pointer items-center gap-2 select-none">
              <input
                type="checkbox"
                checked={encrypt}
                onChange={(event) => setEncrypt(event.target.checked)}
                className="size-4 shrink-0"
              />
              {tSync('turnOnToggle')}
            </label>
            <p className="mt-1 text-xs text-muted-foreground">{tSync('encryptionHint')}</p>
          </>
        }
        destructive
        busy={enableBusy}
        onConfirm={() => {
          setEnableBusy(true);
          void handleEnable();
        }}
      />
      <ConfirmDialog
        open={disableOpen}
        onOpenChange={setDisableOpen}
        title={tSync('turnOffTitle')}
        description={tSync('turnOffBody')}
        confirmLabel={disableBusy ? tSync('status.syncing') : tSync('turnOff')}
        destructive
        busy={disableBusy}
        onConfirm={() => {
          setDisableBusy(true);
          void handleDisable();
        }}
      />
      <Sheet open={conflictOpen && conflicts.length > 0} onOpenChange={setConflictOpen}>
        <SheetContent title={tSync('conflictsTitle')} description={tSync('conflictsBody')}>
          <ul className="grid gap-2">
            {conflicts.map((conflict) => (
              <li
                key={conflict.id}
                className="rounded-2xl border border-border/60 bg-surface/60 p-3"
              >
                <p className="text-sm font-medium">
                  {tSync('conflictField', { field: conflict.field })}
                </p>
                <p className="text-xs text-muted-foreground">{conflict.recordId}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={resolveBusy}
                    onClick={() => void handleResolve(conflict.id, 'mine')}
                  >
                    {tSync('keepMine')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={resolveBusy}
                    onClick={() => void handleResolve(conflict.id, 'theirs')}
                  >
                    {tSync('keepTheirs')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </SettingsSection>
  );
}
