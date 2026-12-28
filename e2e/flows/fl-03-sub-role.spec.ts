// A role that Master makes (docs/FLOWS.md FL-3, AC-MASTER-6, D-017, D-546), with no new release: under
// Admin, with one part of an Admin's work, and given by an invite. Its person does that part in their
// own sub-district and nothing else; a change is theirs at once; and it is deleted once nobody has it.
import { expect, test } from '@playwright/test';

import { clearInboxOf } from '../harness/inbox.ts';
import { acceptInvite, allowEmails, choose, expectFitsPhones } from '../harness/invited.ts';
import { clientErrorsOf } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { seedHaveliAsImported } from '../harness/seed-areas.ts';
import { authenticatorOf, openWithStepUp } from '../harness/staff.ts';

const PERSON = {
  name: 'Ravi Joshi',
  email: 'e2e+sub-role@example.org',
  password: 'velvet compass river maple',
};
const ROLE = 'Pincode checker';

test.beforeEach(async () => {
  await clearRateLimits();
});

test("AC-MASTER-6: a role that Master makes opens its part of an Admin's work, changes at once, and goes when nobody has it", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Staff page.');
  const clientErrors = clientErrorsOf(page);
  await seedHaveliAsImported();
  await clearInboxOf(PERSON.email);
  await openWithStepUp(page, authenticatorOf('master'));

  const openTab = async (name: string) => {
    await page.getByRole('link', { name: 'Staff' }).first().click();
    await page.getByRole('navigation', { name: 'Staff' }).getByRole('link', { name }).click();
  };
  await openTab('Roles');
  await expect(page.getByText('You have made no role yet.')).toBeVisible();
  const make = page.getByRole('form', { name: 'Make a role' });
  await make.getByRole('textbox', { name: /^Name of the role/ }).fill('admin');
  await make.getByRole('checkbox', { name: 'Check the pincodes' }).check({ force: true });
  await make.getByRole('button', { name: 'Make the role' }).click();
  // The name of a role of the system is taken.
  await expect(make.getByText('There is a role with this name already.')).toBeVisible();
  await make.getByRole('textbox', { name: /^Name of the role/ }).fill(ROLE);
  await make.getByRole('button', { name: 'Make the role' }).click();
  const role = page.getByRole('region', { name: ROLE });
  await expect(role).toContainText('Under Admin');
  await expect(role).toContainText('Check the pincodes');
  await expectFitsPhones(page);

  await allowEmails(page, PERSON.email);
  await openTab('Invites');
  const form = page.getByRole('form', { name: 'Invite someone' });
  await form.getByRole('textbox', { name: /^Name/ }).fill(PERSON.name);
  await form.getByRole('textbox', { name: /^Email/ }).fill(PERSON.email);
  await form.getByRole('button', { name: /Role/ }).click();
  await page.getByRole('option', { name: ROLE }).click();
  await choose(form, /^State/, 'Maharashtra');
  await choose(form, /^District/, 'Pune');
  await choose(form, /^Sub-district/, 'Haveli');
  await form.getByRole('button', { name: 'Send the invite' }).click();
  await expect(page.getByRole('region', { name: PERSON.name })).toContainText(
    `${ROLE}, Haveli, Pune, Maharashtra`,
  );

  // In the Admin app they check a pincode; the hub and the switch are not theirs.
  const { context: theirs, page: there } = await acceptInvite(browser, 'admin', PERSON);
  await expect(there.getByRole('heading', { level: 1, name: 'Haveli' })).toBeVisible();
  const looks = there.getByRole('button', { name: '412108 looks right' });
  await expect(looks).toBeVisible();
  await expect(there.getByRole('button', { name: /Set up the hub|Turn on/ })).toHaveCount(0);
  await looks.click();
  await expect(there.getByText('2 pincodes. None needs a look.')).toBeVisible();
  await there.goto('/sub-districts/4186');
  await expect(there.getByRole('heading', { name: 'Not found' })).toBeVisible();

  // The hub instead of the pincodes: theirs from the next page, with no new sign-in.
  await openTab('Roles');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(role.getByRole('link', { name: '1 person' })).toBeVisible();
  await expect(role.getByRole('button', { name: `Delete ${ROLE}` })).toHaveCount(0);
  await role.getByRole('button', { name: `Change ${ROLE}` }).click();
  const change = page.getByRole('dialog', { name: `Change ${ROLE}` });
  await expect(change).toContainText('1 person has this role');
  await expectFitsPhones(page);
  await change.getByRole('checkbox', { name: 'Check the pincodes' }).uncheck({ force: true });
  await change.getByRole('checkbox', { name: 'Keep the hub' }).check({ force: true });
  await change.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(change).toHaveCount(0);
  await expect(role).toContainText('Keep the hub');
  await there.goto('/sub-districts/4185');
  await expect(there.getByRole('button', { name: 'Set up the hub' })).toBeVisible();
  await expect(there.getByRole('button', { name: /look again|looks right/i })).toHaveCount(0);

  // Taken away, the place ends their session; then the role can go, and their card says so.
  await role.getByRole('link', { name: '1 person' }).click();
  const person = page.getByRole('region', { name: PERSON.name });
  await expect(person).toContainText(ROLE);
  await person.getByRole('button', { name: /^Take away Haveli/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take away' }).click();
  await expect(person).toContainText('No place now, so they cannot sign in.');
  await there.goto('/account/security');
  await expect(there).toHaveURL(/\/sign-in/);
  await theirs.close();
  await openTab('Roles');
  await role.getByRole('button', { name: `Delete ${ROLE}` }).click();
  const question = page.getByRole('alertdialog', { name: `Delete ${ROLE}?` });
  await expect(question).toContainText('1 person had it before.');
  await question.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('You have made no role yet.')).toBeVisible();
  await openTab('People');
  await expect(person).toContainText('Their role is deleted');
  await expect(person.getByRole('button', { name: /^Give a place/ })).toHaveCount(0);
  expect(clientErrors).toEqual([]);
});
