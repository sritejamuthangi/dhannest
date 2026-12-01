'use client';

import {
  CloudCheck,
  CloudDownload,
  CloudOff,
  CloudUpload,
  LoaderCircle,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { BackupError } from '@/core/backup/errors';
import { type BackupDocument, type RestoreMode } from '@/core/backup/format';
import type { DriveBackupFile } from '@/core/repositories';
import { APP_VERSION } from '@/config/app';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input, NativeSelect } from '@/components/ui/form';
import { SettingsRow, SettingsSection } from '@/features/settings/settings-ui';
import { useFormat } from '@/hooks/use-format';
import { useServices } from '@/hooks/use-live-query';
import { formatBytes } from '@/lib/utils';
import { useDriveError } from './use-drive-error';
import type { ReactNode } from 'react';

/**
 * Settings > Google Drive backup: connect the private Drive app folder, back up now, restore or
 * delete an existing backup. The archive is always created on the device first and uploaded (or
 * downloaded) encrypted only when the user set a password.
 */
export function DriveSection() {
  const t = useTranslations('drive');
  const backup = useTranslations('backup');
  const common = useTranslations('common');
  const services = useServices();
  const errorText = useDriveError();
  const format = useFormat();
  const sectionId = useId();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [backups, setBackups] = useState<DriveBackupFile[]>([]);
  const [error, setError] = useState('');

  // Load Google sign-in ahead of time: popups must open directly from the click.
  useEffect(() => {
    if (services.drive.isConfigured()) void services.drive.prepare().catch(() => undefined);
  }, [services]);

  const refresh = useCallback(async () => {
    try {
      const files = await services.drive.listBackups();
      setBackups(files);
      setConnected(true);
    } catch (cause) {
      setError(errorText(cause));
    }
  }, [services, errorText]);

  const [password, setPassword] = useState('');
  const [restoreFile, setRestoreFile] = useState<DriveBackupFile | null>(null);
  const [restoreBytes, setRestoreBytes] = useState<Uint8Array | null>(null);
  const [restoreDocument, setRestoreDocument] = useState<BackupDocument | null>(null);
  const [restoreLocked, setRestoreLocked] = useState(false);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DriveBackupFile | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function handleConnect() {
    setBusy(true);
    setError('');
    try {
      await services.drive.connect();
      setConnected(true);
      await refresh();
      toast.success(t('connected'));
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    setBusy(true);
    setError('');
    try {
      await services.drive.disconnect();
      setConnected(false);
      setBackups([]);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleBackUp() {
    setBusy(true);
    setError('');
    try {
      const { exportedAt } = await services.drive.backUpNow({
        appVersion: APP_VERSION,
        password: password || undefined,
      });
      await services.settings.update({ lastBackupAt: exportedAt });
      toast.success(t('backedUp'));
      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(file: DriveBackupFile) {
    setBusy(true);
    setError('');
    setRestoreFile(file);
    setRestoreDocument(null);
    setRestoreLocked(false);
    setRestorePassword('');
    try {
      const { bytes } = await services.drive.downloadBackup(file.id);
      setRestoreBytes(bytes);
      const document = await services.backup.inspect(bytes);
      setRestoreDocument(document);
    } catch (cause) {
      if (cause instanceof BackupError && cause.code === 'passwordRequired') {
        setRestoreLocked(true);
      } else {
        setError(errorText(cause));
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmRestore() {
    if (!restoreBytes) return;
    setBusy(true);
    setError('');
    try {
      let document = restoreDocument;
      if (restoreLocked) {
        document = await services.backup.inspect(restoreBytes, restorePassword);
        setRestoreDocument(document);
      }
      if (!document) return;
      await services.backup.restore(document, restoreMode);
      toast.success(restoreMode === 'replace' ? backup('restored') : backup('merged'));
      setRestoreConfirmOpen(false);
      setRestoreFile(null);
      setRestoreBytes(null);
      setRestoreDocument(null);
      setRestoreLocked(false);
      setRestorePassword('');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setError('');
    try {
      await services.drive.deleteBackup(deleteTarget.id);
      toast.success(t('deleted'));
      setDeleteTarget(null);
      await refresh();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setDeleteBusy(false);
    }
  }

  if (!services.drive.isConfigured()) {
    return (
      <SettingsSection id={sectionId} title={t('title')}>
        <SettingsRow label={t('notConfigured')}>
          <StatusIcon state="neutral">
            <CloudOff />
          </StatusIcon>
        </SettingsRow>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection id={sectionId} title={t('title')}>
      {connected ? (
        <>
          <SettingsRow label={t('connected')} hint={t('body')}>
            <StatusIcon state="ok">
              <CloudCheck />
            </StatusIcon>
          </SettingsRow>
          <SettingsRow label={t('backupNow')} hint={t('encryptHint')}>
            <Button
              variant="gradient"
              size="sm"
              disabled={busy}
              onClick={() => void handleBackUp()}
            >
              {busy ? <LoaderCircle /> : <CloudUpload />}
              {busy ? t('backingUp') : t('backupNow')}
            </Button>
          </SettingsRow>
          <Field label={backup('password')} hint={backup('passwordHint')}>
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                maxLength={1024}
                disabled={busy}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </Field>
          <SettingsRow label={t('list')}>
            {backups.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('empty')}</p>
            ) : (
              <ul className="grid w-full gap-2">
                {backups.map((file) => (
                  <li
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl border border-border/60 bg-surface/60 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{file.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {t('size', { size: formatBytes(file.sizeBytes, format.locale) })} ·{' '}
                        {format.timestamp(file.modifiedTime)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleRestore(file)}
                      >
                        <CloudDownload />
                        {t('restore')}
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busy}
                        onClick={() => setDeleteTarget(file)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SettingsRow>
          <SettingsRow label={t('disconnect')}>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void handleDisconnect()}
            >
              {t('disconnect')}
            </Button>
          </SettingsRow>
        </>
      ) : (
        <SettingsRow label={t('connect')}>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void handleConnect()}
          >
            <CloudUpload />
            {t('connect')}
          </Button>
        </SettingsRow>
      )}

      {restoreFile ? (
        <section className="grid gap-3 rounded-2xl border border-border/60 bg-surface/60 p-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <CloudDownload className="size-5 text-primary" aria-hidden="true" />
            {t('list')}
          </h3>
          <p className="text-xs text-muted-foreground">{restoreFile.name}</p>
          {restoreLocked ? (
            <Field label={backup('password')} hint={backup('encrypted')}>
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  autoComplete="current-password"
                  maxLength={1024}
                  disabled={busy}
                  value={restorePassword}
                  onChange={(event) => setRestorePassword(event.target.value)}
                />
              )}
            </Field>
          ) : null}
          <Field
            label={backup('restoreMode')}
            hint={backup(restoreMode === 'replace' ? 'replaceHint' : 'mergeHint')}
          >
            {(props) => (
              <NativeSelect
                {...props}
                value={restoreMode}
                disabled={busy}
                onChange={(event) =>
                  setRestoreMode(event.target.value === 'replace' ? 'replace' : 'merge')
                }
              >
                <option value="merge">{backup('merge')}</option>
                <option value="replace">{backup('replace')}</option>
              </NativeSelect>
            )}
          </Field>
          <Button
            variant={restoreMode === 'replace' ? 'destructive' : 'gradient'}
            className="w-full"
            disabled={busy}
            onClick={() => setRestoreConfirmOpen(true)}
          >
            {busy ? backup('restoring') : backup(restoreMode)}
          </Button>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="px-1 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title={t('deleteTitle')}
        description={t('body')}
        confirmLabel={deleteBusy ? t('backingUp') : common('delete')}
        destructive
        busy={deleteBusy}
        onConfirm={() => void handleDelete()}
      />
      <ConfirmDialog
        open={restoreConfirmOpen}
        onOpenChange={() => {
          if (!busy) setRestoreConfirmOpen(false);
        }}
        title={
          restoreMode === 'replace' ? backup('replaceConfirmTitle') : backup('mergeConfirmTitle')
        }
        description={
          restoreMode === 'replace' ? backup('replaceConfirmBody') : backup('mergeConfirmBody')
        }
        confirmLabel={busy ? backup('restoring') : backup(restoreMode)}
        destructive={restoreMode === 'replace'}
        busy={busy}
        onConfirm={() => void confirmRestore()}
      />
    </SettingsSection>
  );
}

function StatusIcon({
  state,
  children,
}: {
  state: 'ok' | 'warn' | 'neutral';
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
            : 'grid size-9 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5'
      }
    >
      {children}
    </span>
  );
}
