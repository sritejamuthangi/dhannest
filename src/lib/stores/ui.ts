'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { TransactionType } from '@/core/domain';

/** How the fast-entry sheet should open. */
export interface EntryPreset {
  type?: TransactionType;
  split?: boolean;
  templateId?: string;
  editTransactionId?: string;
  editSharedExpenseId?: string;
  groupId?: string;
  personIds?: string[];
  text?: string;
  repeatLast?: boolean;
}

/** A link that arrived in the URL fragment: a group snapshot or a live-group invite. */
export interface SharedLinkTarget {
  kind: 'snapshot' | 'invite';
  payload: string;
}

export interface SharedRecordTarget {
  kind: 'expense' | 'settlement';
  id: string;
  view?: 'detail' | 'edit' | 'delete';
}

interface UiState {
  entryOpen: boolean;
  entryPreset: EntryPreset;
  /** Bumps every time the entry sheet opens so forms can reset. */
  entryNonce: number;
  openEntry: (preset?: EntryPreset) => void;
  closeEntry: () => void;
  sharedRecord: SharedRecordTarget | null;
  openSharedRecord: (target: SharedRecordTarget) => void;
  closeSharedRecord: () => void;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  /** A shared-group link waiting to be previewed (memory only, never persisted). */
  sharedLink: SharedLinkTarget | null;
  openSharedLink: (link: SharedLinkTarget) => void;
  closeSharedLink: () => void;
  /** Guided tour (device-local; remembered in localStorage). */
  tourOpen: boolean;
  tourDone: boolean;
  startTour: () => void;
  endTour: () => void;
  /** null = automatic (collapsed on tablets, expanded on laptops). */
  sidebarCollapsed: boolean | null;
  setSidebarCollapsed: (collapsed: boolean | null) => void;
  searchFocusNonce: number;
  requestSearchFocus: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      entryOpen: false,
      entryPreset: {},
      entryNonce: 0,
      openEntry: (preset = {}) =>
        set((state) => ({
          entryOpen: true,
          entryPreset: preset,
          entryNonce: state.entryNonce + 1,
        })),
      closeEntry: () => set({ entryOpen: false }),
      sharedRecord: null,
      openSharedRecord: (sharedRecord) => set({ sharedRecord, entryOpen: false }),
      closeSharedRecord: () => set({ sharedRecord: null }),
      paletteOpen: false,
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      sharedLink: null,
      openSharedLink: (sharedLink) => set({ sharedLink, entryOpen: false, paletteOpen: false }),
      closeSharedLink: () => set({ sharedLink: null }),
      tourOpen: false,
      tourDone: false,
      startTour: () => set({ tourOpen: true }),
      endTour: () => set({ tourOpen: false, tourDone: true }),
      sidebarCollapsed: null,
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      searchFocusNonce: 0,
      requestSearchFocus: () => set((state) => ({ searchFocusNonce: state.searchFocusNonce + 1 })),
    }),
    {
      name: 'dhannest:ui',
      // Only layout preferences are persisted (never financial data).
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        tourDone: state.tourDone,
      }),
    },
  ),
);
