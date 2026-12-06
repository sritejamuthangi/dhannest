import { expect, test, type Page } from '@playwright/test';
import { onboardEmpty, onboardWithSamples } from './helpers';

async function expectShare(page: Page, person: string, paid: string, share: string) {
  const table = page.getByRole('dialog').getByRole('table');
  const row = table
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name: person, exact: true }) });
  await expect(row.getByRole('cell').nth(0)).toContainText(paid);
  await expect(row.getByRole('cell').nth(1)).toContainText(share);
}

test.describe('shared expenses', () => {
  test('quick add asks for a phone or email before adding a friend', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await onboardEmpty(page);
    await page.goto('/en/app/transactions');
    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Describe it' }).fill('Coffee 100');
    await dialog.getByRole('switch', { name: 'Split with friends' }).click();
    await dialog.getByRole('textbox', { name: 'Search or add a person' }).fill('Maya');
    await dialog.getByRole('button', { name: 'Add “Maya”', exact: true }).click();

    const personDialog = page
      .getByRole('dialog')
      .filter({ has: page.getByRole('heading', { name: 'Add person' }) });
    await personDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Add a phone number or email for this friend.')).toBeVisible();
    await personDialog.getByLabel('Phone', { exact: true }).fill('09876 54321');
    await personDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(personDialog).toBeHidden();
    await expect(
      dialog.getByRole('button', { name: 'Split with Maya', exact: true }),
    ).toBeVisible();

    await page.keyboard.press('Escape');
    await page.goto('/en/app/people');
    await page.getByRole('link', { name: /Maya/ }).click();
    await expect(page.getByText('987654321')).toBeVisible();
  });

  test('quick add has all four choices, and linked transactions open editable details with Undo', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await onboardWithSamples(page);
    await page.goto('/en/app/transactions');
    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('textbox', { name: 'Describe it' })
      .fill('Preset lunch 901 paid by Priya');
    await expect(
      dialog.getByRole('button', { name: 'Priya paid · split equally', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    for (const [choice, myPaid, myShare, theirPaid, theirShare] of [
      ['You paid · split equally', '₹901.00', '₹450.50', '₹0.00', '₹450.50'],
      ['Priya paid · split equally', '₹0.00', '₹450.50', '₹901.00', '₹450.50'],
      ['Priya paid · you owe it all', '₹0.00', '₹901.00', '₹901.00', '₹0.00'],
      ['You paid · Priya owes it all', '₹901.00', '₹0.00', '₹0.00', '₹901.00'],
    ] as const) {
      await dialog.getByRole('button', { name: choice, exact: true }).click();
      await expectShare(page, 'You', myPaid, myShare);
      await expectShare(page, 'Priya', theirPaid, theirShare);
    }
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: /Preset lunch/ }).click();
    await expectShare(page, 'You', '₹901.00', '₹0.00');
    await expect(dialog.locator('time')).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(
      dialog.getByRole('button', { name: 'You paid · Priya owes it all', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByLabel('Total amount', { exact: true }).fill('1100');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Preset lunch' })).toBeVisible();
    await expectShare(page, 'You', '₹1,100.00', '₹0.00');
    await expectShare(page, 'Priya', '₹0.00', '₹1,100.00');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    await expect(page.getByRole('button', { name: /Preset lunch/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('button', { name: /Preset lunch/ })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: /Preset lunch/ }).click();
    await expectShare(page, 'Priya', '₹0.00', '₹1,100.00');
  });

  test('multiple payers and unequal shares are visible and editable from a friend', async ({
    page,
  }) => {
    await onboardWithSamples(page);
    await page.goto('/en/app/transactions');
    await page.getByRole('button', { name: 'Add transaction', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('textbox', { name: 'Describe it' })
      .fill('Team lunch 1000 with Ravi and Priya');
    await dialog.getByRole('button', { name: 'Custom amounts and multiple payers' }).click();
    await dialog.getByLabel('Who paid', { exact: true }).selectOption('multiple');
    await dialog.getByLabel('You paid', { exact: true }).fill('600');
    await dialog.getByLabel('Ravi paid', { exact: true }).fill('250');
    await dialog.getByLabel('Priya paid', { exact: true }).fill('150');
    await dialog.getByLabel('Split method', { exact: true }).selectOption('percent');
    await dialog.getByLabel('Your share', { exact: true }).fill('50');
    await dialog.getByLabel("Ravi's share", { exact: true }).fill('30');
    await dialog.getByLabel("Priya's share", { exact: true }).fill('20');
    await expectShare(page, 'You', '₹600.00', '₹500.00');
    await expectShare(page, 'Ravi', '₹250.00', '₹300.00');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog).toBeHidden();
    await page.goto('/en/app/people');
    await page.getByRole('link', { name: /Ravi/ }).first().click();
    await page.getByRole('button', { name: /Team lunch/ }).click();
    await expectShare(page, 'Priya', '₹150.00', '₹200.00');
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await dialog.getByLabel('Description', { exact: true }).fill('Team lunch updated');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      dialog.getByRole('heading', { name: 'Team lunch updated', exact: true }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    await expect(page.getByRole('button', { name: /Team lunch/ })).toHaveCount(0);
  });

  test('group expense rows open details, edit and delete the linked cash together', async ({
    page,
  }) => {
    await onboardWithSamples(page);
    await page.goto('/en/app/people');
    await page.getByRole('link', { name: /Weekend trip/ }).click();
    await page.getByRole('button', { name: /Airport cab/ }).click();
    const dialog = page.getByRole('dialog');
    await expectShare(page, 'You', '₹1,800.00', '₹600.00');
    await dialog.getByRole('button', { name: 'Edit', exact: true }).click();
    await dialog.getByLabel('Total amount', { exact: true }).fill('2100');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Airport cab', exact: true })).toBeVisible();
    await expectShare(page, 'You', '₹2,100.00', '₹700.00');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .click();
    await expect(page.getByRole('button', { name: /Airport cab/ })).toHaveCount(0);
    await page.goto('/en/app/transactions');
    await expect(page.getByRole('button', { name: /Airport cab/ })).toHaveCount(0);
  });
});
