import { expect, test, type Page } from '@playwright/test';
import { onboardEmpty } from './helpers';

async function expense(page: Page, title: string, amount: number, date: string) {
  await page.getByTestId('quick-add').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Describe it' }).fill(`${title} ${amount}`);
  await dialog.getByLabel('Date', { exact: true }).fill(date);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('completed months get one automatic statement and never duplicate', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-04-02T12:00:00Z'));
  await onboardEmpty(page);
  await expense(page, 'March rent', 500, '2026-03-10');

  // Opening the app in a new month saves the previous month once.
  await page.clock.setFixedTime(new Date('2026-05-02T12:00:00Z'));
  await page.goto('/en/app');
  await page.goto('/en/app/statements');
  const card = page.getByTestId('statement-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('March 2026');
  await expect(card).toContainText('₹500.00');

  // Later months skip the existing snapshot instead of creating another one.
  await page.clock.setFixedTime(new Date('2026-06-02T12:00:00Z'));
  await page.goto('/en/app');
  await page.goto('/en/app/statements');
  await expect(page.getByTestId('statement-card')).toHaveCount(1);
});

test('statements save a printable snapshot that can be reopened, printed and deleted', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-03-15T12:00:00Z'));
  await onboardEmpty(page);
  await expense(page, 'Coffee', 100, '2026-03-10');
  await expense(page, 'Taxi', 50, '2026-03-12');

  // Save the current month from Reports, then jump straight to the saved copy.
  await page.getByTestId('tab-bar').getByRole('link', { name: 'Reports' }).click();
  await page.getByRole('button', { name: 'Save statement', exact: true }).click();
  await expect(page.getByText('Statement saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View', exact: true }).click();

  const document = page.getByRole('article', { name: 'Statement: March 2026' });
  await expect(document).toBeVisible();
  await expect(document).toContainText('Mar 1, 2026 – Mar 31, 2026');
  await expect(document).toContainText('2 entries');
  await expect(document).toContainText('₹150.00');
  await expect(document).toContainText('Coffee');
  await expect(document).toContainText('Taxi');

  // "Save as PDF" builds and downloads a real PDF, not just the print dialog.
  const pdfDownload = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Save as PDF', exact: true }).click();
  const download = await pdfDownload;
  expect(download.suggestedFilename()).toMatch(/March 2026-2026-03-01-2026-03-31\.pdf$/);
  expect(await download.path()).toBeTruthy();
  await expect(page.getByText("Couldn't create the PDF", { exact: false })).toHaveCount(0);

  // The archive survives a reload and keeps the totals frozen in the snapshot.
  await page.goto('/en/app/statements');
  const card = page.getByTestId('statement-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('March 2026');
  await expect(card).toContainText('₹150.00');

  // Delete from the archive list: the page stays put, so the Undo toast can restore it.
  await card.getByRole('button', { name: 'Delete statement: March 2026', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete statement', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete statement', exact: true })
    .click();
  await expect(page.getByText('No statements yet', { exact: true })).toBeVisible();
  await expect(page.getByTestId('statement-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId('statement-card')).toHaveCount(1);

  // Deleting from the detail view stays on the page too, so Undo brings the document back.
  await card.getByRole('link', { name: 'Statement', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Statement: March 2026' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete statement', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete statement', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete statement', exact: true })
    .click();
  await expect(page.getByText('This statement no longer exists.', { exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Statement: March 2026' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Statement: March 2026' })).toBeVisible();

  // The restored snapshot survives a reload of the same detail URL.
  await page.reload();
  await expect(page.getByRole('article', { name: 'Statement: March 2026' })).toBeVisible();
});
