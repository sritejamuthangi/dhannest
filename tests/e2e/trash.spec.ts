import { expect, test } from '@playwright/test';
import { onboardEmpty } from './helpers';

test('deleted records stay recoverable from Settings with their deletion date', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-03-15T12:00:00Z'));
  await onboardEmpty(page);
  await page.goto('/en/app/transactions');

  await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
  const entry = page.getByRole('dialog');
  await entry.getByRole('textbox', { name: 'Describe it' }).fill('Camera 5000');
  await entry.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(entry).toBeHidden();
  await expect(page.getByText('Camera', { exact: true })).toBeVisible();

  // Soft-delete it, then find the tombstone in Settings > Recently deleted.
  await page.getByRole('button', { name: 'More', exact: true }).first().click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Camera', { exact: true })).toBeHidden();

  await page.goto('/en/app/settings');
  await page.getByRole('button', { name: /Review deleted/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Camera', { exact: true })).toBeVisible();
  await expect(sheet.getByText(/^Deleted .*2026/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Restore: Camera', exact: true }).click();
  await expect(page.getByText('Restored', { exact: true })).toBeVisible();

  // The restored record is live again and gone from the trash list.
  await page.goto('/en/app/transactions');
  await expect(page.getByText('Camera', { exact: true })).toBeVisible();
  await page.goto('/en/app/settings');
  await page.getByRole('button', { name: /Review deleted/ }).click();
  await expect(page.getByText('Nothing deleted recently', { exact: true })).toBeVisible();
});
