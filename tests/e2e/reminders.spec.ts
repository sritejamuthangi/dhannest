import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { onboardEmpty } from './helpers';

test('a due reminder appears in the app once per slot and day', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'dhannest:reminders',
      JSON.stringify({
        state: {
          enabled: true,
          times: { morning: '00:00', afternoon: '00:00', night: '00:00' },
        },
        version: 1,
      }),
    );
  });
  await onboardEmpty(page);

  // With all three times at midnight the night slot is due whenever the test runs.
  await expect(page.getByText('Nightly wrap-up')).toBeVisible();
  await expect(page.getByText('Close the day: add anything you missed.')).toBeVisible();

  const state = await page.evaluate(async () => {
    const cache = await caches.open('dhannest-reminders-v1');
    const response = await cache.match('/__dhannest/reminders-state.json');
    return response ? ((await response.json()) as { lastNotified: string | null }) : null;
  });
  expect(state?.lastNotified).toMatch(/:night$/);

  // The same slot is not announced again after a reload.
  await page.reload();
  await expect(page.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });
  await expect(page.getByText('Nightly wrap-up')).toBeHidden();
});

test('settings schedules reminders and exports a calendar file', async ({ page }) => {
  await page.context().grantPermissions(['notifications']);
  await onboardEmpty(page);
  await page.goto('/en/app/settings');

  const section = page.getByRole('region', { name: 'Reminders' });
  await expect(section).toBeVisible();
  const toggle = section.getByRole('switch', { name: 'Daily reminders' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  // Headless Chromium reports notifications as blocked, so check the row rather than the state.
  await expect(section.getByText('Notifications', { exact: true })).toBeVisible();

  const morning = section.getByLabel('Morning', { exact: true });
  await morning.fill('07:15');
  await expect(morning).toHaveValue('07:15');

  const downloadPromise = page.waitForEvent('download');
  await section.getByRole('button', { name: 'Add to calendar' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('dhannest-reminders.ics');
  const path = await download.path();
  if (!path) throw new Error('calendar download has no path');
  const calendar = readFileSync(path, 'utf8');
  expect(calendar).toContain('BEGIN:VCALENDAR');
  expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(3);
  expect(calendar.match(/BEGIN:VALARM/g)).toHaveLength(3);
  expect(calendar).toContain('DTSTART:');
  expect(calendar).toContain('071500');

  // Turning reminders off hides the schedule.
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(section.getByLabel('Morning', { exact: true })).toBeHidden();
});
