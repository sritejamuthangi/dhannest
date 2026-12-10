import { repositoryFor } from '@/core/repositories';
import type { ServiceContext } from '@/core/services/context';
import { decodeBackup, encodeBackup, verifyDocument } from './archive';
import { BackupError } from './errors';
import { COLLECTIONS, type BackupData, type BackupExportOptions, type RestoreMode } from './format';
import { mergeData } from './merge';
import { repairMissingPeople } from './repair';
import { validateData } from './validate';

/** Called inside the unit of work: all tables reflect one consistent point in time. */
async function readData(ctx: ServiceContext): Promise<BackupData> {
  const { repos } = ctx;
  const options = { includeDeleted: true };
  const [
    accounts,
    categories,
    transactions,
    budgets,
    recurringRules,
    templates,
    people,
    groups,
    sharedExpenses,
    settlements,
    statements,
    settings,
  ] = await Promise.all([
    repos.accounts.list(options),
    repos.categories.list(options),
    repos.transactions.list(options),
    repos.budgets.list(options),
    repos.recurringRules.list(options),
    repos.templates.list(options),
    repos.people.list(options),
    repos.groups.list(options),
    repos.sharedExpenses.list(options),
    repos.settlements.list(options),
    repos.statements.list(options),
    repos.settings.get(),
  ]);
  return {
    accounts,
    categories,
    transactions,
    budgets,
    recurringRules,
    templates,
    people,
    groups,
    sharedExpenses,
    settlements,
    statements,
    settings: settings ? [settings] : [],
  };
}

export function createBackupService(ctx: ServiceContext) {
  return {
    async export(options: BackupExportOptions) {
      const exportedAt = ctx.clock.now().toISOString();
      const data = await ctx.uow.run(async () => {
        const current = await readData(ctx);
        // Heal databases damaged by an older purge before they are written to an archive.
        const added = repairMissingPeople(current, exportedAt);
        if (added.length) await ctx.repos.people.bulkPut(added);
        return current;
      });
      const bytes = await encodeBackup(data, exportedAt, options);
      return { bytes, exportedAt, filename: `dhannest-${exportedAt.replace(/[:.]/g, '-')}.zip` };
    },
    inspect: decodeBackup,
    async restore(input: unknown, mode: RestoreMode): Promise<void> {
      if (mode !== 'merge' && mode !== 'replace') throw new BackupError('validation', 'mode');
      // Crypto, decompression and validation precede IndexedDB's transaction lifetime.
      const document = await verifyDocument(input);
      await ctx.uow.run(async () => {
        const data =
          mode === 'merge' ? mergeData(await readData(ctx), document.data) : document.data;
        repairMissingPeople(data, document.exportedAt);
        validateData(data);
        // No async crypto/network work here: a failure rolls back every table together.
        for (const name of COLLECTIONS) {
          const repo = repositoryFor(ctx.repos, name);
          if (mode === 'replace') await repo.clear();
          await repo.bulkPut(data[name]);
        }
        if (mode === 'replace') await ctx.repos.settings.clear();
        const settings = data.settings[0];
        if (settings) await ctx.repos.settings.put(settings);
      });
    },
  };
}
