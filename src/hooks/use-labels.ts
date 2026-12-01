'use client';

import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import type { Account, Category, Person } from '@/core/domain';
import { splitTriggerWords } from '@/core/services/quick-entry';
import { useAppData } from '@/components/providers/app-data';

type CategoryDefaultKey = 'food';
type CategoryKeywordKey = 'food';
type AccountDefaultKey = 'cash';

/**
 * Display names for records. Default categories/accounts store a translation key and are named
 * in the current language at render time; stored data is never rewritten on language change.
 */
export function useLabels() {
  const tCategories = useTranslations('categories');
  const tAccounts = useTranslations('accounts');
  const tPeople = useTranslations('people');
  const { categoriesById, accountsById, peopleById } = useAppData();

  return useMemo(() => {
    const categoryName = (category: Category | undefined | null): string => {
      if (!category) return tCategories('uncategorized');
      if (category.name) return category.name;
      const key = `defaults.${category.nameKey ?? ''}`;
      return category.nameKey && tCategories.has(key as `defaults.${CategoryDefaultKey}`)
        ? tCategories(key as `defaults.${CategoryDefaultKey}`)
        : tCategories('uncategorized');
    };
    /** Smart-entry words for default categories in the current language (never stored). */
    const categoryKeywords = (category: Category): string[] => {
      if (!category.nameKey) return [];
      const key = `keywords.${category.nameKey}`;
      return tCategories.has(key as `keywords.${CategoryKeywordKey}`)
        ? splitTriggerWords(tCategories(key as `keywords.${CategoryKeywordKey}`))
        : [];
    };
    const accountName = (account: Account | undefined | null): string => {
      if (!account) return '—';
      if (account.name) return account.name;
      const key = `defaultNames.${account.nameKey ?? ''}`;
      return account.nameKey && tAccounts.has(key as `defaultNames.${AccountDefaultKey}`)
        ? tAccounts(key as `defaultNames.${AccountDefaultKey}`)
        : tAccounts(`types.${account.type}`);
    };
    const personName = (person: Person | undefined | null): string => {
      if (!person) return '—';
      if (person.isSelf) return tPeople('you');
      return person.name;
    };
    return {
      categoryName,
      categoryKeywords,
      accountName,
      personName,
      category: (id: string | null | undefined) =>
        categoryName(id ? categoriesById.get(id) : undefined),
      categoryIcon: (id: string | null | undefined): string =>
        (id ? categoriesById.get(id)?.icon : undefined) ?? 'tag',
      categoryColor: (id: string | null | undefined): string =>
        (id ? categoriesById.get(id)?.color : undefined) ?? 'slate',
      account: (id: string | null | undefined) =>
        accountName(id ? accountsById.get(id) : undefined),
      person: (id: string | null | undefined) => personName(id ? peopleById.get(id) : undefined),
    };
  }, [tCategories, tAccounts, tPeople, categoriesById, accountsById, peopleById]);
}
