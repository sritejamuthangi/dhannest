'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_REMINDER_TIMES,
  type ReminderSlot,
  type ReminderTimes,
} from '@/core/services/reminders';

/**
 * Daily reminder preferences. Device-local on purpose: notification permission, quiet hours and
 * timezone belong to this phone or laptop, not to the user's financial data. Never backed up or
 * synced.
 */
interface ReminderState {
  enabled: boolean;
  times: ReminderTimes;
  setEnabled: (enabled: boolean) => void;
  setTime: (slot: ReminderSlot, time: string) => void;
}

export const useReminderStore = create<ReminderState>()(
  persist(
    (set) => ({
      enabled: false,
      times: { ...DEFAULT_REMINDER_TIMES },
      setEnabled: (enabled) => set({ enabled }),
      setTime: (slot, time) => set((state) => ({ times: { ...state.times, [slot]: time } })),
    }),
    { name: 'dhannest:reminders', version: 1 },
  ),
);
