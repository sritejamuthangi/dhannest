'use client';

import { Check, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { toast } from 'sonner';
import type { CurrencyCode, Group } from '@/core/domain';
import { groupSelfId } from '@/core/services';
import { useAppData } from '@/components/providers/app-data';
import { Avatar, IconTile } from '@/components/ui/display';
import { Button } from '@/components/ui/button';
import { Field, Input, Label } from '@/components/ui/form';
import { ColorPicker, CurrencySelect } from '@/components/ui/pickers';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { useErrorToast } from '@/hooks/use-error-toast';
import { useLabels } from '@/hooks/use-labels';
import { useServices } from '@/hooks/use-live-query';
import { cn } from '@/lib/utils';

export function GroupSheet({
  open,
  onOpenChange,
  group,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group?: Group | null;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? (
        <GroupForm
          key={group?.id ?? 'new'}
          group={group ?? null}
          onClose={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function GroupForm({ group, onClose }: { group: Group | null; onClose: () => void }) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const services = useServices();
  const labels = useLabels();
  const showError = useErrorToast();
  const { people, self, selfIds, settings } = useAppData();
  const friends = people.filter((person) => !person.isSelf);
  // A group shared with me knows me by its own member id; keep that one.
  const meId = (group ? groupSelfId(group, selfIds) : undefined) ?? self?.id;
  const me = people.find((person) => person.id === meId);
  const [name, setName] = useState(group?.name ?? '');
  const [currency, setCurrency] = useState<CurrencyCode>(
    group?.currency ?? settings.primaryCurrency,
  );
  const [memberIds, setMemberIds] = useState<string[]>(() =>
    group
      ? group.memberIds.filter((id) => !selfIds.has(id) && people.some((p) => p.id === id))
      : [],
  );
  const [color, setColor] = useState(group?.color ?? 'violet');
  const [busy, setBusy] = useState(false);

  function toggleMember(id: string) {
    setMemberIds((current) =>
      current.includes(id) ? current.filter((member) => member !== id) : [...current, id],
    );
  }

  async function save() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error(tErrors('nameRequired'));
      return;
    }
    if (memberIds.length === 0) {
      toast.error(tErrors('groupMemberRequired'));
      return;
    }
    setBusy(true);
    try {
      if (group) {
        await services.people.updateGroup(group.id, {
          name: trimmed,
          currency,
          memberIds: meId ? [meId, ...memberIds] : memberIds,
          color,
        });
      } else {
        await services.people.createGroup({
          name: trimmed,
          currency,
          memberIds,
          icon: 'users',
          color,
        });
      }
      toast.success(t('saved'));
      onClose();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={group ? t('editGroup') : t('newGroup')}
      description={t('memberHint')}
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
          <IconTile icon="users" color={color} size="lg" />
          <p className="text-sm text-muted-foreground">{t('memberHint')}</p>
        </div>
        <Field label={t('groupName')}>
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={tCommon('currency')}>
            {(props) => (
              <CurrencySelect
                {...props}
                value={currency}
                onChange={setCurrency}
                include={group ? [group.currency] : undefined}
              />
            )}
          </Field>
          <div className="grid grid-cols-1 gap-2">
            <Label>{tCommon('color')}</Label>
            <ColorPicker value={color} onChange={setColor} label={tCommon('color')} />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2">
          <Label>{t('members')}</Label>
          <div className="flex flex-wrap gap-1.5">
            {me ? (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary-soft py-1 ps-1 pe-3 text-[13px] font-medium text-primary">
                <Avatar
                  name={labels.person(me.id)}
                  color={me.avatarColor}
                  size="sm"
                  className="size-7"
                />
                {labels.person(me.id)}
              </span>
            ) : null}
            {friends.map((person) => {
              const selected = memberIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleMember(person.id)}
                  className={cn(
                    'inline-flex h-9 items-center gap-1.5 rounded-full border py-1 ps-1 pe-3 text-[13px] font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none',
                    selected
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-border bg-surface/60 text-foreground hover:bg-accent',
                  )}
                >
                  <Avatar
                    name={person.name}
                    color={person.avatarColor}
                    size="sm"
                    className="size-7"
                  />
                  {person.name}
                  {selected ? <Check className="size-3.5" /> : null}
                </button>
              );
            })}
          </div>
          {friends.length === 0 ? (
            <p className="text-xs font-medium text-warning">{t('noFriends')}</p>
          ) : null}
        </div>
        {!group ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Users className="size-4" />
            {t('membersCount', { count: memberIds.length + 1 })}
          </p>
        ) : null}
      </div>
    </SheetContent>
  );
}
