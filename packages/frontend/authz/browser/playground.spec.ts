import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12: the permissions page in a real browser.
test('AC-FRONTEND-KIT-1: the permissions page passes axe, reflow, focus and reduced motion', async ({
  page,
}) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});

test('the nav, the buttons and the guarded page follow the permissions', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByText('Staff')).toBeVisible();
  await expect(nav.getByText('Security')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Invite staff' })).toHaveCount(0);
  await expect(page.getByText("You can't open the audit trail")).toBeVisible();

  // The box is react-aria's: a person presses its label.
  await page.getByText('Read the audit trail (audit.entry.read)').click();
  await expect(page.getByRole('checkbox', { name: /Read the audit trail/ })).toBeChecked();
  await expect(nav.getByRole('link', { name: 'Audit trail' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Request logs' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open security' })).toBeVisible();
  await expect(page.getByText('The page opens')).toBeVisible();

  await page.getByText('Invite staff (identity.staff.invite)').click();
  await expect(page.getByRole('button', { name: 'Invite staff' })).toBeVisible();

  await page.getByText('See staff (identity.staff.read)').click();
  await expect(nav.getByText('Staff')).toHaveCount(0);
});
