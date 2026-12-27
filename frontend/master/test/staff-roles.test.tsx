import { identityPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  OWNER_PERMISSIONS,
  apiError,
  fails,
  type Reply,
  type RouteName,
} from './utils/harness.tsx';
import {
  asha,
  card,
  choose,
  expectButtonsNamedAsWritten,
  id,
  invite,
  lost,
  openStaff,
  owner,
  page,
  roles,
  subRole,
  YEAR,
} from './utils/staff.tsx';

beforeAll(() => {
  // jsdom has no layout, so it cannot scroll to the new values of a role.
  Element.prototype.scrollIntoView = vi.fn();
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const CHECKER = `admin${id(31)}`;
/** As an account or an invite has it. */
const ofChecker = { id: CHECKER, name: 'Pincode checker', base: 'admin', deleted: false };
type Replies = Partial<Record<RouteName, Reply>>;
const openRoles = (replies: Replies = {}, permissions?: readonly string[]) =>
  openStaff(
    { subRoles: () => Promise.resolve(roles(subRole())), ...replies },
    { path: '/staff?view=roles', ...(permissions === undefined ? {} : { permissions }) },
  );
const makeForm = async () => within(await screen.findByRole('form', { name: 'Make a role' }));

describe('the roles that Master makes (AC-MASTER-6, D-546)', () => {
  it('makes one under a role, with a part of its work, and is empty again after it', async () => {
    const app = openRoles({
      subRoleCreate: () => Promise.resolve(subRole({ name: 'Warehouse keeper' })),
    });
    const form = await makeForm();
    await app.user.click(form.getByRole('button', { name: 'Make the role' }));
    expect(await form.findByText('Write a name for the role.')).toBeInTheDocument();
    expect(app.fake.inputs('subRoleCreate')).toEqual([]);
    const name = form.getByRole('textbox', { name: /^Name of the role/ });
    await app.user.type(name, ' Warehouse keeper ');
    // Under an Admin first: the work of another role is not offered.
    expect(form.getAllByRole('checkbox').map((box) => box.closest('label')?.textContent)).toEqual([
      'Keep the hub',
      'Check the pincodes',
    ]);
    await app.user.click(form.getByRole('checkbox', { name: 'Check the pincodes' }));
    await app.user.click(form.getByRole('radio', { name: /^Super Admin/ }));
    await waitFor(() => {
      expect(form.queryByRole('checkbox', { name: 'Keep the hub' })).not.toBeInTheDocument();
    });
    // What was ticked for the other role is not ticked for this one.
    expect(form.getByRole('checkbox', { name: 'Check the pincodes' })).not.toBeChecked();
    await app.user.click(form.getByRole('checkbox', { name: 'Keep the main warehouse' }));
    await app.user.click(form.getByRole('button', { name: 'Make the role' }));
    expect(await screen.findAllByText('The role Warehouse keeper is made')).not.toHaveLength(0);
    expect(app.fake.inputs('subRoleCreate')).toEqual([
      {
        body: {
          name: 'Warehouse keeper',
          base: 'superAdmin',
          permissions: ['logistics.warehouse.manage'],
        },
      },
    ]);
    expect(name).toHaveValue('');
    expect(form.getByRole('radio', { name: /^Admin/ })).toBeChecked();
    for (const box of form.getAllByRole('checkbox')) expect(box).not.toBeChecked();
    await waitFor(() => {
      expect(app.fake.inputs('subRoles')).toHaveLength(2);
    });
  });

  it('a State Admin’s work has the legal checklist too; a new permission is said by its name', async () => {
    const app = openRoles({
      subRoles: () =>
        Promise.resolve({
          subRoles: [],
          choices: { ...roles().choices, superAdmin: ['orders.parcel.pack'] },
        }),
    });
    const form = await makeForm();
    await app.user.click(form.getByRole('radio', { name: /^State Admin/ }));
    expect(
      await form.findByRole('checkbox', { name: 'Keep the legal checklist' }),
    ).toBeInTheDocument();
    await app.user.click(form.getByRole('radio', { name: /^Super Admin/ }));
    expect(await form.findByRole('checkbox', { name: 'orders.parcel.pack' })).toBeInTheDocument();
    expect(screen.getByText('You have made no role yet.')).toBeInTheDocument();
  });

  it('a name that is taken is said in the form, and one with no letter is not sent', async () => {
    const message = 'There is a role with this name already. Choose another.';
    const app = openRoles({
      subRoleCreate: fails(
        apiError(409, 'IDENTITY_SUB_ROLE_EXISTS', message, { issues: [{ path: 'name', message }] }),
      ),
    });
    const form = await makeForm();
    const name = form.getByRole('textbox', { name: /^Name of the role/ });
    await app.user.type(name, '--');
    await app.user.click(form.getByRole('button', { name: 'Make the role' }));
    expect(await form.findByText('A name has a letter or a number.')).toBeInTheDocument();
    await app.user.clear(name);
    await app.user.type(name, 'www.orders');
    expect(await form.findByText('A name cannot have a link in it.')).toBeInTheDocument();
    expect(app.fake.inputs('subRoleCreate')).toEqual([]);
    await app.user.clear(name);
    await app.user.type(name, 'Admin');
    await app.user.click(form.getByRole('button', { name: 'Make the role' }));
    expect(await form.findByText(message)).toBeInTheDocument();
    expect(name).toHaveValue('Admin');
  });

  it('shows who has each and what they do; one in use says how it can be deleted', async () => {
    const app = openRoles({
      subRoles: () =>
        Promise.resolve(
          roles(
            subRole({ people: 2, invites: 1 }),
            subRole({
              id: `stateAdmin${id(32)}`,
              name: 'Viewer',
              base: 'stateAdmin',
              permissions: [],
            }),
          ),
        ),
    });
    const used = await card('Pincode checker');
    expect(used.getByText('Under Admin')).toBeInTheDocument();
    expect(used.getByText('In a sub-district, in the Admin app.')).toBeInTheDocument();
    expect(used.getByText('Check the pincodes')).toBeInTheDocument();
    expect(used.getByRole('link', { name: '1 invite' })).toHaveAttribute(
      'href',
      '/staff?view=invites',
    );
    expect(used.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
    expect(used.getByText(/^It can be deleted once nobody has it/)).toBeInTheDocument();
    expectButtonsNamedAsWritten(used);
    const free = await card('Viewer');
    expect(free.getByText('Only looks at the area')).toBeInTheDocument();
    expect(free.getByText('Nobody')).toBeInTheDocument();
    expect(free.getByRole('button', { name: 'Delete Viewer' })).toBeInTheDocument();
    // Its people, by the role in the address.
    app.fake.reply('staff', () => Promise.resolve(page(asha({ role: null, subRole: ofChecker }))));
    await app.user.click(used.getByRole('link', { name: '2 people' }));
    await waitFor(() => {
      expect(app.where()).toBe(`/staff?role=${CHECKER}`);
    });
    const person = await card('Asha Patil');
    expect(person.getByText('Pincode checker')).toBeInTheDocument();
    expect(person.getByText(/Under Admin\.$/)).toBeInTheDocument();
    expect(app.fake.inputs('staff').at(-1)).toEqual({ query: { role: CHECKER } });
    const filter = within(screen.getByRole('navigation', { name: 'Roles' }));
    expect(filter.getByRole('link', { name: 'Pincode checker' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('changes one after saying for how many it is, with the change that the form was opened on', async () => {
    const app = openRoles({
      subRoles: () => Promise.resolve(roles(subRole({ people: 2, invites: 1 }))),
      subRoleChange: () => Promise.resolve(subRole({ name: 'Hub keeper' })),
    });
    await app.user.click(
      (await card('Pincode checker')).getByRole('button', { name: 'Change Pincode checker' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Change Pincode checker' }));
    expect(dialog.getByText('2 people have this role')).toBeInTheDocument();
    expect(
      dialog.getByText(/^The change is theirs at once.*1 invite to it waits/),
    ).toBeInTheDocument();
    // The role that it is under stays for good.
    expect(dialog.queryByRole('radio')).not.toBeInTheDocument();
    const name = dialog.getByRole('textbox', { name: /^Name of the role/ });
    expect(dialog.getByRole('checkbox', { name: 'Check the pincodes' })).toBeChecked();
    await app.user.clear(name);
    await app.user.type(name, 'Hub keeper');
    await app.user.click(dialog.getByRole('checkbox', { name: 'Keep the hub' }));
    await app.user.click(dialog.getByRole('checkbox', { name: 'Check the pincodes' }));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('The role Hub keeper is changed')).not.toHaveLength(0);
    expect(app.fake.inputs('subRoleChange')).toEqual([
      {
        params: { subRoleId: CHECKER },
        body: {
          name: 'Hub keeper',
          permissions: ['logistics.hub.manage'],
          seen: '2026-12-20T05:00:00.000Z',
        },
      },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it.each([
    [{ people: 1 }, '1 person has this role'],
    [{ invites: 2 }, /^2 invites to it wait: who accepts gets the role as it is then\.$/],
    [{}, 'Nobody has this role now.'],
  ])('says whom a change is for: %j', async (counts, words) => {
    const app = openRoles({ subRoles: () => Promise.resolve(roles(subRole(counts))) });
    await app.user.click(await screen.findByRole('button', { name: 'Change Pincode checker' }));
    expect(within(await screen.findByRole('dialog')).getByText(words)).toBeInTheDocument();
  });

  it('someone else changed it first: nothing is lost, and the new values can be loaded', async () => {
    const message = 'Someone changed this role after you opened it, so nothing was saved.';
    const app = openRoles({ subRoleChange: fails(apiError(409, 'CONFLICT', message)) });
    await app.user.click(await screen.findByRole('button', { name: 'Change Pincode checker' }));
    const dialog = within(await screen.findByRole('dialog'));
    const name = dialog.getByRole('textbox', { name: /^Name of the role/ });
    await app.user.type(name, ' two');
    const later = '2026-12-21T05:00:00.000Z';
    app.fake.reply('subRoles', () =>
      Promise.resolve(
        roles(
          subRole({ name: 'Hub checker', permissions: ['logistics.hub.manage'], updatedAt: later }),
        ),
      ),
    );
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText(message)).toBeInTheDocument();
    expect(name).toHaveValue('Pincode checker two');
    await app.user.click(await dialog.findByRole('button', { name: 'Load the new values' }));
    expect(name).toHaveValue('Hub checker');
    expect(dialog.getByRole('checkbox', { name: 'Keep the hub' })).toBeChecked();
    expect(dialog.getByRole('checkbox', { name: 'Check the pincodes' })).not.toBeChecked();
    app.fake.reply('subRoleChange', () => Promise.resolve(subRole()));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('subRoleChange').at(-1)).toMatchObject({ body: { seen: later } });
    });
  });

  it('deletes one after a question, which says what it means for those who had it', async () => {
    const app = openRoles({
      subRoles: () => Promise.resolve(roles(subRole({ peopleBefore: 3 }))),
      subRoleRemove: () => Promise.resolve(undefined),
    });
    await app.user.click(await screen.findByRole('button', { name: 'Delete Pincode checker' }));
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'Delete Pincode checker?' }),
    );
    expect(dialog.getByText(/^3 people had it before\..*on another email\.$/)).toBeInTheDocument();
    app.fake.reply('subRoles', () => Promise.resolve(roles()));
    await app.user.click(dialog.getByRole('button', { name: 'Delete' }));
    expect(await screen.findAllByText('The role Pincode checker is deleted')).not.toHaveLength(0);
    expect(app.fake.inputs('subRoleRemove')).toEqual([{ params: { subRoleId: CHECKER } }]);
    expect(await screen.findByText('You have made no role yet.')).toBeInTheDocument();
    // The button went with the role: the keyboard is on the tab (DS-8.4).
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Roles' })).toHaveFocus();
    });
  });

  it.each([
    ['done all the same', roles(), 'The role Pincode checker is deleted'],
    ['not done', roles(subRole()), 'Not deleted'],
  ])('deleted with no answer, the list says how it went: %s', async (_, now, title) => {
    const app = openRoles({ subRoleRemove: fails(lost) });
    await app.user.click(await screen.findByRole('button', { name: 'Delete Pincode checker' }));
    app.fake.reply('subRoles', () => Promise.resolve(now));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findAllByText(title)).not.toHaveLength(0);
  });

  it('given to someone meanwhile: the refusal is said in the server’s words', async () => {
    const message = 'Someone has this role now, or an invite to it waits.';
    const app = openRoles({
      subRoleRemove: fails(apiError(409, 'IDENTITY_SUB_ROLE_IN_USE', message)),
    });
    await app.user.click(await screen.findByRole('button', { name: 'Delete Pincode checker' }));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );
    expect(await screen.findAllByText('Not deleted')).not.toHaveLength(0);
    expect(screen.getAllByText(message)).not.toHaveLength(0);
  });

  it('without the right to make roles they are only shown', async () => {
    openRoles(
      {},
      OWNER_PERMISSIONS.filter((name) => name !== identityPermissions.subRoleManage.name),
    );
    expect((await card('Pincode checker')).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Make a role' })).not.toBeInTheDocument();
  });

  it('a list that does not load says so and can be tried again', async () => {
    const app = openRoles({ subRoles: fails(lost) });
    expect(await screen.findByText('The roles did not load')).toBeInTheDocument();
    app.fake.reply('subRoles', () => Promise.resolve(roles(subRole())));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await card('Pincode checker');
  });
});

describe('a role that Master made, on people and invites (D-546)', () => {
  it('one more place is of the level of the role it is under, and is said by its name', async () => {
    const app = openStaff({
      staff: () => Promise.resolve(page(asha({ role: null, subRole: ofChecker }))),
      roleGive: () => Promise.resolve(asha().grants[0]),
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
    // A lost phone is another matter.
    expect(person.getByRole('button', { name: /^Reset the authenticator/ })).toBeInTheDocument();
  });

  it('is in the invite’s roles, with a place of its level', async () => {
    const app = openStaff(
      {
        subRoles: () =>
          Promise.resolve(
            roles(subRole({ id: `stateAdmin${id(33)}`, name: 'Legal keeper', base: 'stateAdmin' })),
          ),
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

  it('the invites work without the roles, and say that those did not load', async () => {
    openStaff(
      { subRoles: fails(lost), invites: () => Promise.resolve({ invites: [invite()] }) },
      { path: '/staff?view=invites' },
    );
    expect(await screen.findByText('The roles that you made did not load')).toBeInTheDocument();
    await card('Meera Rao');
    expect(screen.getByRole('form', { name: 'Invite someone' })).toBeInTheDocument();
  });
});
