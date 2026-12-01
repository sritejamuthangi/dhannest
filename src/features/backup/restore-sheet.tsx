'use client';

import { FileArchive, LockKeyhole, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import { BackupError } from '@/core/backup/errors';
import {
  COLLECTIONS,
  MAX_BACKUP_BYTES,
  type BackupDocument,
  type RestoreMode,
} from '@/core/backup/format';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input, NativeSelect } from '@/components/ui/form';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useFormat } from '@/hooks/use-format';
import { useServices } from '@/hooks/use-live-query';
import { formatBytes } from '@/lib/utils';
import { useBackupError } from './use-backup-error';

export function RestoreBackupSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      {open ? (
        <RestoreForm busy={busy} setBusy={setBusy} onClose={() => onOpenChange(false)} />
      ) : null}
    </Sheet>
  );
}

function RestoreForm({
  busy,
  setBusy,
  onClose,
}: {
  busy: boolean;
  setBusy: (value: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations('backup');
  const common = useTranslations('common');
  const format = useFormat();
  const services = useServices();
  const errorText = useBackupError();
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [locked, setLocked] = useState(false);
  const [document, setDocument] = useState<BackupDocument | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');

  async function inspect(selected: File, secret?: string) {
    setBusy(true);
    setError('');
    setDocument(null);
    try {
      if (selected.size > MAX_BACKUP_BYTES) throw new BackupError('tooLarge');
      const bytes = new Uint8Array(await selected.arrayBuffer());
      setDocument(await services.backup.inspect(bytes, secret));
      setLocked(false);
      setPassword('');
    } catch (cause) {
      if (cause instanceof BackupError && cause.code === 'passwordRequired') setLocked(true);
      else setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!document || busy) return;
    setBusy(true);
    setError('');
    try {
      await services.backup.restore(document, mode);
      toast.success(mode === 'replace' ? t('restored') : t('merged'));
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
      setConfirmOpen(false);
    }
  }

  const deleted = document
    ? Object.values(document.data)
        .flat()
        .filter((record) => record.deletedAt).length
    : 0;

  return (
    <>
      <SheetContent
        title={t('importTitle')}
        description={t('importBody')}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              {common('cancel')}
            </Button>
            {document ? (
              <Button
                variant={mode === 'replace' ? 'destructive' : 'gradient'}
                className="flex-1"
                disabled={busy}
                onClick={() => setConfirmOpen(true)}
              >
                <Upload />
                {busy ? t('restoring') : t(mode)}
              </Button>
            ) : locked && file ? (
              <Button
                className="flex-1"
                disabled={busy || !password}
                onClick={() => void inspect(file, password)}
              >
                <LockKeyhole />
                {busy ? t('reading') : t('unlock')}
              </Button>
            ) : null}
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-4" aria-busy={busy}>
          <Field
            label={t('chooseFile')}
            hint={t('sizeLimit', { size: formatBytes(MAX_BACKUP_BYTES, format.locale) })}
          >
            {(props) => (
              <Input
                {...props}
                type="file"
                accept=".zip,application/zip"
                disabled={busy}
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  setFile(selected);
                  setPassword('');
                  setLocked(false);
                  setDocument(null);
                  setError('');
                  if (selected) void inspect(selected);
                }}
              />
            )}
          </Field>
          {locked ? (
            <Field label={t('password')} hint={t('encrypted')}>
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  autoComplete="current-password"
                  maxLength={1024}
                  disabled={busy}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              )}
            </Field>
          ) : null}
          {busy && !document ? (
            <p role="status" className="text-sm text-muted-foreground">
              {t('reading')}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {document ? (
            <>
              <section className="rounded-2xl border border-border/60 bg-surface/60 p-4">
                <h3 className="flex items-center gap-2 font-semibold">
                  <FileArchive className="size-5 text-primary" aria-hidden="true" />
                  {t('previewTitle')}
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('createdAt', { date: format.timestamp(document.exportedAt) })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('appVersion', { version: document.appVersion })}
                </p>
                <ul className="mt-3 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
                  {COLLECTIONS.map((name) => (
                    <li key={name}>{t(`counts.${name}`, { count: document.data[name].length })}</li>
                  ))}
                </ul>
                {deleted > 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t('deletedCount', { count: deleted })}
                  </p>
                ) : null}
              </section>
              <Field
                label={t('restoreMode')}
                hint={mode === 'replace' ? t('replaceHint') : t('mergeHint')}
              >
                {(props) => (
                  <NativeSelect
                    {...props}
                    value={mode}
                    disabled={busy}
                    onChange={(event) =>
                      setMode(event.target.value === 'replace' ? 'replace' : 'merge')
                    }
                  >
                    <option value="merge">{t('merge')}</option>
                    <option value="replace">{t('replace')}</option>
                  </NativeSelect>
                )}
              </Field>
            </>
          ) : null}
        </div>
      </SheetContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(next) => {
          if (!busy) setConfirmOpen(next);
        }}
        title={mode === 'replace' ? t('replaceConfirmTitle') : t('mergeConfirmTitle')}
        description={mode === 'replace' ? t('replaceConfirmBody') : t('mergeConfirmBody')}
        confirmLabel={busy ? t('restoring') : t(mode)}
        destructive={mode === 'replace'}
        busy={busy}
        onConfirm={restore}
      />
    </>
  );
}
