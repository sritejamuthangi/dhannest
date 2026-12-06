import { expect, test, type Page } from '@playwright/test';
import { onboardEmpty, onboardWithSamples, skipTour } from './helpers';

/** Creates a share link for the sample "Weekend trip" and returns its `#group=…` fragment. */
async function shareSampleTrip(page: Page): Promise<string> {
  await onboardWithSamples(page);
  await page.goto('/en/app/people');
  await page.getByRole('link', { name: /Weekend trip/ }).click();
  await page.getByRole('button', { name: 'Share group', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('textbox', { name: 'Your name in this group' })).toHaveValue('Sri');
  await expect(sheet.getByText(/never your accounts, budgets/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Create link', exact: true }).click();
  const link = await sheet.getByRole('textbox', { name: 'Share link' }).inputValue();
  // Locale-free, so friends open it in their own language; the data sits in the fragment.
  expect(link).toMatch(/^https?:\/\/[^/]+\/app\/people#group=1\.[A-Za-z0-9_-]+$/);
  await expect(sheet.getByRole('button', { name: 'Copy link', exact: true })).toBeVisible();
  return link.slice(link.indexOf('#'));
}

test('a group shared as a link is added by a new user after setup', async ({ page, browser }) => {
  const hash = await shareSampleTrip(page);

  const other = await browser.newContext();
  try {
    const friend = await other.newPage();
    // A brand-new user opens the link: setup first, then the shared group.
    await friend.goto(`/en/app/people${hash}`);
    await expect.poll(() => friend.url()).not.toContain('#group=');
    await friend.getByRole('button', { name: 'Continue', exact: true }).click();
    await friend.getByRole('button', { name: 'Continue', exact: true }).click();
    await friend.getByRole('button', { name: 'Continue', exact: true }).click();
    await friend.getByRole('button', { name: 'Start using DhanNest' }).click();
    await expect(friend.getByTestId('onboarding')).toBeHidden({ timeout: 20000 });

    const dialog = friend.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Shared group' })).toBeVisible();
    await expect(dialog.getByText('Weekend trip', { exact: true })).toBeVisible();
    await expect(dialog.getByText('3 members · 2 expenses')).toBeVisible();
    const add = dialog.getByRole('button', { name: 'Add group', exact: true });
    await expect(add).toBeDisabled();
    await dialog.getByText('Ravi', { exact: true }).click();
    await expect(dialog.getByRole('radio', { name: 'Ravi', exact: true })).toBeChecked();
    await add.click();
    await expect(friend.getByText('“Weekend trip” added')).toBeVisible();

    // The guided tour waited for the shared group and follows now.
    await skipTour(friend);
    await friend.goto('/en/app/people');
    await friend.getByRole('link', { name: /Weekend trip/ }).click();
    await expect(friend.getByRole('heading', { name: 'Weekend trip' })).toBeVisible();
    // Ravi's view: Priya paid the hotel, Sri the cab, both split three ways.
    // Amounts are wrapped in invisible bidi isolates.
    await expect(friend.getByText(/^You owe \W*₹3,600\W*$/).first()).toBeVisible();
    await expect(friend.getByRole('button', { name: /Hotel stay/ })).toBeVisible();

    // Opening the same link again only merges: no choice to make, nothing new.
    await friend.goto(`/en/app/people${hash}`);
    await expect(dialog.getByText('(you)', { exact: false })).toBeVisible();
    await dialog.getByRole('button', { name: 'Update group', exact: true }).click();
    await expect(friend.getByText('“Weekend trip” is already up to date')).toBeVisible();
  } finally {
    await other.close();
  }
});

test('a broken share link explains the problem and changes nothing', async ({ page }) => {
  await onboardEmpty(page);
  await page.goto('/en/app/people#group=1.not-a-real-link');
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByText('This link is broken or incomplete. Ask for a new one.'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('link', { name: /Weekend trip/ })).toHaveCount(0);
  expect(page.url()).not.toContain('#group=');
});
