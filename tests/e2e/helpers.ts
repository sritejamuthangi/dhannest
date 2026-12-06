import { expect, type Page } from '@playwright/test';

export async function onboardWithSamples(page: Page) {
  await page.goto('/en/app');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByLabel('Currency', { exact: true }).selectOption('INR');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Sri');
  await page.getByRole('switch', { name: 'Start with sample data?' }).setChecked(true);
  await page.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(page.getByRole('heading', { name: 'What should we call you?' })).toBeHidden({
    timeout: 20000,
  });
}
