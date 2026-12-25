import { gatewayPermissions, identityPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { apiError, fails, openMaster, sessionOf } from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const id = (n: number) => n.toString(16).padStart(24, '0');
const SELF = sessionOf().accountId;
const HOUR = 3_600_000;
// A code given a moment ago: the step-up holds for the whole test.
const FRESH = new Date(Date.now() + HOUR).toISOString();

const entry = (n: number, email: string, overrides: Record<string, unknown> = {}) => ({
  id: id(n),
  email,
  kind: 'exact',
  note: null,
  addedAt: '2026-12-14T05:00:00.000Z',
  keepsYouIn: false,
  ...overrides,
});

const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Identity is asleep.');

const LIST = {
  entries: [
    entry(1, 'owner@example.com', { kind: 'aliases', keepsYouIn: true, note: 'The owner' }),
    entry(2, 'ravi@example.com'),
  ],
};

const uploads = {
  key: 'media.uploads',
  service: 'media',
  title: 'Uploads',
  message: 'Uploads are paused right now.',
  description: 'No new upload starts in any app.',
};
const SWITCHES = {
  at: '2026-12-18T04:30:00.000Z',
  switches: [{ ...uploads, state: 'answered', on: false, changedAt: null, changedBy: null }],
};

describe('the Access page (D-521)', () => {
  it('the allowlist is read only after "Show the allowlist" and a fresh code', async () => {
    const app = openMaster({
      path: '/access',
      replies: {
        allowlist: () => Promise.resolve(LIST),
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Access' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Access' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Allowlist', 'Kill switches']);
    expect(app.fake.inputs('allowlist')).toEqual([]);

    await app.user.click(screen.getByRole('button', { name: 'Show the allowlist' }));
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(dialog).toHaveTextContent('Read the allowlist');
    await app.user.type(
      within(dialog).getByLabelText('Code from your authenticator app'),
      '123456',
    );
    const table = await screen.findByRole('grid', { name: 'Allowlist' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('Lets you in')).toBeInTheDocument();
    expect(within(table).getByText('With its + aliases')).toBeInTheDocument();
    expect(within(table).getByText('The owner')).toBeInTheDocument();
    // The entry that alone lets you in cannot be removed (D-521 rule 4).
    expect(
      within(table).getByRole('button', {
        name: 'owner@example.com lets you in: it cannot be removed',
      }),
    ).toBeDisabled();
    expect(within(table).getByRole('button', { name: 'Remove ravi@example.com' })).toBeEnabled();
    expect(screen.getByText('2 emails.')).toBeInTheDocument();
  });

  it('the keyboard goes on in the part that the list comes into (DS-8.4)', async () => {
    const app = openMaster({
      path: '/access',
      replies: {
        allowlist: () => Promise.resolve(LIST),
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
      },
    });
    const show = () => screen.findByRole('button', { name: 'Show the allowlist' });
    const title = await screen.findByRole('heading', { level: 2, name: 'Allowlist' });
    const part = title.closest('section');
    await app.user.click(await show());
    // No code given: "Show the allowlist" is there again, but it is another button.
    let dialog = within(await screen.findByRole('dialog', { name: "Confirm it's you" }));
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await show();
    await waitFor(() => {
      expect(part).toHaveFocus();
    });
    await app.user.click(await show());
    dialog = within(await screen.findByRole('dialog', { name: "Confirm it's you" }));
    await app.user.type(dialog.getByLabelText('Code from your authenticator app'), '123456');
    await screen.findByRole('grid', { name: 'Allowlist' });
    await waitFor(() => {
      expect(part).toHaveFocus();
    });
  });

  it('"Add email" sends the email and its note, then reads the list again', async () => {
    const app = openMaster({
      path: '/access?view=allowlist',
      stepUpUntil: FRESH,
      replies: {
        allowlist: () => Promise.resolve(LIST),
        allowlistAdd: () => Promise.resolve(entry(3, 'meera@example.com', { note: 'QA' })),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Show the allowlist' }));
    await screen.findByRole('grid', { name: 'Allowlist' });
    const form = screen.getByRole('form', { name: 'Add an email to the allowlist' });

    await app.user.click(within(form).getByRole('button', { name: 'Add email' }));
    expect(await within(form).findByText('Write the email.')).toBeInTheDocument();
    expect(app.fake.inputs('allowlistAdd')).toEqual([]);

    await app.user.type(within(form).getByRole('textbox', { name: /Email/ }), 'meera@example.com');
    await app.user.type(within(form).getByRole('textbox', { name: /Note/ }), 'QA');
    await app.user.click(within(form).getByRole('button', { name: 'Add email' }));
    // A toast's words are also in its live region.
    expect(await screen.findAllByText('meera@example.com can sign in now')).not.toHaveLength(0);
    expect(app.fake.inputs('allowlistAdd')).toEqual([
      { body: { email: 'meera@example.com', note: 'QA' } },
    ]);
    await waitFor(() => {
      expect(app.fake.inputs('allowlist')).toHaveLength(2);
    });
  });

  it('keeps the allowlist when reading it again fails, and says when it did not load at all', async () => {
    const app = openMaster({
      path: '/access',
      stepUpUntil: FRESH,
      replies: { allowlist: fails(asleep) },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Show the allowlist' }));
    expect(await screen.findByText('The allowlist did not load')).toBeInTheDocument();
    app.fake.reply('allowlist', () => Promise.resolve(LIST));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    const table = within(await screen.findByRole('grid', { name: 'Allowlist' }));
    expect(await table.findByText('ravi@example.com')).toBeInTheDocument();
    app.fake.reply('allowlistAdd', () => Promise.resolve(entry(3, 'asha@example.com')));
    app.fake.reply('allowlist', fails(asleep));
    await app.user.type(screen.getByRole('textbox', { name: /Email/ }), 'asha@example.com');
    await app.user.click(screen.getByRole('button', { name: 'Add email' }));
    expect(await screen.findByText('The allowlist did not load again')).toBeInTheDocument();
    expect(table.getByText('ravi@example.com')).toBeInTheDocument();
    expect(screen.getByText('2 emails.')).toBeInTheDocument();
  });

  it('a duplicate is shown on the form, in the server’s words', async () => {
    const app = openMaster({
      path: '/access',
      stepUpUntil: FRESH,
      replies: {
        allowlist: () => Promise.resolve(LIST),
        allowlistAdd: fails(
          apiError(409, 'IDENTITY_ALREADY_ALLOWLISTED', 'This email is on the allowlist already.'),
        ),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Show the allowlist' }));
    const form = await screen.findByRole('form', { name: 'Add an email to the allowlist' });
    await app.user.type(within(form).getByRole('textbox', { name: /Email/ }), 'ravi@example.com');
    await app.user.click(within(form).getByRole('button', { name: 'Add email' }));
    expect(
      await within(form).findByText('This email is on the allowlist already.'),
    ).toBeInTheDocument();
  });

  it('AC-MASTER-2: Remove asks first, says their sessions end, and removes with a fresh code', async () => {
    const app = openMaster({
      path: '/access',
      stepUpUntil: FRESH,
      replies: {
        allowlist: () => Promise.resolve(LIST),
        allowlistRemove: () => Promise.resolve(undefined),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Show the allowlist' }));
    const table = await screen.findByRole('grid', { name: 'Allowlist' });
    await app.user.click(within(table).getByRole('button', { name: 'Remove ravi@example.com' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove ravi@example.com?' });
    expect(dialog).toHaveTextContent('Their sessions end now');
    await app.user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    // A toast's words are also in its live region.
    expect(await screen.findAllByText('ravi@example.com is off the allowlist')).not.toHaveLength(0);
    expect(app.fake.inputs('allowlistRemove')).toEqual([{ params: { entryId: id(2) } }]);
  });

  it('the server’s refusal to lock you out is shown as it says it', async () => {
    const app = openMaster({
      path: '/access',
      stepUpUntil: FRESH,
      replies: {
        allowlist: () => Promise.resolve(LIST),
        allowlistRemove: fails(
          apiError(
            409,
            'IDENTITY_ALLOWLIST_SELF',
            'This entry lets you in. Removing it would lock you out.',
          ),
        ),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Show the allowlist' }));
    const table = await screen.findByRole('grid', { name: 'Allowlist' });
    await app.user.click(within(table).getByRole('button', { name: 'Remove ravi@example.com' }));
    const dialog = await screen.findByRole('alertdialog');
    await app.user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(
      await screen.findAllByText('This entry lets you in. Removing it would lock you out.'),
    ).not.toHaveLength(0);
  });

  it('a code not given reads nothing, and the page is as before Show (D-521 rule 5)', async () => {
    const app = openMaster({
      path: '/access',
      replies: { allowlist: () => Promise.resolve(LIST) },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Show the allowlist' }));
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Show the allowlist' })).toBeInTheDocument();
    expect(screen.queryByText(/The allowlist did not load/)).not.toBeInTheDocument();
    expect(app.fake.inputs('allowlist')).toEqual([]);
    // Shown again, it asks again: the cancel left nothing behind.
    await app.user.click(screen.getByRole('button', { name: 'Show the allowlist' }));
    expect(await screen.findByRole('dialog', { name: "Confirm it's you" })).toBeInTheDocument();
  });

  it('AC-MASTER-1: a kill switch shows what it stops and what users see; Pause asks first and needs a code', async () => {
    const app = openMaster({
      path: '/access?view=switches',
      stepUpUntil: FRESH,
      replies: {
        killSwitches: () => Promise.resolve(SWITCHES),
        setKillSwitch: () =>
          Promise.resolve({
            key: 'media.uploads',
            on: true,
            changedAt: '2026-12-18T04:31:00.000Z',
            changedBy: SELF,
          }),
      },
    });
    const card = (await screen.findByRole('heading', { name: 'Uploads' })).closest('section');
    if (card === null) throw new Error('The switch has its card.');
    expect(within(card).getByText('Running')).toBeInTheDocument();
    expect(within(card).getByText('“Uploads are paused right now.”')).toBeInTheDocument();
    expect(within(card).getByText('Never changed')).toBeInTheDocument();

    await app.user.click(within(card).getByRole('button', { name: 'Pause uploads' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Pause uploads?' });
    expect(dialog).toHaveTextContent('You get an alert');
    await app.user.click(within(dialog).getByRole('button', { name: 'Pause uploads' }));
    // A toast's words are also in its live region.
    expect(await screen.findAllByText('Uploads paused')).not.toHaveLength(0);
    expect(app.fake.inputs('setKillSwitch')).toEqual([
      { params: { key: 'media.uploads' }, body: { on: true } },
    ]);
    await waitFor(() => {
      expect(app.fake.inputs('killSwitches')).toHaveLength(2);
    });
  });

  it('keeps the switches and an open question when reading again fails, with a way to try again', async () => {
    const app = openMaster({
      path: '/access?view=switches',
      replies: { killSwitches: () => Promise.resolve(SWITCHES) },
    });
    await app.user.click(await screen.findByRole('button', { name: 'End all sessions' }));
    const question = await screen.findByRole('alertdialog', { name: 'End every other session?' });
    app.fake.reply('killSwitches', fails(asleep));
    await app.readAgain('killSwitches');
    expect(await screen.findByText('The kill switches did not load again')).toBeInTheDocument();
    expect(question).toBeInTheDocument();
    await app.user.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('heading', { name: 'Uploads' })).toBeInTheDocument();
    app.fake.reply('killSwitches', () => Promise.resolve(SWITCHES));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText('The kill switches did not load again')).toBeNull();
    });
  });

  it('a paused switch says who and when, and Resume turns it off', async () => {
    const app = openMaster({
      path: '/access?view=switches',
      stepUpUntil: FRESH,
      replies: {
        killSwitches: () =>
          Promise.resolve({
            ...SWITCHES,
            switches: [
              {
                ...uploads,
                state: 'answered',
                on: true,
                changedAt: '2026-12-18T04:00:00.000Z',
                changedBy: SELF,
              },
            ],
          }),
        setKillSwitch: () =>
          Promise.resolve({
            key: 'media.uploads',
            on: false,
            changedAt: '2026-12-18T04:31:00.000Z',
            changedBy: SELF,
          }),
      },
    });
    const card = (await screen.findByRole('heading', { name: 'Uploads' })).closest('section');
    if (card === null) throw new Error('The switch has its card.');
    expect(within(card).getByText('Paused')).toBeInTheDocument();
    expect(within(card).getByText(/by You$/)).toBeInTheDocument();
    await app.user.click(within(card).getByRole('button', { name: 'Resume uploads' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Resume uploads?' });
    await app.user.click(within(dialog).getByRole('button', { name: 'Resume uploads' }));
    // A toast's words are also in its live region.
    expect(await screen.findAllByText('Uploads running again')).not.toHaveLength(0);
    expect(app.fake.inputs('setKillSwitch')).toEqual([
      { params: { key: 'media.uploads' }, body: { on: false } },
    ]);
  });

  it('a service that does not answer: its switch says so, with no button', async () => {
    openMaster({
      path: '/access?view=switches',
      replies: {
        killSwitches: () =>
          Promise.resolve({ ...SWITCHES, switches: [{ ...uploads, state: 'not_answering' }] }),
      },
    });
    const card = (await screen.findByRole('heading', { name: 'Uploads' })).closest('section');
    if (card === null) throw new Error('The switch has its card.');
    expect(within(card).getByText('Not answering')).toBeInTheDocument();
    expect(within(card).queryByRole('button')).toBeNull();
  });

  it('End all sessions asks first, says you stay, and tells how many ended', async () => {
    const app = openMaster({
      path: '/access?view=switches',
      stepUpUntil: FRESH,
      replies: {
        killSwitches: () => Promise.resolve(SWITCHES),
        endAllSessions: () => Promise.resolve({ ended: 7 }),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'End all sessions' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'End every other session?' });
    expect(dialog).toHaveTextContent(
      'Every other session ends now, in every app. You stay signed in here.',
    );
    await app.user.click(within(dialog).getByRole('button', { name: 'End all sessions' }));
    // A toast's words are also in its live region.
    expect(await screen.findAllByText('7 sessions ended')).not.toHaveLength(0);
    expect(app.fake.inputs('endAllSessions')).toHaveLength(1);
  });

  it('each tab follows its permission; with the switches only, no allowlist and no buttons', async () => {
    openMaster({
      path: '/access?view=allowlist',
      permissions: [
        'identity.session.read',
        identityPermissions.allowlistRead.name,
        gatewayPermissions.killSwitchRead.name,
      ],
      replies: { killSwitches: () => Promise.resolve(SWITCHES) },
    });
    await screen.findByRole('heading', { level: 1, name: 'Access' });
    expect(screen.getByRole('button', { name: 'Show the allowlist' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Add an email to the allowlist' })).toBeNull();

    const reader = openMaster({
      path: '/access?view=switches',
      permissions: [
        'identity.session.read',
        identityPermissions.allowlistRead.name,
        gatewayPermissions.killSwitchRead.name,
      ],
      replies: { killSwitches: () => Promise.resolve(SWITCHES) },
    });
    expect(reader.where()).toBe('/access?view=switches');
    const cards = await screen.findAllByRole('heading', { name: 'Uploads' });
    const card = cards.at(-1)?.closest('section');
    if (card === null || card === undefined) throw new Error('The switch has its card.');
    expect(within(card).queryByRole('button')).toBeNull();
    expect(screen.queryAllByRole('button', { name: 'End all sessions' })).toEqual([]);
  });
});
