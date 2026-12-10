import { CURRENT_SCHEMA_VERSION, type Person } from '@/core/domain';
import type { BackupData } from './format';

/**
 * Older versions of the danger-zone purge could hard-delete a friend that a live shared expense
 * still referenced, which made those backups fail validation (`sharedExpenses.people`). Keep
 * importing such archives by restoring a tombstone placeholder for each missing participant.
 * The placeholder has no name or contact details, so it only preserves history and balances.
 */
export function repairMissingPeople(data: BackupData, at: string): Person[] {
  const known = new Set(data.people.map((person) => person.id));
  const missing = new Set<string>();
  const add = (id: string | null | undefined) => {
    if (id && !known.has(id)) missing.add(id);
  };

  for (const group of data.groups) for (const id of group.memberIds) add(id);
  for (const template of data.templates) for (const id of template.personIds) add(id);
  for (const expense of data.sharedExpenses) {
    add(expense.createdBy);
    for (const payer of expense.payers) add(payer.personId);
    for (const split of expense.splits) add(split.personId);
    for (const input of expense.splitInputs) add(input.personId);
  }
  for (const settlement of data.settlements) {
    add(settlement.fromPersonId);
    add(settlement.toPersonId);
  }

  const added: Person[] = [...missing].map((id) => ({
    id,
    createdAt: at,
    updatedAt: at,
    deletedAt: at,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    name: '',
    note: '',
    avatarColor: 'slate',
    isSelf: false,
    phone: null,
    email: null,
  }));
  data.people.push(...added);
  return added;
}
