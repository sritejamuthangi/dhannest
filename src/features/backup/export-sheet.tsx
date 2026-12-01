'use client';

import { Download, LockKeyhole } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/controls';
import { Field, Input } from '@/components/ui/form';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { APP_VERSION } from '@/config/app';
import { useServices } from '@/hooks/use-live-query';
import { downloadBlob } from '@/lib/utils';
import { useBackupError } from './use-backup-error';

export function ExportBackupSheet({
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
        <ExportForm busy={busy} setBusy={setBusy} onClose={() => onOpenChange(false)} />
      ) : null}
    </Sheet>
  );
}

function ExportForm({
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
  const errorText = useBackupError();
  const services = useServices();
  const id = useId();
  const [protectedFile, setProtectedFile] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');

  async function save() {
    if (busy) return;
    if (protectedFile && password.length < 8) {
      setError(t('passwordTooShort'));
      return;
    }
    if (protectedFile && password !== confirm) {
      setError(t('passwordMismatch'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const backup = await services.backup.export({
        appVersion: APP_VERSION,
        password: protectedFile ? password : undefined,
      });
      downloadBlob(
        new Blob([new Uint8Array(backup.bytes)], { type: 'application/zip' }),
        backup.filename,
      );
      await services.settings.update({ lastBackupAt: backup.exportedAt });
      toast.success(t('exported'));
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={t('exportTitle')}
      description={t('exportBody')}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button variant="gradient" className="flex-1" disabled={busy} onClick={() => void save()}>
            <Download />
            {busy ? t('exporting') : t('exportTitle')}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4" aria-busy={busy}>
        <div className="flex items-center gap-3 rounded-2xl bg-primary-soft p-3">
          <LockKeyhole className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <label htmlFor={id} className="flex-1 text-sm font-medium">
            {t('encrypt')}
          </label>
          <Switch
            id={id}
            checked={protectedFile}
            disabled={busy}
            onCheckedChange={setProtectedFile}
          />
        </div>
        {protectedFile ? (
          <>
            <Field label={t('password')} hint={t('passwordHint')}>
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
            <Field label={t('passwordConfirm')}>
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  autoComplete="new-password"
                  maxLength={1024}
                  disabled={busy}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              )}
            </Field>
          </>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </SheetContent>
  );
}
