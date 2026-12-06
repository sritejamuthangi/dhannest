import { expect, test } from '@playwright/test';

test('the guided tour opens after onboarding, walks through the app and can be replayed', async ({
  page,
}) => {
  await page.goto('/en/app');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(page.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });

  // The first-run tour opens by itself, on the welcome step.
  const tour = page.getByTestId('guided-tour');
  await expect(tour).toBeVisible();
  await expect(tour).toHaveAttribute('data-step', 'welcome');
  await expect(tour.getByText('1 of 6')).toBeVisible();
  await expect(tour.getByRole('heading', { name: 'Welcome to DhanNest' })).toBeVisible();

  // Add: the spotlight points at the add button.
  await tour.getByRole('button', { name: 'Show me around' }).click();
  await expect(tour).toHaveAttribute('data-step', 'add');
  await expect(tour.getByRole('heading', { name: 'Add in seconds' })).toBeVisible();
  await expect(tour.getByText('2 of 6')).toBeVisible();
  await expect(page.locator('[data-tour="add"]').first()).toBeVisible();

  // Every step advances with Next; Back returns.
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toHaveAttribute('data-step', 'transactions');
  await expect(tour.getByRole('heading', { name: 'Find and fix any transaction' })).toBeVisible();
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toHaveAttribute('data-step', 'people');
  await expect(tour.getByRole('heading', { name: 'Split bills with friends' })).toBeVisible();
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toHaveAttribute('data-step', 'activity');
  await expect(tour.getByRole('heading', { name: 'Every change, with a time' })).toBeVisible();
  await tour.getByRole('button', { name: 'Back' }).click();
  await expect(tour).toHaveAttribute('data-step', 'people');
  await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toHaveAttribute('data-step', 'settings');
  await expect(tour.getByRole('heading', { name: 'Backups, install and privacy' })).toBeVisible();

  // Finishing closes the tour, and it does not reopen on the next visit.
  await tour.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(tour).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });
  await expect(page.getByTestId('guided-tour')).toBeHidden();

  // Settings can replay it; Skip closes it again.
  await page.goto('/en/app/settings');
  await page.getByRole('button', { name: 'Replay the tour' }).click();
  await expect(page.getByTestId('guided-tour')).toBeVisible();
  await expect(page.getByTestId('guided-tour')).toHaveAttribute('data-step', 'welcome');
  await page.getByTestId('guided-tour').getByRole('button', { name: 'Skip tour' }).click();
  await expect(page.getByTestId('guided-tour')).toBeHidden();
});

test('on phones the last step opens More and finishing returns home', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/app');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(page.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });

  const tour = page.getByTestId('guided-tour');
  await expect(tour).toBeVisible();
  await tour.getByRole('button', { name: 'Show me around' }).click();
  for (let step = 0; step < 4; step += 1) {
    await tour.getByRole('button', { name: 'Next' }).click();
  }

  // The sidebar is hidden on phones, so the tour switches to the More page for Settings.
  await expect(tour).toHaveAttribute('data-step', 'settings');
  await expect(page).toHaveURL(/\/app\/more$/);
  await expect(page.locator('[data-tour="more-settings"]')).toBeVisible();

  await tour.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(tour).toBeHidden();
  await expect(page).toHaveURL(/\/app$/);
});
