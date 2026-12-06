'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Person } from '@/core/domain';
import { Avatar } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Field, Input, Label, Textarea } from '@/components/ui/form';
import { ColorPicker } from '@/components/ui/pickers';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useServices } from '@/hooks/use-live-query';

export function PersonSheet({
  open,
  onOpenChange,
  person,
  initialName = '',
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person?: Person | null;
  /** Prefills the name when a friend is created from the quick-entry sheet. */
  initialName?: string;
  onSaved?: (person: Person) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <PersonForm
          key={person?.id ?? `new:${initialName}`}
          person={person ?? null}
          initialName={initialName}
          onSaved={onSaved}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function PersonForm({
  person,
  initialName,
  onSaved,
  onClose,
}: {
  person: Person | null;
  initialName: string;
  onSaved?: (person: Person) => void;
  onClose: () => void;
}) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const services = useServices();
  const showError = useErrorToast();
  const [name, setName] = useState(person?.name ?? initialName);
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [note, setNote] = useState(person?.note ?? '');
  const [color, setColor] = useState(person?.avatarColor ?? 'violet');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error(tErrors('nameRequired'));
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast.error(tErrors('validation'));
      return;
    }
    if (!trimmedEmail && !phone.replace(/\D/g, '').replace(/^0+/, '')) {
      toast.error(tErrors('contactRequired'));
      return;
    }
    setBusy(true);
    try {
      const saved = person
        ? await services.people.update(person.id, {
            name: trimmed,
            phone: phone.trim() || null,
            email: trimmedEmail || null,
            note,
            avatarColor: color,
          })
        : await services.people.create({
            name: trimmed,
            phone: phone.trim() || null,
            email: trimmedEmail || null,
            note,
            avatarColor: color,
          });
      toast.success(t('saved'));
      onSaved?.(saved);
      onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={person ? t('edit') : t('add')}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant="gradient"
            className="flex-[1.4]"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? tCommon('saving') : tCommon('save')}
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={name.trim() || '?'} color={color} size="lg" />
          <p className="text-sm text-muted-foreground">{t('fields.contactHint')}</p>
        </div>
        <Field label={t('fields.name')}>
          {(props) => (
            <Input
              {...props}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              autoComplete="off"
            />
          )}
        </Field>
        <Field label={t('fields.phone')} hint={t('fields.phoneHint')}>
          {(props) => (
            <Input
              {...props}
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              maxLength={32}
              autoComplete="tel"
              placeholder="+91 98765 43210"
            />
          )}
        </Field>
        <Field label={t('fields.email')} hint={t('fields.emailHint')}>
          {(props) => (
            <Input
              {...props}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={200}
              autoComplete="email"
              placeholder="name@example.com"
            />
          )}
        </Field>
        <div className="grid grid-cols-1 gap-2">
          <Label>{tCommon('color')}</Label>
          <ColorPicker value={color} onChange={setColor} label={tCommon('color')} />
        </div>
        <Field label={t('fields.note')}>
          {(props) => (
            <Textarea
              {...props}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={2}
            />
          )}
        </Field>
      </div>
    </SheetContent>
  );
}
