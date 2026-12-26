import { expectDialogHeld, heldReply } from '@beautinique/frontend-test-utils';
import { gatewayPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { apiError, fails, openMaster, OWNER_PERMISSIONS, sessionOf } from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const SELF = sessionOf().accountId;
const HOUR = 3_600_000;
const MB = 1024 * 1024;
// A code given a moment ago: the step-up holds for the whole test.
const FRESH = new Date(Date.now() + HOUR).toISOString();
const REASON = 'The lock is too loose for the sale.';
const asleep = apiError(503, 'SERVICE_UNAVAILABLE', 'Identity is asleep.');
/** No answer came: the change may have been made all the same. */
const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');

const setting = (overrides: Record<string, unknown> = {}) => ({
  key: 'identity.signIn.lock.networkFailures',
  group: 'Sign-in lock',
  title: 'Wrong passwords from one network',
  description: 'Wrong passwords from one network on one account that lock it there.',
  unit: 'count',
  min: 1,
  max: 1000,
  value: 10,
  defaultValue: 10,
  source: 'default',
  changedAt: null,
  changedBy: null,
  ...overrides,
});

const lockFor = setting({
  key: 'identity.signIn.lock.networkMinutes',
  title: 'Lock of one network',
  description: 'How long one network stays locked out of the account.',
  unit: 'minutes',
  max: 1440,
  value: 30,
  defaultValue: 15,
  source: 'set',
  changedAt: '2026-12-18T04:00:00.000Z',
  changedBy: SELF,
});
const codes = setting({
  key: 'identity.code.perEmail',
  group: 'Emailed codes',
  title: 'Codes to one email in an hour',
  description: 'The codes one email gets in an hour.',
});
const dayBytes = setting({
  key: 'media.dayLimit.common.bytes',
  group: 'Upload day limits',
  title: 'Size a day, one account',
  description: 'The bytes one account may upload in an IST day.',
  unit: 'bytes',
  min: MB,
  max: 1024 * MB,
  value: 100 * MB,
  defaultValue: 100 * MB,
});

const PAGE = {
  at: '2026-12-18T04:30:00.000Z',
  services: [
    { service: 'identity', state: 'answered', settings: [setting(), lockFor, codes] },
    { service: 'notify', state: 'not_answering' },
    { service: 'media', state: 'answered', settings: [dayBytes] },
  ],
  release: [
    {
      key: 'gateway.rateLimit.total',
      group: 'Request limits',
      title: 'All requests from one network',
      description: 'All of /api from one IP network, whatever the route.',
      lines: [{ label: 'All routes', value: '600 a minute' }],
    },
  ],
};

describe('the Settings page (D-522)', () => {
  it('shows a tab for each service and the gateway, each setting in its group with its value and last change', async () => {
    openMaster({ path: '/settings', replies: { settings: () => Promise.resolve(PAGE) } });
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Settings' });
    await waitFor(() => {
      expect(
        within(tabs)
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(['Identity', 'Notify', 'Media', 'Gateway']);
    });
    expect(within(tabs).getByRole('link', { name: 'Identity' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const lock = screen.getByRole('region', { name: 'Sign-in lock' });
    expect(within(lock).getAllByRole('listitem')).toHaveLength(2);
    const first = within(lock).getAllByRole('listitem')[0];
    expect(first).toHaveTextContent('Wrong passwords from one network');
    expect(first).toHaveTextContent('Never changed');
    expect(first).not.toHaveTextContent('Default');
    const second = within(lock).getAllByRole('listitem')[1];
    expect(second).toHaveTextContent('30 minutes');
    expect(second).toHaveTextContent('Default 15 minutes');
    expect(second).toHaveTextContent('by You');
    expect(screen.getByRole('region', { name: 'Emailed codes' })).toHaveTextContent(
      'Codes to one email in an hour',
    );
    expect(
      screen.getByRole('button', { name: 'Change Wrong passwords from one network' }),
    ).toBeEnabled();
    expect(screen.getByText(/As of/)).toBeInTheDocument();
  });

  it('a service that did not answer says so, with nothing to change', async () => {
    openMaster({
      path: '/settings?view=notify',
      replies: { settings: () => Promise.resolve(PAGE) },
    });
    expect(await screen.findByText('Not answering')).toBeInTheDocument();
    expect(screen.getByText(/Notify did not answer within 5 seconds/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Change/ })).not.toBeInTheDocument();
  });

  it('the bytes of a day limit are shown and typed in MB', async () => {
    const app = openMaster({
      path: '/settings?view=media',
      stepUpUntil: FRESH,
      replies: {
        settings: () => Promise.resolve(PAGE),
        setSetting: () =>
          Promise.resolve({ ...dayBytes, value: 50 * MB, source: 'set', changedBy: SELF }),
      },
    });
    const limits = await screen.findByRole('region', { name: 'Upload day limits' });
    expect(limits).toHaveTextContent('100 MB');
    await app.user.click(screen.getByRole('button', { name: 'Change Size a day, one account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Size a day, one account' });
    expect(dialog).toHaveTextContent('Now 100 MB. Its default is 100 MB.');
    expect(dialog).toHaveTextContent('A whole number of MB, from 1 to 1,024.');
    // A setting at its default has no "Use the default".
    expect(within(dialog).queryByRole('button', { name: 'Use the default' })).toBeNull();
    const value = within(dialog).getByRole('textbox', { name: /New value/ });
    expect(value).toHaveValue('100');
    await app.user.clear(value);
    await app.user.type(value, '50');
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await screen.findAllByText('Size a day, one account: 50 MB.')).not.toHaveLength(0);
    expect(app.fake.inputs('setSetting')).toEqual([
      { params: { key: dayBytes.key }, body: { value: 50 * MB, reason: REASON } },
    ]);
  });

  it('"Change" checks the value and the reason, asks for a fresh code, then reads the page again', async () => {
    const app = openMaster({
      path: '/settings',
      replies: {
        settings: () => Promise.resolve(PAGE),
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
        setSetting: () =>
          Promise.resolve(
            setting({ value: 5, source: 'set', changedAt: PAGE.at, changedBy: SELF }),
          ),
      },
    });
    await app.user.click(
      await screen.findByRole('button', { name: 'Change Wrong passwords from one network' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Wrong passwords from one network' });
    const value = within(dialog).getByRole('textbox', { name: /New value/ });
    expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toBeRequired();
    expect(dialog).toHaveTextContent('0 / 500');

    await app.user.clear(value);
    await app.user.type(value, '0');
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'short');
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await within(dialog).findByText('Write a number from 1 to 1,000.')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Write the reason in 10 characters or more.'),
    ).toBeInTheDocument();
    expect(app.fake.inputs('setSetting')).toEqual([]);
    // A letter, a sign or a dot never reaches the field, typed or pasted.
    await app.user.clear(value);
    await app.user.type(value, '2a.5-');
    expect(value).toHaveValue('25');
    await app.user.clear(value);
    await app.user.click(value);
    await app.user.paste('x10,000e');
    expect(value).toHaveValue('10000');
    expect(value).toHaveAttribute('inputmode', 'numeric');

    await app.user.clear(value);
    await app.user.type(value, '5');
    const reason = within(dialog).getByRole('textbox', { name: /Reason/ });
    await app.user.clear(reason);
    await app.user.type(reason, REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(code).toHaveTextContent('Change “Wrong passwords from one network”');
    await app.user.type(within(code).getByLabelText('Code from your authenticator app'), '123456');
    expect(await screen.findAllByText('Wrong passwords from one network: 5.')).not.toHaveLength(0);
    expect(app.fake.inputs('setSetting')).toEqual([
      {
        params: { key: 'identity.signIn.lock.networkFailures' },
        body: { value: 5, reason: REASON },
      },
    ]);
    await waitFor(() => {
      expect(app.fake.inputs('settings')).toHaveLength(2);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('"Use the default" needs only the reason and sends null', async () => {
    const app = openMaster({
      path: '/settings',
      stepUpUntil: FRESH,
      replies: {
        settings: () => Promise.resolve(PAGE),
        setSetting: () => Promise.resolve({ ...lockFor, value: 15, source: 'default' }),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Change Lock of one network' }));
    const dialog = await screen.findByRole('dialog', { name: 'Lock of one network' });
    expect(dialog).toHaveTextContent('Now 30 minutes. Its default is 15 minutes.');
    await app.user.click(within(dialog).getByRole('button', { name: 'Use the default' }));
    expect(
      await within(dialog).findByText('Write the reason in 10 characters or more.'),
    ).toBeInTheDocument();
    expect(app.fake.inputs('setSetting')).toEqual([]);
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Use the default' }));
    expect(await screen.findAllByText('Back to its default')).not.toHaveLength(0);
    expect(app.fake.inputs('setSetting')).toEqual([
      { params: { key: lockFor.key }, body: { value: null, reason: REASON } },
    ]);
  });

  it('the server’s refusal is shown in the dialog in its words, on the field it names', async () => {
    const app = openMaster({
      path: '/settings',
      stepUpUntil: FRESH,
      replies: {
        settings: () => Promise.resolve(PAGE),
        setSetting: fails(
          apiError(400, 'VALIDATION_FAILED', 'Some fields need attention.', {
            issues: [{ path: 'value', message: 'The value is 1000 or less.' }],
          }),
        ),
      },
    });
    await app.user.click(
      await screen.findByRole('button', { name: 'Change Wrong passwords from one network' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Wrong passwords from one network' });
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await within(dialog).findByText('The value is 1000 or less.')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Wrong passwords from one network' })).toBeVisible();
  });

  it('a code not given changes nothing and says nothing: the form stays as it was', async () => {
    const app = openMaster({
      path: '/settings',
      replies: { settings: () => Promise.resolve(PAGE) },
    });
    await app.user.click(
      await screen.findByRole('button', { name: 'Change Wrong passwords from one network' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Wrong passwords from one network' });
    await app.user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(code).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: "Confirm it's you" })).toBeNull();
    });
    expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toHaveValue(REASON);
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/needed first/)).toBeNull();
    expect(app.fake.inputs('setSetting')).toEqual([]);
  });

  it('a change with no answer: the setting behind the form is the one the server has', async () => {
    const changed = { ...lockFor, value: 15, source: 'default' };
    const app = openMaster({
      path: '/settings',
      stepUpUntil: FRESH,
      replies: {
        settings: () => Promise.resolve(PAGE),
        setSetting: () => {
          const services = [
            { service: 'identity', state: 'answered', settings: [setting(), changed, codes] },
          ];
          app.fake.reply('settings', () => Promise.resolve({ ...PAGE, services }));
          return Promise.reject(lost);
        },
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Change Lock of one network' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Lock of one network' }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await app.user.click(dialog.getByRole('button', { name: 'Use the default' }));
    expect(await dialog.findByText(lost.message)).toBeInTheDocument();
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
    const its = (await screen.findByRole('button', { name: 'Change Lock of one network' })).closest(
      'li',
    );
    await waitFor(() => {
      expect(its).toHaveTextContent('Now 15 minutes');
    });
  });

  it.each([
    ['the change', 'Change'],
    ['the default', 'Use the default'],
  ])('stays while %s is on its way, so a refusal finds its form', async (_, send) => {
    const held = heldReply();
    const app = openMaster({
      path: '/settings',
      stepUpUntil: FRESH,
      replies: { settings: () => Promise.resolve(PAGE), setSetting: held.reply },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Change Lock of one network' }));
    const name = 'Lock of one network';
    const dialog = within(await screen.findByRole('dialog', { name }));
    await app.user.type(dialog.getByRole('textbox', { name: /Reason/ }), REASON);
    await expectDialogHeld({ user: app.user, name, send, held, error: asleep });
  });

  it('keeps the settings and an open form when reading again fails, or a service does not answer', async () => {
    const app = openMaster({
      path: '/settings',
      replies: { settings: () => Promise.resolve(PAGE) },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Change Lock of one network' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Lock of one network' }));
    const reason = dialog.getByRole('textbox', { name: /Reason/ });
    await app.user.type(reason, REASON);
    app.fake.reply('settings', fails(asleep));
    await app.readAgain('settings');
    expect(await screen.findByText('The settings did not load again')).toBeInTheDocument();
    expect(reason).toBeInTheDocument();
    // The page is read, but the service of the open form did not answer this time.
    const [, ...others] = PAGE.services;
    app.fake.reply('settings', () =>
      Promise.resolve({
        ...PAGE,
        services: [{ service: 'identity', state: 'not_answering' }, ...others],
      }),
    );
    await app.readAgain('settings');
    expect(await screen.findByText(/Identity did not answer/)).toBeInTheDocument();
    expect(screen.queryByText('The settings did not load again')).toBeNull();
    expect(reason).toBeInTheDocument();
    expect(reason).toHaveValue(REASON);
  });

  it('without a service’s change permission its settings are only shown', async () => {
    openMaster({
      path: '/settings',
      permissions: OWNER_PERMISSIONS.filter((name) => name !== 'identity.settings.change'),
      replies: { settings: () => Promise.resolve(PAGE) },
    });
    expect(await screen.findByRole('region', { name: 'Sign-in lock' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Change/ })).not.toBeInTheDocument();
  });

  it('the Gateway tab shows its limits line by line, changed only with a release', async () => {
    openMaster({
      path: '/settings?view=gateway',
      replies: { settings: () => Promise.resolve(PAGE) },
    });
    const limits = await screen.findByRole('region', { name: 'Request limits' });
    expect(limits).toHaveTextContent('All requests from one network');
    expect(limits).toHaveTextContent('Changes with a release');
    expect(within(limits).getByText('All routes')).toBeInTheDocument();
    expect(within(limits).getByText('600 a minute')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Change/ })).not.toBeInTheDocument();
  });

  it('a page that did not load says why, and "Try again" asks again', async () => {
    const app = openMaster({
      path: '/settings',
      replies: {
        settings: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy. Try again.')),
      },
    });
    expect(await screen.findByText('The settings did not load')).toBeInTheDocument();
    app.fake.reply('settings', () => Promise.resolve(PAGE));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Sign-in lock' })).toBeInTheDocument();
  });

  it('is in the nav only with its read permission', async () => {
    openMaster({
      path: '/settings',
      permissions: OWNER_PERMISSIONS.filter(
        (name) => name !== gatewayPermissions.settingsRead.name,
      ),
      replies: { settings: () => Promise.resolve(PAGE) },
    });
    const nav = await screen.findByRole('navigation', { name: /Main|Pages|Master/ });
    expect(within(nav).queryByRole('link', { name: 'Settings' })).toBeNull();
  });
});
