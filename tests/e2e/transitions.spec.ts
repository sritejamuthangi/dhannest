import { expect, test } from '@playwright/test';
import { onboardEmpty } from './helpers';

test('tab changes animate with view transitions and stay tappable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const original = document.startViewTransition?.bind(document);
    if (!original) return;
    const scope = window as typeof window & { __viewTransitions?: number };
    scope.__viewTransitions = 0;
    document.startViewTransition = (callback) => {
      scope.__viewTransitions = (scope.__viewTransitions ?? 0) + 1;
      return original(callback);
    };
  });
  await onboardEmpty(page);

  const bar = page.getByTestId('tab-bar');
  await expect(bar).toHaveAttribute('data-active-index', '0');
  await expect(page.getByTestId('tab-pill')).toBeVisible();

  await page.getByRole('link', { name: 'Transactions', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/transactions$/);
  await expect(bar).toHaveAttribute('data-active-index', '1');
  await expect(page.getByTestId('tab-pill')).toBeVisible();

  // Tap the next tab while the first transition is still running: the overlay must not eat taps.
  await page.getByRole('link', { name: 'People', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/people$/);
  await expect(bar).toHaveAttribute('data-active-index', '3');

  const count = await page.evaluate(
    () => (window as typeof window & { __viewTransitions?: number }).__viewTransitions ?? 0,
  );
  expect(count).toBeGreaterThanOrEqual(2);
});

test('desktop sidebar keeps one active glass indicator', async ({ page }) => {
  await onboardEmpty(page);

  const nav = page.getByTestId('sidebar-nav');
  await expect(nav).toHaveAttribute('data-active-index', '0');
  await expect(nav.getByTestId('nav-pill')).toHaveCount(1);

  await nav.getByRole('link', { name: 'Transactions', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/transactions$/);
  await expect(nav).toHaveAttribute('data-active-index', '1');
  await expect(nav.getByTestId('nav-pill')).toHaveCount(1);
  await expect(nav.getByRole('link', { name: 'Transactions', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
