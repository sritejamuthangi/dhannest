import {
  newBase,
  SETTINGS_ID,
  settingsSchema,
  type AppSettings,
  type BaseEntity,
} from '@/core/domain';
import type { ServiceContext } from './context';

export type SettingsPatch = Partial<Omit<AppSettings, keyof BaseEntity>>;

export function defaultSettings(now: Date, overrides: SettingsPatch = {}): AppSettings {
  return {
    ...newBase(SETTINGS_ID, now),
    locale: null,
    theme: 'system',
    accent: 'indigo',
    motion: 'system',
    primaryCurrency: 'INR',
    numberGrouping: 'auto',
    firstDayOfWeek: 1,
    reportsMode: 'share',
    lastAccountId: null,
    onboardingCompleted: false,
    budgetAlerts: true,
    backupReminderDays: 30,
    lastBackupAt: null,
    exchangeRates: [],
    showFeedbackButton: true,
    ...overrides,
  };
}

export function createSettingsService(ctx: ServiceContext) {
  const { repos, clock } = ctx;

  async function get(): Promise<AppSettings> {
    return (await repos.settings.get()) ?? defaultSettings(clock.now());
  }

  /** Returns the stored settings, creating defaults on first run. */
  async function ensure(): Promise<AppSettings> {
    const existing = await repos.settings.get();
    if (existing) return existing;
    const created = defaultSettings(clock.now());
    await repos.settings.put(created);
    return created;
  }

  async function update(patch: SettingsPatch): Promise<AppSettings> {
    return ctx.uow.run(async () => {
      const current = await ensure();
      const next = settingsSchema.parse({
        ...current,
        ...patch,
        id: SETTINGS_ID,
        updatedAt: clock.now().toISOString(),
      });
      await repos.settings.put(next);
      return next;
    });
  }

  return { get, ensure, update };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
