import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PeopleTab, type StaffPageProps } from '../src/index.ts';
import { CHECKER, YEAR, asha, grant, id, invite, ofChecker, owner, page } from './fixtures.ts';
import { card, choose, fails, lost, openStaff } from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

describe('a role that Master made, on people and invites (D-546)', () => {
  it('one more place is of the level of the role it is under, and is said by its name', async () => {
    const app = openStaff({
      staff: () => Promise.resolve(page(asha({ role: null, subRole: ofChecker }))),
      roleGive: () => Promise.resolve(grant(11)),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: 'Give a place to Asha Patil' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('As Pincode checker, the role they have.')).toBeInTheDocument();
    await choose(app, dialog, /^State/, 'Maharashtra');
    await choose(app, dialog, /^District/, 'Pune');
    await choose(app, dialog, /^Sub-district/, 'Haveli');
    await app.user.click(dialog.getByRole('button', { name: 'Give the place' }));
    expect(
      await screen.findAllByText('Asha Patil is Pincode checker of Haveli, Pune, Maharashtra'),
    ).not.toHaveLength(0);
  });

  it('whose role is deleted gets no other place; the way back is another email', async () => {
    openStaff({
      staff: () =>
        Promise.resolve(
          page(asha({ role: null, subRole: { ...ofChecker, deleted: true }, grants: [] }), owner),
        ),
    });
    const person = await card('Asha Patil');
    expect(person.getByText(/^No place now.*invite them on another email\.$/)).toBeInTheDocument();
    expect(person.queryByRole('button', { name: /^Give a place/ })).not.toBeInTheDocument();
  });

  it('is in the invite’s roles, with a place of its level', async () => {
    const app = openStaff(
      {
        givenRoles: () => ({
          roles: ['admin'],
          subRoles: [{ id: `stateAdmin${id(33)}`, name: 'Legal keeper', base: 'stateAdmin' }],
        }),
        invites: () => Promise.resolve({ invites: [] }),
        inviteCreate: () => Promise.resolve(invite()),
      },
      { path: '/staff?view=invites' },
    );
    const form = within(await screen.findByRole('form', { name: 'Invite someone' }));
    await app.user.type(form.getByRole('textbox', { name: /^Name/ }), 'Meera Rao');
    await app.user.type(form.getByRole('textbox', { name: /^Email/ }), 'meera@example.com');
    await app.user.click(form.getByRole('button', { name: /Role/ }));
    await app.user.click(await screen.findByRole('option', { name: /^Legal keeper/ }));
    await waitFor(() => {
      expect(form.queryByRole('combobox', { name: /^District/ })).not.toBeInTheDocument();
    });
    await choose(app, form, /^State/, 'Maharashtra');
    await app.user.click(form.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findAllByText('Meera Rao is invited')).not.toHaveLength(0);
    expect(app.fake.inputs('inviteCreate')).toEqual([
      {
        body: {
          name: 'Meera Rao',
          email: 'meera@example.com',
          role: `stateAdmin${id(33)}`,
          placeCode: 27,
          lastDay: YEAR,
        },
      },
    ]);
  });

  it('its invites are among the others, the newest first, and are cancelled as they are', async () => {
    const toChecker = invite({ id: id(29), name: 'Ravi Joshi', role: null, subRole: ofChecker });
    const app = openStaff(
      {
        invites: () =>
          Promise.resolve({
            invites: [invite({ id: id(30), name: 'Kiran Das' }), invite()],
            subRoleInvites: [toChecker],
          }),
        inviteCancel: fails(lost),
      },
      { path: '/staff?view=invites' },
    );
    const theirs = await card('Ravi Joshi');
    expect(theirs.getByText('Pincode checker, Haveli, Pune, Maharashtra')).toBeInTheDocument();
    expect(theirs.getByText('Under Admin')).toBeInTheDocument();
    expect((await card('Kiran Das')).queryByText('Under Admin')).not.toBeInTheDocument();
    expect(
      screen
        .getAllByRole('button', { name: /^Cancel the invite/ })
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(
      ['Kiran Das', 'Ravi Joshi', 'Meera Rao'].map((name) => `Cancel the invite of ${name}`),
    );
    // With no answer the whole list says whether it went, this one's part of it too.
    await app.user.click(theirs.getByRole('button', { name: /^Cancel/ }));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Cancel the invite',
      }),
    );
    expect(await screen.findAllByText('Not cancelled')).not.toHaveLength(0);
  });

  it('are in the choice of roles above the people, by name', async () => {
    const app = openStaff();
    await card('Asha Patil');
    const roles = within(await screen.findByRole('navigation', { name: 'Roles' }));
    await app.user.click(roles.getByRole('link', { name: 'Pincode checker' }));
    await waitFor(() => {
      expect(app.fake.inputs('staff').at(-1)).toEqual({ query: { role: CHECKER } });
    });
    expect(roles.getByRole('link', { name: 'Pincode checker' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('an app with roles of its own shows of these the one in the address alone', async () => {
    const people: StaffPageProps['people'] = (props) => (
      <PeopleTab {...props} roles={['master', 'admin']} />
    );
    const app = openStaff({}, { props: { people } });
    await card('Asha Patil');
    const names = () =>
      within(screen.getByRole('navigation', { name: 'Roles' }))
        .getAllByRole('link')
        .map(({ textContent }) => textContent);
    expect(names()).toEqual(['Everyone', 'Master', 'Admin']);
    await act(() => app.router.navigate(`/staff?role=${CHECKER}`));
    expect(names()).toEqual(['Everyone', 'Master', 'Admin', 'Pincode checker']);
    // One that has been deleted since has no name here.
    await act(() => app.router.navigate(`/staff?role=admin${id(77)}`));
    expect(names()).toEqual(['Everyone', 'Master', 'Admin', 'This role']);
  });
});
