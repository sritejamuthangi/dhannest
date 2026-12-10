import { expect, test, type Page } from '@playwright/test';
import { onboardEmpty } from './helpers';

test.use({ trace: 'off' });

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
}

for (const [timezoneId, time, zone] of [
  ['Asia/Kolkata', '8:15 AM', 'GMT+5:30'],
  ['America/New_York', '9:45 PM', 'EST'],
] as const) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId, viewport: { width: 390, height: 844 } });

    test('long notes wrap and activity uses the local date and time', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-09T02:45:00Z'));
      await onboardEmpty(page);
      await page.getByTestId('quick-add').click();
      const sheet = page.getByRole('dialog');
      const note = `Groceries for the trip\n${'Long note '.repeat(12)}${'x'.repeat(250)}`;
      await sheet.getByRole('textbox', { name: 'Describe it' }).fill('Groceries 100');
      await sheet.getByRole('textbox', { name: 'Add a note' }).fill(note);
      await expectNoHorizontalScroll(page);
      await sheet.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(sheet).toBeHidden();

      for (const path of ['/en/app/transactions', '/en/app', '/en/app/activity']) {
        await page.goto(path);
        const notes = page.getByText(note, { exact: true });
        await expect(notes.first()).toBeVisible();
        await expectNoHorizontalScroll(page);
        for (const element of await notes.all()) {
          expect(await element.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
          expect(
            await element.evaluate((node) => node.getBoundingClientRect().height),
          ).toBeGreaterThan(30);
        }
      }
      await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
      await expect(page.locator('time')).toContainText(time);
      await expect(page.locator('time')).toContainText(zone);
      await expect(page.locator('time')).toContainText(
        timezoneId === 'Asia/Kolkata' ? 'Dec 9' : 'Dec 8',
      );

      const bar = page.getByTestId('tab-bar');
      await bar.getByRole('link', { name: 'Reports', exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
      await expect(bar.getByRole('link', { name: 'Reports', exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(bar.getByRole('link', { name: 'More', exact: true })).not.toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(page.getByRole('button', { name: 'Feedback', exact: true })).toHaveCount(0);
      await page.goto('/en/app/settings');
      await page.getByRole('button', { name: 'Feedback', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Send feedback' })).toBeVisible();
    });
  });
}

test.describe('installed app information pages', () => {
  test('About and Privacy stay open online and offline', async ({ page, context }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await onboardEmpty(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 60_000,
    });
    for (const offline of [false, true]) {
      await context.setOffline(offline);
      for (const [path, label, heading] of [
        ['about', 'About', 'About DhanNest'],
        ['privacy', 'Privacy', 'Privacy policy'],
      ] as const) {
        await page.goto('/en/app/settings');
        await page.getByRole('link', { name: label, exact: true }).click();
        await expect(page).toHaveURL(`/en/${path}`);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await page.getByRole('link', { name: 'Open the app', exact: true }).click();
        await expect(page).toHaveURL('/en/app');
      }
    }
    await context.setOffline(false);
  });
});
