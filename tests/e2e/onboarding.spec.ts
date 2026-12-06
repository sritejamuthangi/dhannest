import { expect, test } from '@playwright/test';
import { skipTour } from './helpers';

test('first run starts empty, explains installation and opens the app home', async ({
  page,
  request,
}) => {
  await page.goto('/en/app');

  // Language.
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  // Currency and week start.
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  // Name and optional sample data. Empty is the default.
  await expect(page.getByRole('switch', { name: 'Start with sample data?' })).not.toBeChecked();
  await expect(page.getByText('No, start empty')).toBeVisible();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Sri');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  // Install step: exact desktop steps and no landing-page detour.
  await expect(page.getByRole('heading', { name: 'Install DhanNest' })).toBeVisible();
  await expect(page.getByText('Click the install icon in the address bar.')).toBeVisible();
  await page.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(page.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });
  await skipTour(page);

  await expect(page.getByText('No transactions yet')).toBeVisible();
  await page.getByRole('link', { name: 'People', exact: true }).first().click();
  await expect(page.getByText('No friends yet')).toBeVisible();

  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.ok()).toBe(true);
  const body = (await manifest.json()) as { start_url?: string; display?: string };
  expect(body.start_url).toBe('/app');
  expect(body.display).toBe('standalone');
});

test.describe('Android', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    viewport: { width: 412, height: 915 },
    hasTouch: true,
  });

  test('Chrome users see the menu steps', async ({ page }) => {
    await page.goto('/en/app');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(
      page.getByText('Tap the ⋮ menu, then Add to Home screen or Install app.'),
    ).toBeVisible();
  });
});
