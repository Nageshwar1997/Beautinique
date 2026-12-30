import { screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MASTER_GIVES, YEAR, asha, grant, id, invite, page } from './fixtures.ts';
import { card, openStaff } from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const GIVES = {
  ...MASTER_GIVES,
  roles: [...MASTER_GIVES.roles, 'sellerOpsLead' as const, 'sellerOpsExecutive' as const],
};
const executive = (overrides: Parameters<typeof asha>[0] = {}) =>
  asha({ role: 'sellerOpsExecutive', grants: [grant(11, { place: null })], ...overrides });

describe('a role for all of India, on people and invites (D-553 rule 1)', () => {
  it('an invite to one has no place to choose, and one of an area is asked for its place again', async () => {
    const app = openStaff(
      {
        givenRoles: () => GIVES,
        invites: () => ({ invites: [] }),
        inviteCreate: () => invite({ role: 'sellerOpsExecutive', place: null }),
      },
      { path: '/staff?view=invites' },
    );
    const form = within(await screen.findByRole('form', { name: 'Invite someone' }));
    // The role of the smallest place is still what the form starts with.
    expect(form.getByRole('button', { name: /Role/ })).toHaveTextContent('Admin');
    await app.user.type(form.getByRole('textbox', { name: 'Name' }), 'Meera Rao');
    await app.user.type(form.getByRole('textbox', { name: 'Email' }), 'meera@example.com');
    await app.user.click(form.getByRole('button', { name: 'Send the invite' }));
    expect(await form.findByText('Choose the place.')).toBeInTheDocument();

    await app.user.click(form.getByRole('button', { name: /Role/ }));
    await app.user.click(await screen.findByRole('option', { name: 'Seller Ops Executive' }));
    expect(
      await form.findByText('For all of India: this role is of no one place.'),
    ).toBeInTheDocument();
    expect(form.queryByRole('combobox')).not.toBeInTheDocument();
    await app.user.click(form.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findAllByText('Meera Rao is invited')).not.toHaveLength(0);
    expect(app.fake.inputs('inviteCreate')).toEqual([
      {
        body: {
          name: 'Meera Rao',
          email: 'meera@example.com',
          role: 'sellerOpsExecutive',
          placeCode: null,
          lastDay: YEAR,
        },
      },
    ]);
    // The next one starts with the role of a place, and asks for it.
    expect(await form.findByRole('combobox', { name: /Sub-district/ })).toBeInTheDocument();
  });

  it('the address may ask for one, and a waiting invite says where it is for', async () => {
    openStaff(
      {
        givenRoles: () => GIVES,
        invites: () => ({ invites: [invite({ role: 'sellerOpsLead', place: null })] }),
      },
      { path: '/staff?view=invites&role=sellerOpsLead' },
    );
    const form = within(await screen.findByRole('form', { name: 'Invite someone' }));
    expect(form.getByRole('button', { name: /Role/ })).toHaveTextContent('Seller Ops Lead');
    expect(form.queryByRole('combobox')).not.toBeInTheDocument();
    const waiting = await card('Meera Rao');
    expect(waiting.getByText('Seller Ops Lead, All of India')).toBeInTheDocument();
  });

  it('is given once: its last day is changed, and it is taken away as a role', async () => {
    const app = openStaff({ staff: () => page(executive()), roleRemove: () => undefined });
    const person = await card('Asha Patil');
    expect(person.getByText('Seller Ops Executive')).toBeInTheDocument();
    expect(person.getByText('All of India')).toBeInTheDocument();
    expect(person.queryByRole('button', { name: /^Give/ })).not.toBeInTheDocument();
    expect(
      person.getByRole('button', { name: 'Change the last day of Asha Patil in All of India' }),
    ).toBeInTheDocument();
    app.fake.reply('staff', () => page(executive({ grants: [] })));
    await app.user.click(
      person.getByRole('button', { name: 'Take away the role from Asha Patil' }),
    );
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'Take the role away from Asha Patil?' }),
    );
    expect(
      dialog.getByText('They are signed out and cannot sign in until they have the role again.'),
    ).toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: 'Take away' }));
    expect(await screen.findAllByText('Asha Patil no longer has the role')).not.toHaveLength(0);
    expect(app.fake.inputs('roleRemove')).toEqual([
      { params: { accountId: id(1), grantId: id(11) } },
    ]);
    expect(await screen.findByText('No role now, so they cannot sign in.')).toBeInTheDocument();
  });

  it('once it ended it is given again, with a last day and no place', async () => {
    const app = openStaff({
      staff: () => page(executive({ grants: [] })),
      roleGive: () => grant(12, { place: null }),
    });
    const person = await card('Asha Patil');
    await app.user.click(person.getByRole('button', { name: 'Give the role to Asha Patil' }));
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Give the role to Asha Patil again' }),
    );
    expect(dialog.getByText('As a Seller Ops Executive, for all of India.')).toBeInTheDocument();
    expect(dialog.queryByRole('combobox')).not.toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: 'Give the role' }));
    expect(
      await screen.findAllByText('Asha Patil is a Seller Ops Executive again'),
    ).not.toHaveLength(0);
    expect(app.fake.inputs('roleGive')).toEqual([
      { params: { accountId: id(1) }, body: { placeCode: null, lastDay: YEAR } },
    ]);
  });
});
