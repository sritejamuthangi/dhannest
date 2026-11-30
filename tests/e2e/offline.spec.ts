import { expect, test, type Page } from '@playwright/test';

/** Completes onboarding with sample data and waits until the service worker controls the page. */
async function onboardAndInstall(page: Page) {
  await page.goto('/en/app');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('textbox').first().fill('Sri');
  await page.getByRole('button', { name: 'Start using DhanNest' }).click();
  await expect(page.getByRole('heading', { name: 'What should we call you?' })).toBeHidden({
    timeout: 20_000,
  });
  // Activation happens only after every precache entry was stored.
  await page.waitForFunction(
    async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return (
        registration?.active?.state === 'activated' && navigator.serviceWorker.controller !== null
      );
    },
    undefined,
    { timeout: 60_000 },
  );
  // Like a real user's next visit: one online navigation that the worker already serves.
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

// Tracing interferes with offline service-worker navigation in this Chromium/Playwright version.
test.use({ trace: 'off' });

test.describe('offline', () => {
  test('the whole app works offline after the first visit', async ({ page, context }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await onboardAndInstall(page);
    await context.setOffline(true);

    // A page never visited online must also open through the actual client-side navigation.
    await page.getByRole('navigation').getByRole('link', { name: 'Accounts', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Accounts' })).toBeVisible();

    // Every app page is served from the precache.
    for (const [path, heading] of [
      ['/en/app/transactions', 'Transactions'],
      ['/en/app/people', 'People'],
      ['/en/app/reports', 'Reports'],
      ['/en/app/budgets', 'Budgets'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    }

    // Detail views use query params and still resolve to the precached page.
    await page.goto('/en/app/people');
    await page.getByRole('link', { name: /Ravi/ }).first().click();
    await expect(page).toHaveURL(/person=/);
    await page.reload();
    // Amounts are wrapped in invisible bidi isolates, hence \W+ between the words.
    await expect(page.getByText(/Ravi paid\W+₹2,000\W+your share\W+₹1,000/)).toBeVisible();

    // Data written offline is kept (IndexedDB) and survives a reload.
    await page.goto('/en/app/transactions');
    await page.getByRole('button', { name: 'Add transaction' }).first().click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('textbox', { name: 'Describe it' }).fill('Offline chai 45');
    await expect(sheet.getByText('Filled from your text')).toBeVisible();
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(sheet).toBeHidden();
    const row = page.getByRole('main').getByRole('button', { name: /Offline chai/ });
    await expect(row).toBeVisible();
    await page.reload();
    await expect(row).toBeVisible();

    // Other languages are precached too.
    await page.goto('/te/app');
    await expect(page.locator('html')).toHaveAttribute('lang', 'te');

    // `/` and unprefixed deep links go through the precached launcher to the last language.
    await page.goto('/en/app');
    await page.goto('/');
    await expect(page).toHaveURL(/\/en\/app$/);
    await page.goto('/app/people');
    await expect(page).toHaveURL(/\/en\/app\/people$/);

    await context.setOffline(false);
    expect(errors).toEqual([]);
  });

  test('serves a manifest with installable icons', async ({ request }) => {
    const response = await request.get('/manifest.webmanifest');
    expect(response.ok()).toBe(true);
    const manifest = (await response.json()) as {
      start_url: string;
      display: string;
      icons: { sizes: string; purpose?: string }[];
    };
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(
      manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'),
    ).toBe(true);
    for (const path of ['/icons/icon-192.png', '/icons/icon-512.png', '/sw.js', '/launcher.html']) {
      expect((await request.get(path)).ok(), path).toBe(true);
    }
  });
});
