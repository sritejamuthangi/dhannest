'use client';

import { BellRing, CalendarPlus, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { toast } from 'sonner';
import { buildReminderCalendar, isReminderTime, REMINDER_SLOTS } from '@/core/services/reminders';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/form';
import { useHydrated } from '@/hooks/use-media';
import { useReminderStore } from '@/lib/stores/reminders';
import { downloadBlob } from '@/lib/utils';
import {
  requestNotificationPermission,
  useNotificationPermission,
} from '../reminders/notification-permission';
import { showReminderNotification, syncPeriodicReminders } from '../reminders/periodic-sync';
import { SettingsRow, SettingsSection } from './settings-ui';

/** Opt-in daily reminders: three local times, notifications when allowed, and a calendar export. */
export function ReminderSection() {
  const t = useTranslations('reminders');
  const hydrated = useHydrated();
  const enabled = useReminderStore((state) => state.enabled);
  const times = useReminderStore((state) => state.times);
  const setEnabled = useReminderStore((state) => state.setEnabled);
  const setTime = useReminderStore((state) => state.setTime);
  const permission = useNotificationPermission();
  const ids = {
    section: useId(),
    toggle: useId(),
    morning: useId(),
    afternoon: useId(),
    night: useId(),
  };

  // The persisted store rehydrates on the client; avoid a server/client mismatch.
  if (!hydrated) return null;

  const labels = {
    morning: t('morning'),
    afternoon: t('afternoon'),
    night: t('night'),
  };
  const permissionHint = {
    granted: t('notificationsOn'),
    denied: t('notificationsBlocked'),
    default: t('notificationsOff'),
    unsupported: t('notificationsUnsupported'),
  }[permission];

  const toggle = async (checked: boolean) => {
    setEnabled(checked);
    if (!checked) {
      void syncPeriodicReminders(false);
      return;
    }
    if (permission === 'default') {
      const next = await requestNotificationPermission();
      if (next === 'granted') void syncPeriodicReminders(true);
    }
  };

  const allow = async () => {
    const next = await requestNotificationPermission();
    if (next === 'granted') void syncPeriodicReminders(enabled);
  };

  const test = async () => {
    const title = t('testTitle');
    const body = t('testBody');
    const shown = await showReminderNotification(title, body);
    if (!shown) {
      toast(title, {
        description: body,
        icon: <BellRing className="size-4" aria-hidden="true" />,
      });
    }
  };

  const addToCalendar = () => {
    const calendar = buildReminderCalendar(new Date(), times, {
      calendarName: t('calendarName'),
      events: {
        morning: { title: t('slots.morning.title'), description: t('slots.morning.body') },
        afternoon: {
          title: t('slots.afternoon.title'),
          description: t('slots.afternoon.body'),
        },
        night: { title: t('slots.night.title'), description: t('slots.night.body') },
      },
    });
    downloadBlob(
      new Blob([calendar], { type: 'text/calendar;charset=utf-8' }),
      'dhannest-reminders.ics',
    );
    toast.success(t('calendarDownloaded'));
  };

  return (
    <SettingsSection id={ids.section} title={t('sectionTitle')} footer={t('privacyHint')}>
      <SettingsRow label={t('title')} hint={t('hint')} htmlFor={ids.toggle}>
        <Switch id={ids.toggle} checked={enabled} onCheckedChange={toggle} />
      </SettingsRow>
      {enabled ? (
        <>
          {REMINDER_SLOTS.map((slot) => (
            <SettingsRow key={slot} label={labels[slot]} htmlFor={ids[slot]}>
              <Input
                id={ids[slot]}
                type="time"
                value={times[slot]}
                onChange={(event) => {
                  if (isReminderTime(event.target.value)) setTime(slot, event.target.value);
                }}
                className="w-36"
              />
            </SettingsRow>
          ))}
          <SettingsRow label={t('notifications')} hint={permissionHint}>
            {permission === 'default' ? (
              <Button size="sm" variant="secondary" onClick={allow}>
                {t('allowNotifications')}
              </Button>
            ) : null}
            {permission === 'granted' ? (
              <Button size="sm" variant="ghost" onClick={test}>
                <Send className="size-4" aria-hidden="true" />
                {t('test')}
              </Button>
            ) : null}
          </SettingsRow>
          <SettingsRow label={t('calendar')} hint={t('calendarHint')} stacked>
            <Button variant="secondary" onClick={addToCalendar} className="w-full sm:w-auto">
              <CalendarPlus className="size-4" aria-hidden="true" />
              {t('calendarButton')}
            </Button>
          </SettingsRow>
        </>
      ) : null}
    </SettingsSection>
  );
}
