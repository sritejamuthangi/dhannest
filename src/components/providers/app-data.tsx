'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Account, AppSettings, Category, Group, Person } from '@/core/domain';
import { primarySelf, selfIdsOf } from '@/core/services';
import { useLiveQuery } from '@/hooks/use-live-query';

export interface AppData {
  settings: AppSettings;
  /** Alive accounts sorted by user order (archived included, flagged). */
  accounts: Account[];
  categories: Category[];
  people: Person[];
  groups: Group[];
  /** Lookup maps include soft-deleted records so history still shows names. */
  accountsById: Map<string, Account>;
  categoriesById: Map<string, Category>;
  peopleById: Map<string, Person>;
  groupsById: Map<string, Group>;
  selfIds: Set<string>;
  /** The main "me" record (oldest). Inside a group use `groupSelfId(group, selfIds)` instead. */
  self: Person | undefined;
}

const AppDataContext = createContext<AppData | null>(null);

/** Live settings + small reference tables used across the app (names, colors, icons). */
export function AppDataProvider({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const raw = useLiveQuery(async (services) => {
    const [settings, accounts, categories, people, groups] = await Promise.all([
      services.settings.get(),
      services.repos.accounts.list({ includeDeleted: true }),
      services.repos.categories.list({ includeDeleted: true }),
      services.repos.people.list({ includeDeleted: true }),
      services.repos.groups.list({ includeDeleted: true }),
    ]);
    return { settings, accounts, categories, people, groups };
  }, []);

  const value = useMemo<AppData | null>(() => {
    if (!raw) return null;
    const alive = <T extends { deletedAt: string | null }>(rows: T[]) =>
      rows.filter((row) => !row.deletedAt);
    const people = alive(raw.people).sort(
      (a, b) => Number(b.isSelf) - Number(a.isSelf) || a.name.localeCompare(b.name),
    );
    return {
      settings: raw.settings,
      accounts: alive(raw.accounts).sort((a, b) => a.sortOrder - b.sortOrder),
      categories: alive(raw.categories).sort((a, b) => a.sortOrder - b.sortOrder),
      people,
      groups: alive(raw.groups).sort((a, b) => a.name.localeCompare(b.name)),
      accountsById: new Map(raw.accounts.map((row) => [row.id, row])),
      categoriesById: new Map(raw.categories.map((row) => [row.id, row])),
      peopleById: new Map(raw.people.map((row) => [row.id, row])),
      groupsById: new Map(raw.groups.map((row) => [row.id, row])),
      selfIds: selfIdsOf(raw.people),
      self: primarySelf(people),
    };
  }, [raw]);

  if (!value) return <>{fallback}</>;
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppData {
  const value = useContext(AppDataContext);
  if (!value) throw new Error('useAppData must be used inside <AppDataProvider>');
  return value;
}

export function useSettings(): AppSettings {
  return useAppData().settings;
}
