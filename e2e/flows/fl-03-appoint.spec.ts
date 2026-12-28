// FL-3 down the levels (docs/FLOWS.md, AC-MASTER-6, D-545 rule 1.3, D-547): Master invites a State
// Admin of Maharashtra; the State Admin, in the Super Admin app, sees that Pune has no Super Admin
// and invites one from there; the Super Admin invites the Admin of Haveli from the district's page.
// Nobody finds a role or a place that is not theirs to give. A place taken away signs its person out
// at once, and an invite that they had sent stops with it.
import { expect, test, type Page } from '@playwright/test';

import { clearInboxOf } from '../harness/inbox.ts';
import {
  acceptInvite,
  allowEmails,
  choose,
  expectFitsPhones,
  giveCode,
  openStaffTab,
  type Person,
} from '../harness/invited.ts';
import { clientErrorsOf } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { seedHaveliAsImported } from '../harness/seed-areas.ts';
import { authenticatorOf, openWithStepUp } from '../harness/staff.ts';

const STATE_ADMIN = {
  name: 'Meera Rao',
  email: 'e2e+state-admin@example.org',
  password: 'silver meadow lantern coast',
};
const SUPER_ADMIN = {
  name: 'Sunil More',
  email: 'e2e+super-admin@example.org',
  password: 'amber canyon whistle grove',
};
const ADMIN = {
  name: 'Neha Kale',
  email: 'e2e+admin@example.org',
  password: 'cobalt harvest pillow ridge',
};
/** Invited to Mulshi, and never comes: whoever sent it is gone first. */
const LATE = {
  name: 'Kiran Das',
  email: 'e2e+late@example.org',
  password: 'copper window season trail',
};

test.beforeEach(async () => {
  await clearRateLimits();
});

const inviteForm = (page: Page) => page.getByRole('form', { name: 'Invite someone' });
async function fillWho(page: Page, { name, email }: Person): Promise<void> {
  const form = inviteForm(page);
  await form.getByRole('textbox', { name: /^Name/ }).fill(name);
  await form.getByRole('textbox', { name: /^Email/ }).fill(email);
}
const send = (page: Page) =>
  inviteForm(page).getByRole('button', { name: 'Send the invite' }).click();

test('AC-MASTER-6, D-547: a State Admin appoints a Super Admin, who appoints an Admin; taken away, each is out at once', async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'master', 'It begins with Master, who appoints the first one.');
  // Four people set up an authenticator each, and no code of one is given twice.
  test.setTimeout(300_000);
  const clientErrors = clientErrorsOf(page);
  await seedHaveliAsImported();
  for (const { email } of [STATE_ADMIN, SUPER_ADMIN, ADMIN, LATE]) await clearInboxOf(email);
  await openWithStepUp(page, authenticatorOf('master'));
  await allowEmails(page, STATE_ADMIN.email, SUPER_ADMIN.email, ADMIN.email, LATE.email);

  await openStaffTab(page, 'Invites');
  await fillWho(page, STATE_ADMIN);
  await inviteForm(page).getByRole('button', { name: /Role/ }).click();
  await page.getByRole('option', { name: 'State Admin' }).click();
  await choose(inviteForm(page), /^State/, 'Maharashtra');
  await send(page);
  await expect(page.getByRole('region', { name: STATE_ADMIN.name })).toContainText('Maharashtra');

  // The State Admin: their state's escalations, and the invite with its role and place chosen.
  const state = await acceptInvite(browser, 'super-admin', STATE_ADMIN);
  await state.page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'State' })
    .click();
  const pune = state.page.getByRole('row', { name: 'Pune' });
  await expect(pune).toContainText('No Super Admin');
  await state.page.getByRole('link', { name: /^Escalations/ }).click();
  await expect(pune).toContainText('No Super Admin');
  await expectFitsPhones(state.page);
  await pune.getByRole('link', { name: 'Invite: Super Admin of Pune' }).click();
  await expect(inviteForm(state.page).getByRole('combobox', { name: /^District/ })).toHaveValue(
    'Pune',
  );
  await inviteForm(state.page).getByRole('button', { name: /Role/ }).click();
  await expect(state.page.getByRole('option')).toHaveText(['Super Admin']);
  await state.page.keyboard.press('Escape');
  await fillWho(state.page, SUPER_ADMIN);
  await send(state.page);
  await giveCode(state.page, state.next);
  await expect(state.page.getByRole('region', { name: SUPER_ADMIN.name })).toContainText(
    'Super Admin, Pune, Maharashtra',
  );
  await expectFitsPhones(state.page);

  // The Super Admin: from the row of a sub-district with no Admin.
  const district = await acceptInvite(browser, 'super-admin', SUPER_ADMIN);
  await expect(district.page.getByRole('heading', { level: 1, name: 'Pune' })).toBeVisible();
  const invite = async (name: string, person: Person) => {
    await district.page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'District' })
      .click();
    const row = district.page.getByRole('row', { name });
    await expect(row).toContainText('No Admin');
    await row.getByRole('link', { name: `Invite: Admin of ${name}` }).click();
    await expect(
      inviteForm(district.page).getByRole('combobox', { name: /^Sub-district/ }),
    ).toHaveValue(name);
    await fillWho(district.page, person);
    await send(district.page);
  };
  await invite('Haveli', ADMIN);
  await giveCode(district.page, district.next);
  await expect(district.page.getByRole('region', { name: ADMIN.name })).toContainText(
    'Admin, Haveli, Pune, Maharashtra',
  );
  // The code is still fresh.
  await invite('Mulshi', LATE);
  await expect(district.page.getByRole('region', { name: LATE.name })).toContainText('Waiting');
  // The people of their own district alone: neither themselves nor who appointed them.
  await openStaffTab(district.page, 'People');
  await expect(
    district.page.getByText('Nobody yet. Invite someone from the Invites tab.'),
  ).toBeVisible();

  const admin = await acceptInvite(browser, 'admin', ADMIN);
  await expect(admin.page.getByRole('heading', { level: 1, name: 'Haveli' })).toBeVisible();

  // The Super Admin takes the place away: the Admin is out at once.
  await district.page.getByRole('button', { name: 'Refresh' }).click();
  const neha = district.page.getByRole('region', { name: ADMIN.name });
  await expect(neha).toContainText('Haveli, Pune, Maharashtra');
  await expectFitsPhones(district.page);
  await neha.getByRole('button', { name: /^Take away Haveli/ }).click();
  await district.page.getByRole('alertdialog').getByRole('button', { name: 'Take away' }).click();
  await expect(neha).toContainText('No place now, so they cannot sign in.');
  await admin.page.goto('/account/security');
  await expect(admin.page).toHaveURL(/\/sign-in/);

  // And so with the State Admin and the Super Admin.
  await openStaffTab(state.page, 'People');
  const sunil = state.page.getByRole('region', { name: SUPER_ADMIN.name });
  await expect(sunil).toContainText('Pune, Maharashtra');
  await expect(state.page.getByRole('region', { name: ADMIN.name })).toHaveCount(0);
  await sunil.getByRole('button', { name: /^Take away Pune/ }).click();
  await state.page.getByRole('alertdialog').getByRole('button', { name: 'Take away' }).click();
  await expect(sunil).toContainText('No place now, so they cannot sign in.');
  await district.page.goto('/account/security');
  await expect(district.page).toHaveURL(/\/sign-in/);

  // What the Super Admin had sent stopped with their right (D-547 rule 4), and Master sees it.
  await openStaffTab(page, 'Invites');
  const late = page.getByRole('region', { name: LATE.name });
  await expect(late).toContainText('Stopped');
  await late.getByRole('button', { name: /^Cancel/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel the invite' }).click();
  await expect(late).toHaveCount(0);

  for (const { context } of [state, district, admin]) await context.close();
  expect(clientErrors).toEqual([]);
});
