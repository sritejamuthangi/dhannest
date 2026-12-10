import { expect, test, type Page } from '@playwright/test';
import { onboardEmpty } from './helpers';

async function expense(page: Page, amount: number, date: string) {
  await page.getByTestId('quick-add').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Describe it' }).fill(`Groceries ${amount}`);
  await dialog.getByLabel('Date', { exact: true }).fill(date);
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('monthly home resets and reports filter monthly, yearly and custom totals', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-03-15T12:00:00Z'));
  await onboardEmpty(page);
  await expense(page, 100, '2026-03-01');
  await expense(page, 200, '2026-02-28');
  await expense(page, 50, '2025-12-31');
  await page.goto('/en/app');
  const monthCard = page.getByTestId('month-spending');
  const monthRange = page.getByTestId('month-range');
  await expect(monthCard).toContainText('₹100');
  await expect(monthRange).toContainText('Mar 1, 2026');
  await expect(page.getByTestId('lifetime-spending')).toContainText('₹350');
  await expect(page.getByTestId('lifetime-spending')).toContainText('Dec 31, 2025');

  await page.getByTestId('tab-bar').getByRole('link', { name: 'Reports' }).click();
  await expect(page.getByRole('radio', { name: 'Monthly', exact: true })).toBeChecked();
  await expect(page.getByText(/₹100\.00/).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Yearly', exact: true }).click();
  await expect(page.getByLabel('Year', { exact: true })).toHaveValue('2026');
  await expect(page.getByText(/₹300\.00/).first()).toBeVisible();
  await page.getByLabel('Year', { exact: true }).fill('99');
  await expect(page.getByText('Enter a valid year between 1000 and 9999.')).toBeVisible();
  await expect(page.getByText(/valid start and end date/)).toHaveCount(0);
  await page.getByLabel('Year', { exact: true }).fill('2026');
  await page.getByRole('radio', { name: 'Custom', exact: true }).click();
  await page.getByLabel('From', { exact: true }).fill('2026-02-28');
  await page.getByLabel('To', { exact: true }).fill('2026-02-28');
  await expect(page.getByText(/₹200\.00/).first()).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await downloadPromise).suggestedFilename()).toContain('2026-02-28_2026-02-28');
  await page.getByLabel('To', { exact: true }).fill('2026-02-27');
  await expect(page.getByText(/valid start and end date/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();

  await page.clock.setFixedTime(new Date('2026-04-01T00:00:01Z'));
  await page.goto('/en/app');
  await expect(monthCard).toContainText('₹0');
  await expect(monthRange).toContainText('Apr 1, 2026');
  await expect(page.getByTestId('lifetime-spending')).toContainText('₹350');
});

test('budgets persist every period and show each active cycle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-03-15T12:00:00Z'));
  await onboardEmpty(page);
  await expense(page, 100, '2026-03-15');
  await page.goto('/en/app/budgets');
  for (const period of ['weekly', 'monthly', 'yearly', 'custom']) {
    await page.getByRole('button', { name: 'Add budget', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Budget period').selectOption(period);
    await dialog.getByLabel('Spending limit').fill('500');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toBeHidden();
    // Let the "Budget saved" toast dismiss before the next click: it covers the Add budget
    // button, and hovering it (as a retrying click does) pauses its own dismiss timer.
    await page.mouse.move(10, 420);
    await expect(page.getByText('Budget saved', { exact: true })).toBeHidden({ timeout: 15_000 });
  }
  await page.reload();
  await expect(page.getByTestId('budget-card')).toHaveCount(4);
  await page.getByLabel('Budget period').selectOption('weekly');
  await expect(page.getByTestId('budget-card')).toHaveCount(1);
  await expect(page.getByTestId('budget-card')).toContainText('₹100');
  await expect(page.getByTestId('budget-card')).toContainText('Mar 21, 2026');
  await page.getByLabel('Budgets active on').fill('2026-03-22');
  await expect(page.getByTestId('budget-card')).toContainText('₹0');
  await expect(page.getByTestId('budget-card')).toContainText('Mar 28, 2026');
  await page.getByLabel('Budget period').selectOption('custom');
  await expect(page.getByTestId('budget-card')).toHaveCount(0);
});
