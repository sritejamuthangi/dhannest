'use client';

import { useTranslations } from 'next-intl';
import { AlertDialog as AlertPrimitive } from 'radix-ui';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Checkbox } from './controls';
import { Input, Label } from './form';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  destructive?: boolean;
  /** Extra safety: user must type this word to enable confirm. */
  confirmWord?: string;
  confirmWordLabel?: ReactNode;
  /** Extra safety: user must tick this acknowledgement. */
  acknowledgement?: ReactNode;
  busy?: boolean;
  children?: ReactNode;
  onConfirm: () => void | Promise<void>;
}

/**
 * Body lives inside the dialog content, which unmounts on close — so the typed word and
 * checkbox reset automatically every time the dialog opens.
 */
function ConfirmBody({
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = true,
  confirmWord,
  confirmWordLabel,
  acknowledgement,
  busy = false,
  children,
  onConfirm,
}: Omit<ConfirmDialogProps, 'open' | 'onOpenChange'>) {
  const t = useTranslations('common');
  const inputId = useId();
  const [typed, setTyped] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const canConfirm =
    !busy && (!confirmWord || typed.trim() === confirmWord) && (!acknowledgement || acknowledged);

  return (
    <>
      <div className="grid gap-1.5">
        <AlertPrimitive.Title className="text-lg font-semibold tracking-tight">
          {title}
        </AlertPrimitive.Title>
        {description ? (
          <AlertPrimitive.Description className="text-sm text-muted-foreground">
            {description}
          </AlertPrimitive.Description>
        ) : null}
      </div>
      {children}
      {confirmWord ? (
        <div className="grid gap-1.5">
          <Label htmlFor={inputId}>{confirmWordLabel}</Label>
          <Input
            id={inputId}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      ) : null}
      {acknowledgement ? (
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox
            checked={acknowledged}
            onCheckedChange={(value) => setAcknowledged(value === true)}
          />
          <span className="pt-0.5">{acknowledgement}</span>
        </label>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <AlertPrimitive.Cancel asChild>
          <Button variant="secondary" disabled={busy}>
            {cancelLabel ?? t('cancel')}
          </Button>
        </AlertPrimitive.Cancel>
        <Button
          variant={destructive ? 'destructive' : 'default'}
          disabled={!canConfirm}
          onClick={async () => {
            await onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </>
  );
}

/** Accessible confirmation dialog used for every destructive action. */
export function ConfirmDialog({ open, onOpenChange, ...props }: ConfirmDialogProps) {
  return (
    <AlertPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertPrimitive.Portal>
        <AlertPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <AlertPrimitive.Content
          className={cn(
            'fixed start-1/2 top-1/2 z-50 grid max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-3xl glass-strong p-6 depth-float outline-none rtl:translate-x-1/2',
            'duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
          )}
        >
          <ConfirmBody {...props} />
        </AlertPrimitive.Content>
      </AlertPrimitive.Portal>
    </AlertPrimitive.Root>
  );
}
