import { isCurrencyCode, DomainError, type CurrencyCode, type IsoDate } from '@/core/domain';
import type { ServiceContext } from './context';
import { DEFAULT_CASH_ACCOUNT_ID } from './defaults';
import type { AccountService } from './accounts';
import type { CategoryService } from './categories';
import type { PeopleService } from './people';
import { loadSampleData, type SampleDeps, type Translate } from './sample-data';
import type { SettingsService } from './settings';

export interface OnboardingInput {
  locale: string;
  currency: CurrencyCode;
  selfName?: string;
  firstDayOfWeek?: number;
  sampleData: boolean;
  translate: Translate;
  today: IsoDate;
}

export function createOnboardingService(
  ctx: ServiceContext,
  deps: SampleDeps & {
    settings: SettingsService;
    categories: CategoryService;
    people: PeopleService;
    accounts: AccountService;
  },
) {
  /**
   * First-run setup: preferences, "me", default categories (stable ids), a Cash account and
   * optional sample data. Safe to call again; it never duplicates defaults.
   */
  async function complete(input: OnboardingInput): Promise<void> {
    if (!isCurrencyCode(input.currency)) throw new DomainError('invalidCurrency');
    await deps.settings.update({
      locale: input.locale,
      primaryCurrency: input.currency,
      ...(input.firstDayOfWeek !== undefined ? { firstDayOfWeek: input.firstDayOfWeek } : {}),
    });
    await deps.people.ensureSelf(input.selfName ?? '');
    await deps.categories.seedDefaults();
    if (!(await ctx.repos.accounts.get(DEFAULT_CASH_ACCOUNT_ID))) {
      await deps.accounts.create(
        { name: '', nameKey: 'cash', type: 'cash', currency: input.currency, color: 'emerald' },
        DEFAULT_CASH_ACCOUNT_ID,
      );
    }
    if (input.sampleData) {
      await loadSampleData(ctx, deps, {
        translate: input.translate,
        currency: input.currency,
        today: input.today,
      });
    }
    await deps.settings.update({
      onboardingCompleted: true,
      lastAccountId: DEFAULT_CASH_ACCOUNT_ID,
    });
  }

  return { complete };
}

export type OnboardingService = ReturnType<typeof createOnboardingService>;
