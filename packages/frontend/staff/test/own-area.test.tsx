import { dayWords } from '@beautinique/frontend-areas';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { inviteHref } from '../src/index.ts';
import {
  APPOINTER,
  HAVELI,
  MULSHI,
  NIPHAD,
  PUNE_PLACE,
  STATE_ADMIN_GIVES,
  SUPER_ADMIN_GIVES,
  YEAR,
  asha,
  grant,
  invite,
  mineOf,
  page,
} from './fixtures.ts';
import {
  apiError,
  card,
  choose,
  fails,
  lost,
  openStaff,
  type OpenOptions,
  type Replies,
} from './harness.tsx';

// The Staff page of a State Admin and of a Super Admin (D-547): the roles they give, in their own
// area alone. Whose list it is, the server says; what stands here is what they see of it.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const INVITES = { path: '/staff?view=invites' };
/** A Super Admin of Pune, which has two sub-districts. */
const openSuperAdmin = (replies: Replies = {}, options: OpenOptions = {}) =>
  openStaff(
    {
      givenRoles: () => SUPER_ADMIN_GIVES,
      myAreas: () => mineOf(HAVELI, MULSHI),
      invites: () => ({ invites: [] }),
      ...replies,
    },
    options,
  );
const openStateAdmin = (replies: Replies = {}, options: OpenOptions = {}) =>
  openStaff(
    {
      givenRoles: () => STATE_ADMIN_GIVES,
      areaStates: () => ({ items: [{ code: 27, name: 'Maharashtra', gaps: [] }] }),
      staff: () => page(asha({ role: 'superAdmin', grants: [grant(11, { place: PUNE_PLACE })] })),
      invites: () => ({ invites: [] }),
      ...replies,
    },
    options,
  );
const form = async () => within(await screen.findByRole('form', { name: 'Invite someone' }));

describe('the places of whoever invites (D-547 rule 1)', () => {
  it('a Super Admin’s only district is chosen, with its own sub-districts to choose from', async () => {
    const app = openSuperAdmin({ inviteCreate: () => invite() }, INVITES);
    const fields = await form();
    expect(await fields.findByRole('combobox', { name: /^District/ })).toHaveValue('Pune');
    expect(fields.queryByRole('combobox', { name: /^State/ })).not.toBeInTheDocument();
    await app.user.type(fields.getByRole('textbox', { name: /^Name/ }), 'Meera Rao');
    await app.user.type(fields.getByRole('textbox', { name: /^Email/ }), 'meera@example.com');
    await choose(app, fields, /^Sub-district/, 'Mulshi');
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findAllByText('Meera Rao is invited')).not.toHaveLength(0);
    expect(app.fake.inputs('inviteCreate')).toEqual([
      {
        body: {
          name: 'Meera Rao',
          email: 'meera@example.com',
          role: 'admin',
          placeCode: MULSHI.code,
          lastDay: YEAR,
        },
      },
    ]);
    // The walk down from the states is for whoever has a whole one.
    expect(app.fake.inputs('areaStates')).toEqual([]);
  });

  it('with two districts another one empties the sub-district', async () => {
    const app = openSuperAdmin({ myAreas: () => mineOf(HAVELI, MULSHI, NIPHAD) }, INVITES);
    const fields = await form();
    expect(await fields.findByRole('combobox', { name: /^District/ })).toHaveValue('');
    expect(fields.getByRole('combobox', { name: /^Sub-district/ })).toBeDisabled();
    await choose(app, fields, /^District/, 'Pune');
    await choose(app, fields, /^Sub-district/, 'Haveli');
    await app.user.clear(fields.getByRole('combobox', { name: /^District/ }));
    await choose(app, fields, /^District/, 'Nashik');
    expect(fields.getByRole('combobox', { name: /^Sub-district/ })).toHaveValue('');
    await app.user.type(fields.getByRole('combobox', { name: /^Sub-district/ }), 'i');
    expect(await screen.findByRole('option', { name: 'Niphad' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Haveli' })).not.toBeInTheDocument();
  });

  it('a State Admin’s only state is chosen, and the role is a Super Admin’s', async () => {
    const app = openStateAdmin({}, INVITES);
    const fields = await form();
    await waitFor(() => {
      expect(fields.getByRole('combobox', { name: /^State/ })).toHaveValue('Maharashtra');
    });
    expect(fields.queryByRole('combobox', { name: /^Sub-district/ })).not.toBeInTheDocument();
    await app.user.click(fields.getByRole('button', { name: /Role/ }));
    expect(screen.getAllByRole('option').map(({ textContent }) => textContent)).toEqual([
      'Super Admin',
    ]);
    // Whose the district's own sub-districts are is asked for an Admin's place alone.
    expect(app.fake.inputs('myAreas')).toEqual([]);
  });

  it.each([
    ['a Super Admin’s own', openSuperAdmin, 'myAreas'],
    ['a State Admin’s states', openStateAdmin, 'areaStates'],
  ] as const)('places that do not load can be tried again: %s', async (_, open, route) => {
    const app = open({ [route]: fails(lost) }, INVITES);
    const fields = await form();
    expect(await fields.findByText('The places did not load')).toBeInTheDocument();
    app.fake.reply(route, () =>
      route === 'myAreas'
        ? mineOf(HAVELI)
        : { items: [{ code: 27, name: 'Maharashtra', gaps: [] }] },
    );
    await app.user.click(fields.getByRole('button', { name: 'Try again' }));
    expect(await fields.findByRole('combobox', { name: /^District/ })).toBeInTheDocument();
    expect(fields.queryByText('The places did not load')).not.toBeInTheDocument();
  });

  it('roles that do not load can be tried again, and the invites are there meanwhile', async () => {
    const app = openSuperAdmin(
      { givenRoles: fails(lost), invites: () => ({ invites: [invite()] }) },
      INVITES,
    );
    expect(await screen.findByText('The roles to give did not load')).toBeInTheDocument();
    await card('Meera Rao');
    expect(screen.queryByRole('form', { name: 'Invite someone' })).not.toBeInTheDocument();
    app.fake.reply('givenRoles', () => SUPER_ADMIN_GIVES);
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await form();
  });
});

describe('the link from the page of a place (D-547 rule 3)', () => {
  it('opens the invite with its role and place chosen, once', async () => {
    const path = inviteHref('admin', { state: 27, district: 487, subDistrict: 4160 });
    expect(path).toBe('/staff?view=invites&role=admin&state=27&district=487&sub=4160');
    const app = openSuperAdmin(
      { myAreas: () => mineOf(HAVELI, NIPHAD), inviteCreate: () => invite() },
      { path },
    );
    const fields = await form();
    expect(await fields.findByRole('combobox', { name: /^District/ })).toHaveValue('Nashik');
    expect(fields.getByRole('combobox', { name: /^Sub-district/ })).toHaveValue('Niphad');
    await app.user.type(fields.getByRole('textbox', { name: /^Name/ }), 'Meera Rao');
    await app.user.type(fields.getByRole('textbox', { name: /^Email/ }), 'meera@example.com');
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findAllByText('Meera Rao is invited')).not.toHaveLength(0);
    expect(app.fake.inputs('inviteCreate')).toMatchObject([
      { body: { role: 'admin', placeCode: NIPHAD.code } },
    ]);
    // The next one is another person's, at another place.
    expect(fields.getByRole('combobox', { name: /^District/ })).toHaveValue('');
    expect(fields.getByRole('combobox', { name: /^Sub-district/ })).toHaveValue('');
  });

  it('for a State Admin too, down from the state', async () => {
    openStateAdmin({}, { path: inviteHref('superAdmin', { state: 27, district: 487 }) });
    const fields = await form();
    await waitFor(() => {
      expect(fields.getByRole('combobox', { name: /^District/ })).toHaveValue('Nashik');
    });
  });

  it('with a role that the person does not give it is an empty invite', async () => {
    openSuperAdmin({}, { path: inviteHref('superAdmin', { state: 27, district: 487 }) });
    const fields = await form();
    expect(await fields.findByRole('combobox', { name: /^District/ })).toHaveValue('Pune');
    expect(fields.getByRole('button', { name: /Role/ })).toHaveTextContent('Admin');
  });
});

describe('the people and the invites of an own area (D-547)', () => {
  it('with one role to give there is no choice of roles, and nobody yet says how to begin', async () => {
    openStateAdmin({ staff: () => page() });
    expect(
      await screen.findByText('Nobody yet. Invite someone from the Invites tab.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Roles' })).not.toBeInTheDocument();
  });

  it('says since when a place is theirs, and that they also work elsewhere, never where', async () => {
    const app = openSuperAdmin({ staff: () => page(asha({ elsewhere: true })) });
    const person = await card('Asha Patil');
    expect(person.getByText('Since 20 Dec 2026')).toBeInTheDocument();
    expect(person.getByText('Also works elsewhere.')).toBeInTheDocument();
    await app.user.click(person.getByRole('button', { name: /^Take away/ }));
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText('It works at once.')).toBeInTheDocument();
    expect(dialog.queryByText(/their only place/)).not.toBeInTheDocument();
  });

  it('whoever had a place here before and works elsewhere can still sign in', async () => {
    openSuperAdmin({ staff: () => page(asha({ grants: [], elsewhere: true })) });
    const person = await card('Asha Patil');
    expect(person.getByText('No place here now.')).toBeInTheDocument();
    expect(person.getByRole('button', { name: 'Give a place to Asha Patil' })).toBeInTheDocument();
  });

  it('an email that is not on the allowlist is for the Master, and the form stays as it is (Q-579)', async () => {
    const message = 'This email is not on the allowlist. Ask the Master to add it.';
    const app = openSuperAdmin(
      {
        inviteCreate: fails(
          apiError(422, 'IDENTITY_INVITE_NOT_ALLOWLISTED', message, {
            issues: [{ path: 'email', message }],
          }),
        ),
      },
      INVITES,
    );
    const fields = await form();
    const email = fields.getByRole('textbox', { name: /^Email/ });
    await app.user.type(fields.getByRole('textbox', { name: /^Name/ }), 'Meera Rao');
    await app.user.type(email, 'meera@example.com');
    await choose(app, fields, /^Sub-district/, 'Haveli');
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    await waitFor(() => {
      expect(email).toHaveAccessibleDescription(expect.stringContaining(message) as string);
    });
    expect(fields.getByRole('textbox', { name: /^Name/ })).toHaveValue('Meera Rao');
    expect(fields.getByRole('combobox', { name: /^Sub-district/ })).toHaveValue('Haveli');
  });

  it('an invite whose sender may not give the role now is stopped, until it is sent again', async () => {
    const app = openSuperAdmin(
      {
        invites: () => ({ invites: [invite({ stopped: true })] }),
        inviteSendAgain: () => invite(),
      },
      INVITES,
    );
    const stopped = await card('Meera Rao');
    expect(stopped.getByText('Stopped')).toBeInTheDocument();
    expect(stopped.queryByText('Waiting')).not.toBeInTheDocument();
    expect(stopped.getByText(/its code does not work\. Send it again/)).toBeInTheDocument();
    expect(stopped.queryByText(/works until/)).not.toBeInTheDocument();
    app.fake.reply('invites', () => ({ invites: [invite({ stopped: false })] }));
    await app.user.click(stopped.getByRole('button', { name: /^Send again/ }));
    expect(await (await card('Meera Rao')).findByText('Waiting')).toBeInTheDocument();
  });

  it('whoever only looks is not told to send a stopped invite again', async () => {
    openSuperAdmin(
      { invites: () => ({ invites: [invite({ stopped: true, expired: true })] }) },
      { ...INVITES, permissions: APPOINTER.filter((name) => !name.endsWith('appoint')) },
    );
    const stopped = await card('Meera Rao');
    // Its code has ended too: sent again, both are put right.
    expect(stopped.getByText('Code ended')).toBeInTheDocument();
    expect(stopped.getByText(/its code does not work\.$/)).toBeInTheDocument();
  });
});

describe('the page in an app', () => {
  it('has the app’s own tab after People and Invites', async () => {
    const app = openStaff(
      {},
      {
        props: {
          tabs: [
            { id: 'roles', label: 'Roles', routeKey: ['roles'], show: () => <p>The roles</p> },
          ],
        },
      },
    );
    const tabs = within(await screen.findByRole('navigation', { name: 'Staff' }));
    await app.user.click(tabs.getByRole('link', { name: 'Roles' }));
    expect(await screen.findByText('The roles')).toBeInTheDocument();
    expect(app.where()).toBe('/staff?view=roles');
  });

  it('a change reads the app’s own lists of who is where again', async () => {
    const alsoRead = [['who is where']];
    const app = openStaff({ roleChange: () => grant(11) }, { alsoRead });
    app.queryClient.setQueryData(['who is where', 490], 'Asha');
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: /^Change the last day/ }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(
      await screen.findAllByText(`Asha Patil, Haveli, Pune, Maharashtra: ${dayWords(YEAR)}.`),
    ).not.toHaveLength(0);
    expect(app.queryClient.getQueryState(['who is where', 490])?.isInvalidated).toBe(true);
  });
});
