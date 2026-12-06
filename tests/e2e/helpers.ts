import { expect, type Page } from '@playwright/test';

/** Closes the first-run tour that opens after onboarding. */
export async function skipTour(page: Page) {
  const tour = page.getByTestId('guided-tour');
  await expect(tour).toBeVisible({ timeout: 20000 });
  await tour.getByRole('button', { name: 'Skip tour', exact: true }).click();
  await expect(tour).toBeHidden();
}

/** Completes onboarding with an empty database (no sample data). */
export async function onboardEmpty(page: Page) {
  await page.goto('/en/app');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(page.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });
  await skipTour(page);
}

/** Completes onboarding with sample data (tests that need the demo trip and friends). */
export async function onboardWithSamples(page: Page) {
  await page.goto('/en/app');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByLabel('Currency', { exact: true }).selectOption('INR');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Sri');
  await page.getByRole('switch', { name: 'Start with sample data?' }).setChecked(true);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Start using DhanNest' }).click();
  // Finish writes several tables; wait for the overlay to unmount before navigating away.
  await expect(page.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });
  await skipTour(page);
}
