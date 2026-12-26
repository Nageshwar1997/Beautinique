import { addIstDays, istDay } from '@beautinique/shared-clock';
import { identityPermissions } from '@beautinique/shared-contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { day } from '../src/format.ts';
import { lastDayField, placeCodeField } from '../src/staff-parts.tsx';
import {
  OWNER_PERMISSIONS,
  apiError,
  fails,
  openMaster,
  sessionOf,
  type Reply,
  type RouteName,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const id = (n: number) => n.toString(16).padStart(24, '0');
const FRESH = new Date(Date.now() + 3_600_000).toISOString();
const TODAY = istDay(new Date());
const YEAR = addIstDays(TODAY, 365);
/** No answer came: the change may have been made all the same. */
const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');

const PUNE = { level: 'subDistrict', code: 4194, name: 'Haveli', within: 'Pune, Maharashtra' };
const grant = (n: number, overrides: Record<string, unknown> = {}) => ({
  id: id(n),
  place: PUNE,
  since: '2026-12-20T05:00:00.000Z',
  lastDay: YEAR,
  endsSoon: false,
  ...overrides,
});
const asha = (overrides: Record<string, unknown> = {}) => ({
  accountId: id(1),
  name: 'Asha Patil',
  email: 'asha@example.com',
  role: 'admin',
  you: false,
  joinedAt: '2026-12-20T05:00:00.000Z',
  grants: [grant(11)],
  ...overrides,
});
const owner = {
  accountId: sessionOf().accountId,
  name: null,
  email: 'owner@example.com',
  role: 'master',
  you: true,
  joinedAt: '2026-12-01T05:00:00.000Z',
  grants: [grant(12, { place: null })],
};
const page = (...staff: unknown[]) => ({ staff, next: null });

const area = (code: number, name: string, gaps: string[] = []) => ({ code, name, gaps });
const PLACES: Partial<Record<RouteName, Reply>> = {
  areaStates: () =>
    Promise.resolve({ items: [area(27, 'Maharashtra'), area(99, 'Old State', ['retired'])] }),
  areaState: () => Promise.resolve({ districts: [area(490, 'Pune')] }),
  areaDistrict: () =>
    Promise.resolve({ subDistricts: [area(4194, 'Haveli'), area(4195, 'Mulshi')] }),
};

function openStaff(
  replies: Partial<Record<RouteName, Reply>> = {},
  options: { path?: string; permissions?: readonly string[] } = {},
) {
  return openMaster({
    path: '/staff',
    stepUpUntil: FRESH,
    ...options,
    replies: { staff: () => Promise.resolve(page(asha(), owner)), ...PLACES, ...replies },
  });
}
type App = ReturnType<typeof openStaff>;

const card = async (name: string) => within(await screen.findByRole('region', { name }));

/** Types into a combo box and takes the option. */
async function choose(
  app: App,
  scope: Pick<typeof screen, 'getByRole'>,
  name: RegExp,
  option: string,
) {
  const box = scope.getByRole('combobox', { name });
  await waitFor(() => {
    expect(box).toBeEnabled();
  });
  await app.user.type(box, option.slice(0, 3));
  await app.user.click(await screen.findByRole('option', { name: option }));
}

/** Whoever says the words on a button finds it: its name has them as they stand (WCAG 2.5.3). */
function expectButtonsNamedAsWritten(scope: Pick<typeof screen, 'getAllByRole'>) {
  for (const button of scope.getAllByRole('button')) {
    const label = button.getAttribute('aria-label');
    if (label !== null) expect(label).toContain(button.textContent);
  }
}

describe('the Staff page (AC-MASTER-6, D-545)', () => {
  it('shows each person with the role, the places and their last day; nobody changes their own', async () => {
    openStaff({
      staff: () =>
        Promise.resolve(
          page(
            asha({ grants: [grant(11, { lastDay: '2026-12-31', endsSoon: true })] }),
            asha({ accountId: id(2), name: 'Ravi Joshi', email: 'ravi@example.com', grants: [] }),
            owner,
          ),
        ),
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Staff' })).toBeInTheDocument();
    const first = await card('Asha Patil');
    expect(first.getByText('Admin')).toBeInTheDocument();
    expect(first.getByText('Haveli, Pune, Maharashtra')).toBeInTheDocument();
    expect(first.getByText(`Last day ${day('2026-12-31')}`)).toBeInTheDocument();
    expect(first.getByText('Ends soon')).toBeInTheDocument();
    expect(first.getAllByRole('button')).toHaveLength(4);
    expectButtonsNamedAsWritten(first);
    const second = await card('Ravi Joshi');
    expect(second.getByText('No place now, so they cannot sign in.')).toBeInTheDocument();
    const self = await card('owner@example.com');
    expect(self.getByText('You')).toBeInTheDocument();
    expect(self.getByText('All of India')).toBeInTheDocument();
    expect(self.queryByRole('button')).not.toBeInTheDocument();
  });

  it('without the right to appoint or reset it only shows', async () => {
    openStaff(
      {},
      {
        permissions: OWNER_PERMISSIONS.filter(
          (name) =>
            name !== identityPermissions.staffAppoint.name &&
            name !== identityPermissions.authenticatorReset.name,
        ),
      },
    );
    expect((await card('Asha Patil')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('a role is in the address, a name looked for is not', async () => {
    const app = openStaff();
    await card('Asha Patil');
    app.fake.reply('staff', () => Promise.resolve(page()));
    await app.user.click(screen.getByRole('link', { name: 'Super Admin' }));
    await waitFor(() => {
      expect(app.where()).toBe('/staff?role=superAdmin');
    });
    expect(await screen.findByText('Nobody has this role yet.')).toBeInTheDocument();
    await app.user.type(screen.getByRole('searchbox', { name: 'Name or email' }), 'ash');
    await app.user.click(screen.getByRole('button', { name: 'Find' }));
    expect(await screen.findByText('Nobody here has that name or email.')).toBeInTheDocument();
    expect(app.where()).toBe('/staff?role=superAdmin');
    expect(app.fake.inputs('staff').at(-1)).toEqual({
      query: { role: 'superAdmin', find: 'ash' },
    });
    await app.user.click(screen.getByRole('button', { name: 'Show everyone' }));
    expect(await screen.findByText('Nobody has this role yet.')).toBeInTheDocument();
    // The button went with the filter: the keyboard is in the search (DS-8.4).
    expect(screen.getByRole('searchbox', { name: 'Name or email' })).toHaveFocus();
    expect(screen.getByRole('searchbox', { name: 'Name or email' })).toHaveValue('');
  });

  it('"Load more" brings the next people', async () => {
    const app = openStaff({
      staff: (input: { query: { cursor?: string } }) =>
        Promise.resolve(
          input.query.cursor === undefined
            ? { staff: [asha()], next: id(1) }
            : page(asha({ accountId: id(2), name: 'Ravi Joshi' })),
        ),
    });
    await app.user.click(await screen.findByRole('button', { name: 'Load more' }));
    await card('Ravi Joshi');
    await card('Asha Patil');
    expect(app.fake.inputs('staff').at(-1)).toEqual({ query: { cursor: id(1) } });
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    // SR-094: "Load more" is the person's own act; both pages read again behind the page are not.
    expect(app.fake.inBackground('staff')).toEqual([false, false]);
    await app.readAgain('staff');
    await waitFor(() => {
      expect(app.fake.inBackground('staff')).toEqual([false, false, true, true]);
    });
  });

  it('gives one more place, a level at a time, for a year unless another day is chosen', async () => {
    const app = openStaff({ roleGive: () => Promise.resolve(grant(13)) });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: 'Give a place to Asha Patil' }),
    );
    const dialog = within(
      await screen.findByRole('dialog', { name: 'One more place for Asha Patil' }),
    );
    await app.user.click(dialog.getByRole('button', { name: 'Give the place' }));
    expect(await dialog.findByText('Choose the place.')).toBeInTheDocument();
    expect(app.fake.inputs('roleGive')).toEqual([]);
    expect(dialog.getByRole('combobox', { name: /^Sub-district/ })).toBeDisabled();
    await choose(app, dialog, /^State/, 'Maharashtra');
    await choose(app, dialog, /^District/, 'Pune');
    await choose(app, dialog, /^Sub-district/, 'Haveli');
    await app.user.click(dialog.getByRole('button', { name: 'Give the place' }));
    expect(
      await screen.findAllByText('Asha Patil is an Admin of Haveli, Pune, Maharashtra'),
    ).not.toHaveLength(0);
    expect(app.fake.inputs('roleGive')).toEqual([
      { params: { accountId: id(1) }, body: { placeCode: 4194, lastDay: YEAR } },
    ]);
    await waitFor(() => {
      expect(app.fake.inputs('staff')).toHaveLength(2);
    });
  });

  it('a place that the last import no longer had cannot be chosen', async () => {
    const app = openStaff({
      staff: () => Promise.resolve(page(asha({ role: 'stateAdmin' }))),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: 'Give a place to Asha Patil' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    // A State Admin's place is a state: nothing below it is asked for.
    expect(dialog.getAllByRole('combobox')).toHaveLength(1);
    await app.user.type(dialog.getByRole('combobox', { name: /^State/ }), 'a');
    expect(await screen.findByRole('option', { name: 'Maharashtra' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Old State' })).not.toBeInTheDocument();
  });

  it('the server’s refusal of a place stays in the form', async () => {
    const message = 'This account already has its role in this place.';
    const app = openStaff({
      staff: () => Promise.resolve(page(asha({ role: 'stateAdmin' }))),
      roleGive: fails(apiError(409, 'IDENTITY_GRANT_EXISTS', message)),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: 'Give a place to Asha Patil' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await choose(app, dialog, /^State/, 'Maharashtra');
    await app.user.click(dialog.getByRole('button', { name: 'Give the place' }));
    expect(await dialog.findByText(message)).toBeInTheDocument();
  });

  it('changes a last day, and sends nothing for a day that is over', async () => {
    const soon = addIstDays(TODAY, 10);
    const app = openStaff({
      staff: () => Promise.resolve(page(asha({ grants: [grant(11, { lastDay: soon })] }))),
      roleChange: () => Promise.resolve(grant(11, { lastDay: soon })),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: /^Change the last day of Asha/ }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Change the last day' }));
    const parts = dialog.getAllByRole('spinbutton');
    const year = parts.find((part) => /year/i.test(part.getAttribute('aria-label') ?? ''));
    if (year === undefined) throw new Error('no year');
    await app.user.type(year, '2020');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await dialog.findByText(`Choose a day from today to ${day(YEAR)}.`)).toBeInTheDocument();
    expect(app.fake.inputs('roleChange')).toEqual([]);
    await app.user.click(year);
    await app.user.keyboard(soon.slice(0, 4));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Last day changed')).not.toHaveLength(0);
    expect(app.fake.inputs('roleChange')).toEqual([
      { params: { accountId: id(1), grantId: id(11) }, body: { lastDay: soon } },
    ]);
  });

  it('takes a place away after a question; the only one says that they are signed out', async () => {
    const app = openStaff({ roleRemove: () => Promise.resolve(undefined) });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: /^Take away Haveli/ }),
    );
    const dialog = within(await screen.findByRole('alertdialog'));
    expect(dialog.getByText(/^This is their only place: they are signed out/)).toBeInTheDocument();
    app.fake.reply('staff', () => Promise.resolve(page(asha({ grants: [] }), owner)));
    await app.user.click(dialog.getByRole('button', { name: 'Take away' }));
    expect(
      await screen.findAllByText('Asha Patil no longer has Haveli, Pune, Maharashtra'),
    ).not.toHaveLength(0);
    expect(app.fake.inputs('roleRemove')).toEqual([
      { params: { accountId: id(1), grantId: id(11) } },
    ]);
    expect(await screen.findByText('No place now, so they cannot sign in.')).toBeInTheDocument();
  });

  it.each([
    ['done all the same', [], 'Asha Patil no longer has Haveli, Pune, Maharashtra'],
    ['not done', [grant(11)], 'Not taken away'],
  ])('with no answer the list says how it went: %s', async (_, grants, title) => {
    const app = openStaff({ roleRemove: fails(lost) });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: /^Take away Haveli/ }),
    );
    app.fake.reply('staff', () => Promise.resolve(page(asha({ grants }))));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Take away' }),
    );
    expect(await screen.findAllByText(title)).not.toHaveLength(0);
  });

  it('a reset shows the setup token once, until it is handed over', async () => {
    const setupToken = 'dummy-setup-token';
    const app = openStaff({
      authenticatorReset: () =>
        Promise.resolve({ setupToken, expiresAt: '2026-12-29T05:00:00.000Z' }),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', {
        name: 'Reset the authenticator of Asha Patil',
      }),
    );
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset' }),
    );
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'The setup token of Asha Patil' }),
    );
    expect(dialog.getByText(setupToken)).toBeInTheDocument();
    expect(app.fake.inputs('authenticatorReset')).toEqual([{ params: { accountId: id(1) } }]);
    await app.user.click(dialog.getByRole('button', { name: 'I gave it to them' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    // Nothing of the app keeps it.
    const kept = app.queryClient.getMutationCache().getAll();
    expect(JSON.stringify(kept.map(({ state }) => state))).not.toContain(setupToken);
    expect(document.body.innerHTML).not.toContain(setupToken);
  });

  it('leaving with a setup token on the screen asks first', async () => {
    const setupToken = 'dummy-setup-token';
    const app = openStaff({
      authenticatorReset: () =>
        Promise.resolve({ setupToken, expiresAt: '2026-12-29T05:00:00.000Z' }),
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', {
        name: 'Reset the authenticator of Asha Patil',
      }),
    );
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset' }),
    );
    await screen.findByText(setupToken);
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    // The other tab of the same page would lose it too.
    await act(() => app.router.navigate('/staff?view=invites'));
    const question = { name: 'Leave without the setup token?' };
    await app.user.click(
      within(await screen.findByRole('alertdialog', question)).getByRole('button', {
        name: 'Stay and copy it',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog', question)).not.toBeInTheDocument();
    });
    expect(screen.getByText(setupToken)).toBeInTheDocument();
    expect(app.where()).toBe('/staff');
    await act(() => app.router.navigate('/staff?view=invites'));
    await app.user.click(
      within(await screen.findByRole('alertdialog', question)).getByRole('button', {
        name: 'Leave',
      }),
    );
    await waitFor(() => {
      expect(app.where()).toBe('/staff?view=invites');
    });
    expect(screen.queryByText(setupToken)).not.toBeInTheDocument();
  });

  it('SR-094: the list read again behind the page is not the person’s own act', async () => {
    const app = openStaff();
    await card('Asha Patil');
    await app.readAgain('staff');
    await waitFor(() => {
      expect(app.fake.inBackground('staff')).toEqual([false, true]);
    });
  });

  it('a reset that failed says to do it again', async () => {
    const app = openStaff({ authenticatorReset: fails(lost) });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', {
        name: 'Reset the authenticator of Asha Patil',
      }),
    );
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Reset' }),
    );
    expect(await screen.findAllByText('No setup token came back')).not.toHaveLength(0);
  });

  it('a change with no code given is not sent and says nothing', async () => {
    const app = openMaster({
      path: '/staff',
      replies: { staff: () => Promise.resolve(page(asha())), ...PLACES },
    });
    await app.user.click(
      (await card('Asha Patil')).getByRole('button', { name: /^Take away Haveli/ }),
    );
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Take away' }),
    );
    const code = within(await screen.findByRole('dialog', { name: "Confirm it's you" }));
    await app.user.click(code.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(app.fake.inputs('roleRemove')).toEqual([]);
    expect(screen.queryByText('Not taken away')).not.toBeInTheDocument();
  });
});

const invite = (overrides: Record<string, unknown> = {}) => ({
  id: id(21),
  name: 'Meera Rao',
  email: 'meera@example.com',
  role: 'admin',
  place: PUNE,
  lastDay: YEAR,
  sentAt: '2026-12-26T05:00:00.000Z',
  expiresAt: '2026-12-29T05:00:00.000Z',
  expired: false,
  ...overrides,
});

describe('the invites (AC-IDENTITY-10, SR-025)', () => {
  const openInvites = (
    replies: Partial<Record<RouteName, Reply>> = {},
    permissions?: readonly string[],
  ) =>
    openStaff(
      { invites: () => Promise.resolve({ invites: [invite()] }), ...replies },
      { path: '/staff?view=invites', ...(permissions === undefined ? {} : { permissions }) },
    );
  const form = async () => within(await screen.findByRole('form', { name: 'Invite someone' }));

  it('sends an invite with its role, place and last day, and is empty again after it', async () => {
    const app = openInvites({ inviteCreate: () => Promise.resolve(invite()) });
    const fields = await form();
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    expect(await fields.findByText('Write their name.')).toBeInTheDocument();
    expect(app.fake.inputs('inviteCreate')).toEqual([]);
    await app.user.type(fields.getByRole('textbox', { name: /^Name/ }), 'Meera Rao');
    await app.user.type(fields.getByRole('textbox', { name: /^Email/ }), 'meera@example.com');
    await choose(app, fields, /^State/, 'Maharashtra');
    await choose(app, fields, /^District/, 'Pune');
    await choose(app, fields, /^Sub-district/, 'Haveli');
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findAllByText('Meera Rao is invited')).not.toHaveLength(0);
    expect(app.fake.inputs('inviteCreate')).toEqual([
      {
        body: {
          name: 'Meera Rao',
          email: 'meera@example.com',
          role: 'admin',
          placeCode: 4194,
          lastDay: YEAR,
        },
      },
    ]);
    expect(fields.getByRole('textbox', { name: /^Name/ })).toHaveValue('');
    expect(fields.getByRole('combobox', { name: /^State/ })).toHaveValue('');
    await waitFor(() => {
      expect(app.fake.inputs('invites')).toHaveLength(2);
    });
  });

  it('another role asks for a place of its own level', async () => {
    const app = openInvites({ inviteCreate: () => Promise.resolve(invite()) });
    const fields = await form();
    await choose(app, fields, /^State/, 'Maharashtra');
    await choose(app, fields, /^District/, 'Pune');
    await choose(app, fields, /^Sub-district/, 'Haveli');
    await app.user.click(fields.getByRole('button', { name: /Role/ }));
    await app.user.click(await screen.findByRole('option', { name: 'Super Admin' }));
    await waitFor(() => {
      expect(fields.queryByRole('combobox', { name: /^Sub-district/ })).not.toBeInTheDocument();
    });
    // The Admin's place is not sent as a Super Admin's.
    await app.user.type(fields.getByRole('textbox', { name: /^Name/ }), 'Meera Rao');
    await app.user.type(fields.getByRole('textbox', { name: /^Email/ }), 'meera@example.com');
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    expect(await fields.findByText('Choose the place.')).toBeInTheDocument();
    expect(app.fake.inputs('inviteCreate')).toEqual([]);
  });

  it('an email off the allowlist is said at its field', async () => {
    const message = 'This email is not on the allowlist. Add it there first.';
    const app = openInvites({
      inviteCreate: fails(
        apiError(422, 'IDENTITY_INVITE_NOT_ALLOWLISTED', message, {
          issues: [{ path: 'email', message }],
        }),
      ),
    });
    const fields = await form();
    const email = fields.getByRole('textbox', { name: /^Email/ });
    await app.user.type(fields.getByRole('textbox', { name: /^Name/ }), 'Meera Rao');
    await app.user.type(email, 'meera@example.com');
    await choose(app, fields, /^State/, 'Maharashtra');
    await choose(app, fields, /^District/, 'Pune');
    await choose(app, fields, /^Sub-district/, 'Haveli');
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    await waitFor(() => {
      expect(email).toHaveAccessibleDescription(expect.stringContaining(message) as string);
    });
    expect(email).toHaveValue('meera@example.com');
  });

  it('shows how each invite stands, and sends one again', async () => {
    const app = openInvites({
      invites: () =>
        Promise.resolve({
          invites: [
            invite(),
            invite({ id: id(22), name: 'Ravi Joshi', sentAt: null }),
            invite({ id: id(23), name: 'Kiran Das', expired: true }),
          ],
        }),
      inviteSendAgain: () => Promise.resolve(invite({ id: id(22) })),
    });
    expect((await card('Meera Rao')).getByText('Waiting')).toBeInTheDocument();
    expect((await card('Ravi Joshi')).getByText('Email not sent')).toBeInTheDocument();
    expect((await card('Kiran Das')).getByText('Code ended')).toBeInTheDocument();
    expectButtonsNamedAsWritten(await card('Meera Rao'));
    await app.user.click(
      screen.getByRole('button', { name: 'Send again the invite of Ravi Joshi' }),
    );
    expect(
      await screen.findAllByText('A new code is on its way to meera@example.com'),
    ).not.toHaveLength(0);
    expect(app.fake.inputs('inviteSendAgain')).toEqual([{ params: { inviteId: id(22) } }]);
  });

  it('an email that did not go is said, on a new invite and on one sent again', async () => {
    const app = openInvites({
      inviteSendAgain: () => Promise.resolve(invite({ sentAt: null })),
    });
    await app.user.click(
      await screen.findByRole('button', { name: 'Send again the invite of Meera Rao' }),
    );
    expect(await screen.findAllByText('Its email did not go')).not.toHaveLength(0);
  });

  it.each([
    [
      'a new code went',
      () => Promise.resolve({ invites: [invite({ expiresAt: '2026-12-30T05:00:00.000Z' })] }),
      'A new code is on its way to meera@example.com',
    ],
    [
      'a new code whose email has not gone yet',
      () =>
        Promise.resolve({
          invites: [invite({ expiresAt: '2026-12-30T05:00:00.000Z', sentAt: null })],
        }),
      'Not known whether it was sent again',
    ],
    ['the code of before', () => Promise.resolve({ invites: [invite()] }), 'Not sent again'],
    [
      'the invite is gone',
      () => Promise.resolve({ invites: [] }),
      'Not known whether it was sent again',
    ],
    ['the list does not load', fails(lost), 'Not known whether it was sent again'],
  ])('sent again with no answer, the list says how it went: %s', async (_, invites, title) => {
    const app = openInvites({ inviteSendAgain: fails(lost) });
    const again = await screen.findByRole('button', { name: 'Send again the invite of Meera Rao' });
    app.fake.reply('invites', invites);
    await app.user.click(again);
    expect(await screen.findAllByText(title)).not.toHaveLength(0);
  });

  it('a refusal to send again is said in its own words, and nothing is read for it first', async () => {
    const message = 'This email is not on the allowlist. Add it there first.';
    const app = openInvites({
      inviteSendAgain: fails(
        apiError(422, 'IDENTITY_INVITE_NOT_ALLOWLISTED', message, {
          issues: [{ path: 'email', message }],
        }),
      ),
    });
    await app.user.click(
      await screen.findByRole('button', { name: 'Send again the invite of Meera Rao' }),
    );
    expect(await screen.findAllByText('Not sent again')).not.toHaveLength(0);
    expect(screen.getAllByText(message)).not.toHaveLength(0);
  });

  it('an emptied place or last day, and a hidden character in a name, are said at their fields', async () => {
    const app = openInvites({ inviteCreate: () => Promise.resolve(invite()) });
    const fields = await form();
    const name = fields.getByRole('textbox', { name: /^Name/ });
    await app.user.click(name);
    await app.user.paste('Meera\u200b Rao');
    await app.user.type(fields.getByRole('textbox', { name: /^Email/ }), 'meera@example.com');
    await choose(app, fields, /^State/, 'Maharashtra');
    await choose(app, fields, /^District/, 'Pune');
    await choose(app, fields, /^Sub-district/, 'Haveli');
    await app.user.clear(fields.getByRole('combobox', { name: /^Sub-district/ }));
    // Its list closes as the box is left.
    await app.user.tab();
    await app.user.click(fields.getByRole('button', { name: 'Send the invite' }));
    expect(await fields.findByText('Choose the place.')).toBeInTheDocument();
    expect(name).toHaveAccessibleDescription(
      expect.stringContaining('a hidden character came with it') as string,
    );
    expect(app.fake.inputs('inviteCreate')).toEqual([]);
    for (const [field, words] of [
      [placeCodeField, 'Choose the place.'],
      [lastDayField(TODAY), 'Choose the last day.'],
    ] as const) {
      for (const empty of [null, '']) {
        expect(field.safeParse(empty).error?.issues[0]?.message).toBe(words);
      }
    }
  });

  const ofAsha = invite({ name: 'Asha Patil', email: 'asha@example.com' });
  const openTab = async (app: App, name: string) => {
    const tabs = await screen.findByRole('navigation', { name: 'Staff' });
    await app.user.click(within(tabs).getByRole('link', { name }));
  };

  it('an invite accepted meanwhile: the person is there as soon as its going is seen', async () => {
    let accepted = false;
    const app = openStaff({
      staff: () => Promise.resolve(accepted ? page(asha(), owner) : page(owner)),
      invites: () => Promise.resolve({ invites: accepted ? [] : [ofAsha] }),
    });
    await card('owner@example.com');
    await openTab(app, 'Invites');
    await card('Asha Patil');
    accepted = true;
    // Refresh reads the page, not the open tab alone: the people read a moment ago are old now too.
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('No invite is waiting.')).toBeInTheDocument();
    await openTab(app, 'People');
    expect((await card('Asha Patil')).getByText('Haveli, Pune, Maharashtra')).toBeInTheDocument();
  });

  it('an invite accepted before it is cancelled: the people are read again', async () => {
    let accepted = false;
    const app = openStaff({
      staff: () => Promise.resolve(accepted ? page(asha(), owner) : page(owner)),
      invites: () => Promise.resolve({ invites: accepted ? [] : [ofAsha] }),
      inviteCancel: () => {
        accepted = true;
        return Promise.reject(apiError(404, 'NOT_FOUND', 'Not found.'));
      },
    });
    await card('owner@example.com');
    await openTab(app, 'Invites');
    await app.user.click((await card('Asha Patil')).getByRole('button', { name: /^Cancel/ }));
    const dialog = within(await screen.findByRole('alertdialog'));
    await app.user.click(dialog.getByRole('button', { name: 'Cancel the invite' }));
    expect(await screen.findByText('No invite is waiting.')).toBeInTheDocument();
    await openTab(app, 'People');
    expect((await card('Asha Patil')).getByText('Haveli, Pune, Maharashtra')).toBeInTheDocument();
  });

  it('cancels an invite after a question', async () => {
    const app = openInvites({ inviteCancel: () => Promise.resolve(undefined) });
    await app.user.click(
      await screen.findByRole('button', { name: 'Cancel the invite of Meera Rao' }),
    );
    const dialog = within(await screen.findByRole('alertdialog'));
    app.fake.reply('invites', () => Promise.resolve({ invites: [] }));
    await app.user.click(dialog.getByRole('button', { name: 'Cancel the invite' }));
    expect(await screen.findAllByText('The invite of Meera Rao is cancelled')).not.toHaveLength(0);
    expect(app.fake.inputs('inviteCancel')).toEqual([{ params: { inviteId: id(21) } }]);
    expect(await screen.findByText('No invite is waiting.')).toBeInTheDocument();
  });

  it('without the right to appoint the invites are only shown', async () => {
    openInvites(
      {},
      OWNER_PERMISSIONS.filter((name) => name !== identityPermissions.staffAppoint.name),
    );
    expect((await card('Meera Rao')).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Invite someone' })).not.toBeInTheDocument();
  });
});
