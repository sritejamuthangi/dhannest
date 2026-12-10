import { expect, test } from '@playwright/test';
import { onboardEmpty } from './helpers';

test('activity history shows what was added, edited, deleted and can be cleared', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await onboardEmpty(page);
  await page.goto('/en/app/transactions');

  // Add a transaction through smart entry.
  await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
  const entry = page.getByRole('dialog');
  await entry.getByRole('textbox', { name: 'Describe it' }).fill('Coffee 100');
  await entry.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(entry).toBeHidden();
  await expect(page.getByText('Coffee', { exact: true })).toBeVisible();

  // Edit it from the row menu.
  await page.getByRole('button', { name: 'More', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  const edit = page.getByRole('dialog');
  await edit.getByRole('textbox', { name: 'Add a note' }).fill('Coffee with Ravi');
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByText('Coffee with Ravi', { exact: true })).toBeVisible();

  // Delete it (soft delete with a confirmation).
  await page.getByRole('button', { name: 'More', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Coffee with Ravi', { exact: true })).toBeHidden();

  // The history lives under More → Activity.
  await page.goto('/en/app/more');
  await page.getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
  await expect(page.getByText('Today', { exact: true })).toBeVisible();
  await expect(page.getByText('Added transaction', { exact: true })).toBeVisible();
  await expect(page.getByText('Edited transaction', { exact: true })).toBeVisible();
  await expect(page.getByText('Deleted transaction', { exact: true })).toBeVisible();
  await expect(page.locator('time')).toHaveCount(3);

  // Remove one line from the device-local history (financial records are untouched).
  await page
    .getByRole('button', { name: 'Remove entry: Coffee with Ravi', exact: true })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Remove entry', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove entry', exact: true })
    .click();
  await expect(page.getByText('Activity entry removed', { exact: true })).toBeVisible();
  await expect(page.locator('time')).toHaveCount(2);

  // Clearing the list asks for a typed confirmation and leaves financial records alone.
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Clear history', exact: true }).click();
  const clearDialog = page.getByRole('alertdialog');
  await clearDialog.getByLabel('Type clear to confirm', { exact: true }).fill('clear');
  await clearDialog.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(page.getByText('No activity yet', { exact: true })).toBeVisible();
  await expect(page.getByText('Activity history cleared', { exact: true })).toBeVisible();
});
