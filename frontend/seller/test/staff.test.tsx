import { STORE_ROLE_NAMES, identityPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { StoreInvite, StoreMember, StoreStaff } from '../src/staff/store-staff.ts';
import { apiError, fails, openSeller, type OpenOptions } from './utils/harness.tsx';

// The Staff page of a store (D-554; SR-024): what its Account Owner sees and sends. Whose store it is
// is the server's to say, and no request of this page names one.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const FRESH = '2099-01-01T00:00:00.000Z';
const CHANGED = '2026-12-30T06:30:00.000Z';
const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');

const member = (its: Partial<StoreMember> = {}): StoreMember => ({
  accountId: '1'.repeat(24),
  name: 'Mohan Rao',
  email: 'mohan@example.com',
  role: 'catalogManager',
  since: '2026-12-30T06:30:00.000Z',
  lastDay: '2027-06-30',
  endsSoon: false,
  authenticator: false,
  keptUntil: null,
  updatedAt: CHANGED,
  ...its,
});
const invite = (its: Partial<StoreInvite> = {}): StoreInvite => ({
  id: '2'.repeat(24),
  name: 'Neha Kale',
  email: 'neha@example.com',
  role: 'sellerFinance',
  lastDay: '2027-06-30',
  sentAt: '2026-12-30T06:30:00.000Z',
  expiresAt: '2099-01-02T06:30:00.000Z',
  expired: false,
  ...its,
});
const staffOf = (
  people: StoreMember[] = [member()],
  invites: StoreInvite[] = [],
  limits: Partial<StoreStaff['limits']> = {},
): StoreStaff => ({ people, invites, limits: { people: 10, invitesLeft: 10, ...limits } });

const openStaff = (staff: StoreStaff, its: OpenOptions = {}) =>
  openSeller({
    path: '/staff',
    permissions: Object.values(identityPermissions).map(({ name }) => name),
    session: { stepUpUntil: FRESH },
    ...its,
    replies: { storeStaff: () => Promise.resolve(staff), ...its.replies },
  });
type App = ReturnType<typeof openStaff>;

const card = async (name: string) => within(await screen.findByRole('region', { name }));
const invites = async (app: App) => {
  await app.user.click(await screen.findByRole('link', { name: 'Invites' }));
};
async function choose(app: App, scope: Pick<typeof screen, 'getByRole'>, option: RegExp) {
  await app.user.click(scope.getByRole('button', { name: /Role/ }));
  await app.user.click(await screen.findByRole('option', { name: option }));
}
/** Whoever says the words on a button finds it: its name has them as they stand (WCAG 2.5.3). */
function expectButtonsNamedAsWritten() {
  for (const button of screen.getAllByRole('button')) {
    const label = button.getAttribute('aria-label');
    if (label !== null) expect(label).toContain(button.textContent);
  }
}

describe('the people of the store (D-554)', () => {
  it('shows each with the role, its last day and how they sign in, those whose role ended last', async () => {
    openStaff(
      staffOf(
        [
          member({
            accountId: '3'.repeat(24),
            name: 'Ravi Joshi',
            role: 'complianceQuality',
            lastDay: '2026-12-20',
            keptUntil: '2027-01-19',
          }),
          member({ endsSoon: true }),
          member({ accountId: '4'.repeat(24), name: 'Usha Pai', role: 'sellerFinance' }),
          member({ accountId: '5'.repeat(24), name: 'Tara Sen', authenticator: true }),
        ],
        [invite()],
      ),
    );
    const mohan = await card('Mohan Rao');
    expect(mohan.getByText('Catalog Manager')).toBeInTheDocument();
    expect(mohan.getByText('Last day 30 Jun 2027')).toBeInTheDocument();
    expect(mohan.getByText('Ends soon')).toBeInTheDocument();
    expect(mohan.getByText(/a code by email in a new browser/)).toBeInTheDocument();
    expect((await card('Usha Pai')).getByText(/No authenticator app yet/)).toBeInTheDocument();
    expect(
      (await card('Tara Sen')).getByText('Signs in with an authenticator app.'),
    ).toBeInTheDocument();
    const ravi = await card('Ravi Joshi');
    expect(ravi.getByText('Role ended')).toBeInTheDocument();
    expect(ravi.getByText(/a role again until 19 Jan 2027/)).toBeInTheDocument();
    expect(ravi.getAllByRole('button')).toHaveLength(1);
    // An invite holds a place, and a role that ended does not.
    expect(screen.getByText(/^4 of 10 people/)).toBeInTheDocument();
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual(['Mohan Rao', 'Usha Pai', 'Tara Sen', 'Ravi Joshi']);
    expectButtonsNamedAsWritten();
  });

  it('with nobody yet says where to begin; a read that failed can be tried again', async () => {
    const { fake, user } = openStaff(staffOf([]), {
      replies: { storeStaff: fails(apiError(500, 'INTERNAL', 'Something went wrong.')) },
    });
    expect(await screen.findByText('Your staff did not load')).toBeInTheDocument();
    fake.reply('storeStaff', () => Promise.resolve(staffOf([])));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Nobody yet/)).toBeInTheDocument();
  });

  it('gives another role and last day, and says what that asks of them', async () => {
    const after = member({ role: 'sellerFinance', lastDay: '2027-06-30' });
    const app = openStaff(staffOf(), {
      replies: { storeStaffChange: () => Promise.resolve(after) },
    });
    const mohan = await card('Mohan Rao');
    await app.user.click(
      mohan.getByRole('button', { name: 'Change the role or last day of Mohan Rao' }),
    );
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Change the role of Mohan Rao' }),
    );
    expect(dialog.getByText('Now Catalog Manager, until 30 Jun 2027.')).toBeInTheDocument();
    expect(dialog.queryByText(/signs them out/)).toBeNull();
    await choose(app, dialog, /^Finance/);
    expect(dialog.getByText(/they set one up when they sign in next/)).toBeInTheDocument();
    expect(dialog.getByText(/Another role signs them out/)).toBeInTheDocument();
    app.fake.reply('storeStaff', () => Promise.resolve(staffOf([after])));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('storeStaffChange')).toEqual([
        {
          params: { accountId: '1'.repeat(24) },
          body: { role: 'sellerFinance', lastDay: '2027-06-30', seen: CHANGED },
        },
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(app.toasts()).toEqual(['Mohan Rao: Finance']);
    expect(await (await card('Mohan Rao')).findByText('Finance')).toBeInTheDocument();
  });

  it('a form that is behind another tab says so, and loads what is there now', async () => {
    const now = member({ role: 'complianceQuality', updatedAt: '2026-12-31T06:30:00.000Z' });
    const app = openStaff(staffOf(), {
      replies: {
        storeStaffChange: fails(
          apiError(409, 'CONFLICT', 'Someone changed this since you opened it.'),
        ),
      },
    });
    await app.user.click(
      (await card('Mohan Rao')).getByRole('button', { name: /^Change the role or last day/ }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    await choose(app, dialog, /^Finance/);
    app.fake.reply('storeStaff', () => Promise.resolve(staffOf([now])));
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    expect(
      await dialog.findByText('Someone changed this since you opened it.'),
    ).toBeInTheDocument();
    app.fake.reply('storeStaffChange', () => Promise.resolve(now));
    await app.user.click(await dialog.findByRole('button', { name: 'Load the new values' }));
    expect(dialog.getByRole('button', { name: /Role/ })).toHaveTextContent('Compliance & Quality');
    await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    await waitFor(() => {
      expect(app.fake.inputs('storeStaffChange').at(-1)).toMatchObject({
        body: { role: 'complianceQuality', seen: '2026-12-31T06:30:00.000Z' },
      });
    });
  });

  it('takes a role away after a question, and it can be given again', async () => {
    const ended = member({ lastDay: '2026-12-31', keptUntil: '2027-01-30' });
    const app = openStaff(staffOf(), { replies: { storeStaffRemove: () => Promise.resolve() } });
    await app.user.click(
      (await card('Mohan Rao')).getByRole('button', { name: 'Take away the role of Mohan Rao' }),
    );
    const question = within(await screen.findByRole('alertdialog'));
    expect(question.getByText(/For 30 days you can give them a role again/)).toBeInTheDocument();
    app.fake.reply('storeStaff', () => Promise.resolve(staffOf([ended])));
    await app.user.click(question.getByRole('button', { name: 'Take away' }));
    const again = await screen.findByRole('button', { name: 'Give a role again to Mohan Rao' });
    expect(app.fake.inputs('storeStaffRemove')).toEqual([
      { params: { accountId: '1'.repeat(24) } },
    ]);
    expect(app.toasts()).toEqual(['Mohan Rao no longer has a role']);
    // The button that asked went with the change: the keyboard stays with the list (DS-8.4).
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'People' })).toHaveFocus();
    });

    app.fake.reply('storeStaffGiveAgain', () => Promise.resolve(member()));
    await app.user.click(again);
    const dialog = within(await screen.findByRole('dialog'));
    expect(
      dialog.getByText('They were Catalog Manager. They sign in as before.'),
    ).toBeInTheDocument();
    app.fake.reply('storeStaff', () => Promise.resolve(staffOf()));
    await app.user.click(dialog.getByRole('button', { name: 'Give the role' }));
    await waitFor(() => {
      expect(app.toasts()).toContain('Mohan Rao is back: Catalog Manager');
    });
    expect(app.fake.inputs('storeStaffGiveAgain')).toMatchObject([
      { params: { accountId: '1'.repeat(24) }, body: { role: 'catalogManager' } },
    ]);
  });

  it('a removal whose answer was lost says how it went, by the list', async () => {
    const app = openStaff(staffOf(), { replies: { storeStaffRemove: fails(lost) } });
    const take = async () => {
      await app.user.click(await screen.findByRole('button', { name: /^Take away the role/ }));
      await app.user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Take away' }),
      );
    };
    await take();
    await waitFor(() => {
      expect(app.toasts()).toEqual(['Not taken away']);
    });
    app.fake.reply('storeStaff', () =>
      Promise.resolve(staffOf([member({ keptUntil: '2027-01-30' })])),
    );
    await take();
    await waitFor(() => {
      expect(app.toasts()).toContain('Mohan Rao no longer has a role');
    });
  });

  it('a change needs a fresh code; with none given nothing is sent and nothing is said', async () => {
    const app = openStaff(staffOf(), { session: { stepUpUntil: null } });
    await app.user.click(await screen.findByRole('button', { name: /^Take away the role/ }));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Take away' }),
    );
    const code = within(await screen.findByRole('dialog', { name: "Confirm it's you" }));
    expect(code.getByText(/Take the role away from Mohan Rao/)).toBeInTheDocument();
    await app.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(app.fake.inputs('storeStaffRemove')).toEqual([]);
    expect(app.toasts()).toEqual([]);
  });
});

describe('the invites of the store (D-554 rules 3 to 6)', () => {
  const form = async () => within(await screen.findByRole('form', { name: 'Invite someone' }));
  const fill = async (app: App, email = 'neha@example.com') => {
    const its = await form();
    await app.user.type(its.getByRole('textbox', { name: /^Name/ }), 'Neha Kale');
    await app.user.type(its.getByRole('textbox', { name: /^Email/ }), email);
    return its;
  };

  it('invites with a name, an email, one role and a last day, and is empty again after it', async () => {
    const app = openStaff(staffOf(), {
      replies: { storeInvite: () => Promise.resolve(invite()) },
    });
    await invites(app);
    expect(await screen.findByText('10 more invites can go out today.')).toBeInTheDocument();
    const its = await fill(app);
    await app.user.click(its.getByRole('button', { name: /Role/ }));
    const list = await screen.findAllByRole('option');
    expect(list).toHaveLength(Object.keys(STORE_ROLE_NAMES).length);
    expect(list[1]).toHaveTextContent('Needs an authenticator app.');
    await app.user.click(screen.getByRole('option', { name: /^Finance/ }));
    app.fake.reply('storeStaff', () =>
      Promise.resolve(staffOf([member()], [invite()], { invitesLeft: 9 })),
    );
    await app.user.click(its.getByRole('button', { name: 'Send the invite' }));
    const waits = await card('Neha Kale');
    expect(waits.getByText('Finance')).toBeInTheDocument();
    expect(waits.getByText('Waiting')).toBeInTheDocument();
    expect(app.fake.inputs('storeInvite')).toMatchObject([
      { body: { name: 'Neha Kale', email: 'neha@example.com', role: 'sellerFinance' } },
    ]);
    expect(app.toasts()).toEqual(['Neha Kale is invited']);
    expect(its.getByRole('textbox', { name: /^Name/ })).toHaveValue('');
    expect(screen.getByText('9 more invites can go out today.')).toBeInTheDocument();
  });

  it('an email that cannot be invited is said at its field, with no reason', async () => {
    const message = 'This email cannot be invited. Use another email.';
    const app = openStaff(staffOf(), {
      replies: {
        storeInvite: fails(
          apiError(409, 'IDENTITY_EMAIL_NOT_INVITABLE', message, {
            details: { issues: [{ path: 'email', message }] },
          }),
        ),
      },
    });
    await invites(app);
    const its = await fill(app);
    await app.user.click(its.getByRole('button', { name: 'Send the invite' }));
    expect((await its.findAllByText(message)).length).toBeGreaterThan(0);
    expect(its.getByRole('textbox', { name: /^Name/ })).toHaveValue('Neha Kale');
  });

  it.each([
    ['all the people it may have', { people: 2 }, 'Your store has its 2 people'],
    ['no more invites today', { invitesLeft: 0 }, 'No more invites today'],
  ])('with %s there is no form, and it says what to do', async (_name, limits, title) => {
    const app = openStaff(staffOf([member()], [invite()], limits));
    await invites(app);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.queryByRole('form')).toBeNull();
    // Those that wait can still be sent again or cancelled.
    expect(
      (await card('Neha Kale')).getByRole('button', { name: /^Cancel the invite/ }),
    ).toBeEnabled();
  });

  it('the last place taken: the form goes, and the keyboard stays with the tab', async () => {
    const app = openStaff(staffOf([member()], [], { people: 2 }), {
      replies: { storeInvite: () => Promise.resolve(invite()) },
    });
    await invites(app);
    const its = await fill(app);
    app.fake.reply('storeStaff', () =>
      Promise.resolve(staffOf([member()], [invite()], { people: 2 })),
    );
    await app.user.click(its.getByRole('button', { name: 'Send the invite' }));
    expect(await screen.findByText('Your store has its 2 people')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Invites' })).toHaveFocus();
    });
  });

  it('sends one again, and cancels one after a question', async () => {
    const app = openStaff(staffOf([], [invite({ expired: true })]), {
      replies: {
        storeInviteSendAgain: () => Promise.resolve(invite()),
        storeInviteCancel: () => Promise.resolve(),
      },
    });
    await invites(app);
    const waits = await card('Neha Kale');
    expect(waits.getByText('Code ended')).toBeInTheDocument();
    await app.user.click(waits.getByRole('button', { name: /^Send again/ }));
    await waitFor(() => {
      expect(app.toasts()).toEqual(['A new code is on its way to neha@example.com']);
    });
    await app.user.click(waits.getByRole('button', { name: /^Cancel the invite/ }));
    const question = within(await screen.findByRole('alertdialog'));
    app.fake.reply('storeStaff', () => Promise.resolve(staffOf([])));
    await app.user.click(question.getByRole('button', { name: 'Cancel the invite' }));
    expect(await screen.findByText('No invite is waiting.')).toBeInTheDocument();
    for (const name of ['storeInviteSendAgain', 'storeInviteCancel'] as const) {
      expect(app.fake.inputs(name)).toEqual([{ params: { inviteId: '2'.repeat(24) } }]);
    }
  });
});
