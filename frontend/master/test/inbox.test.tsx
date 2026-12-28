import { gatewayPermissions, notifyPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { apiError, fails, fakePush, openMaster } from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const id = (n: number) => n.toString(16).padStart(24, '0');
const busy = apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.');

function itemOf(n: number, overrides: Record<string, unknown> = {}) {
  return {
    id: id(n),
    title: `Alert ${String(n)}`,
    body: `What happened in alert ${String(n)}.`,
    createdAt: '2026-12-13T19:00:00.000Z',
    read: true,
    alert: { severity: 2, count: 1, lastAt: '2026-12-14T05:00:00.000Z', resolvedAt: null },
    place: null,
    ...overrides,
  };
}

const NO_DEVICE = { publicKey: `B${'k'.repeat(86)}`, device: null };
const DEVICE = {
  publicKey: NO_DEVICE.publicKey,
  device: {
    boxes: ['ops', 'security'],
    createdAt: '2026-12-10T04:00:00.000Z',
    lastTestAt: '2026-12-14T04:00:00.000Z',
    lastTestOk: true,
  },
};

describe('the Inbox (D-508 rule 4)', () => {
  it('writes how often an alert came the `en-IN` way (CR-30)', async () => {
    const alert = {
      severity: 1,
      count: 1234,
      lastAt: '2026-12-14T05:00:00.000Z',
      resolvedAt: null,
    };
    openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => Promise.resolve(DEVICE),
        opsInbox: () => Promise.resolve({ items: [itemOf(1, { alert })], next: null }),
      },
    });
    expect(await screen.findByRole('button', { name: /Alert 1/ })).toHaveTextContent(
      '1,234 times, last 14 Dec 2026',
    );
  });

  it('opens on the Ops box; a row opens its detail and is read, and the counts are asked again', async () => {
    const unread = { ops: 2 };
    const app = openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => Promise.resolve(DEVICE),
        opsUnread: () => Promise.resolve({ unread: unread.ops }),
        securityUnread: () => Promise.resolve({ unread: 3 }),
        opsInbox: () =>
          Promise.resolve({
            items: [
              itemOf(1, {
                read: false,
                alert: {
                  severity: 1,
                  count: 4,
                  lastAt: '2026-12-14T05:00:00.000Z',
                  resolvedAt: null,
                },
              }),
              itemOf(2, {
                alert: {
                  severity: 3,
                  count: 1,
                  lastAt: '2026-12-13T05:00:00.000Z',
                  resolvedAt: '2026-12-13T06:00:00.000Z',
                },
              }),
            ],
            next: null,
          }),
        opsRead: () => {
          unread.ops = 1;
          return Promise.resolve(undefined);
        },
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
    // In the order of the server's page: the newest first (D-483).
    expect(screen.getByText(/the newest first/)).toBeInTheDocument();
    const boxes = screen.getByRole('navigation', { name: 'Boxes' });
    expect(within(boxes).getByRole('link', { name: /Ops/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(boxes).getByRole('link', { name: /Security/ })).toHaveAttribute(
      'href',
      '/inbox?box=security',
    );
    expect(await within(boxes).findByText('3')).toBeInTheDocument();
    const filter = screen.getByRole('navigation', { name: 'Filter' });
    expect(within(filter).getByRole('link', { name: 'All' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const row = await screen.findByRole('button', { name: /Alert 1/ });
    expect(row).toHaveTextContent('Severity 1');
    expect(row).toHaveTextContent('(unread)');
    expect(row).toHaveTextContent('4 times, last 14 Dec 2026');
    expect(screen.getByRole('button', { name: /Alert 2/ })).toHaveTextContent('Resolved');
    expect(app.fake.inputs('opsInbox')).toEqual([{ query: {} }]);
    // The bell counts both boxes.
    expect(await screen.findByRole('button', { name: 'Inbox, 5 unread' })).toBeInTheDocument();

    await app.user.click(row);
    const sheet = await screen.findByRole('dialog', { name: 'Alert 1' });
    expect(within(sheet).getByText('What happened in alert 1.')).toBeInTheDocument();
    expect(within(sheet).getByText('Not yet')).toBeInTheDocument();
    await waitFor(() => {
      expect(app.fake.inputs('opsRead')).toEqual([{ params: { id: id(1) } }]);
    });
    await app.user.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    // The sheet hides the page from screen readers while it is open.
    expect(await screen.findByRole('button', { name: 'Inbox, 4 unread' })).toBeInTheDocument();

    // A read row is not marked again.
    await app.user.click(screen.getByRole('button', { name: /Alert 2/ }));
    expect(await screen.findByRole('dialog', { name: 'Alert 2' })).toBeInTheDocument();
    expect(app.fake.inputs('opsRead')).toHaveLength(1);
  });

  it('the box and the filter come from the address, and "Load more" asks for the next page', async () => {
    const app = openMaster({
      path: '/inbox?box=security&state=open',
      replies: {
        alertDevice: () => Promise.resolve(NO_DEVICE),
        securityInbox: (input: { query: { cursor?: string } }) =>
          Promise.resolve(
            input.query.cursor === undefined
              ? { items: [itemOf(1)], next: id(1) }
              : { items: [itemOf(2)], next: null },
          ),
      },
    });
    const filter = await screen.findByRole('navigation', { name: 'Filter' });
    expect(within(filter).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      within(screen.getByRole('navigation', { name: 'Boxes' })).getByRole('link', {
        name: 'Security',
      }),
    ).toHaveAttribute('aria-current', 'page');
    await screen.findByRole('button', { name: /Alert 1/ });
    await app.user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('button', { name: /Alert 2/ })).toBeInTheDocument();
    expect(app.fake.inputs('securityInbox')).toEqual([
      { query: { state: 'open' } },
      { query: { state: 'open', cursor: id(1) } },
    ]);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    // SR-094: "Load more" is the person's own act; both pages read again behind the page are not.
    expect(app.fake.inBackground('securityInbox')).toEqual([false, false]);
    await app.readAgain('securityInbox');
    await waitFor(() => {
      expect(app.fake.inBackground('securityInbox')).toEqual([false, false, true, true]);
    });

    await app.user.click(within(filter).getByRole('link', { name: 'All' }));
    await waitFor(() => {
      expect(app.where()).toBe('/inbox?box=security');
    });
  });

  it('after the last "Load more" the keyboard goes on at the first new row (DS-8.4)', async () => {
    const last = Promise.withResolvers<unknown>();
    const app = openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => Promise.resolve(NO_DEVICE),
        opsInbox: ({ query }: { query: { cursor?: string } }) =>
          query.cursor === undefined
            ? Promise.resolve({ items: [itemOf(1), itemOf(2)], next: id(2) })
            : query.cursor === id(2)
              ? Promise.resolve({ items: [itemOf(3)], next: id(3) })
              : last.promise,
      },
    });
    const more = await screen.findByRole('button', { name: 'Load more' });
    await app.user.click(more);
    await screen.findByRole('button', { name: /Alert 3/ });
    // Another page to come: the button stays, and the focus on it.
    expect(more).toHaveFocus();
    await app.user.click(more);
    last.resolve({ items: [itemOf(4), itemOf(5)], next: null });
    const first = await screen.findByRole('button', { name: /Alert 4/ });
    await waitFor(() => {
      expect(first).toHaveFocus();
    });
  });

  it('an empty box says so; a box that fails can be asked again', async () => {
    let tries = 0;
    const app = openMaster({
      path: '/inbox?state=open',
      permissions: ['identity.session.read', notifyPermissions.opsInboxRead.name],
      replies: {
        opsInbox: () => {
          tries += 1;
          return tries === 1
            ? Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.'))
            : Promise.resolve({ items: [], next: null });
        },
      },
    });
    expect(await screen.findByText('The Ops box did not load')).toBeInTheDocument();
    // Only the boxes the person reads, and no device card without its permission.
    expect(
      within(screen.getByRole('navigation', { name: 'Boxes' })).queryByRole('link', {
        name: /Security/,
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Alerts on this device')).not.toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/No open alerts/)).toBeInTheDocument();
  });

  it('keeps the list and the alert just opened when reading again fails', async () => {
    const app = openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => Promise.resolve(DEVICE),
        opsInbox: () => Promise.resolve({ items: [itemOf(1, { read: false })], next: null }),
        opsRead: () => Promise.resolve(undefined),
      },
    });
    const row = await screen.findByRole('button', { name: /Alert 1/ });
    // Opening a row marks it read, and the box is read again behind its sheet.
    app.fake.reply('opsInbox', fails(busy));
    await app.user.click(row);
    expect(await screen.findByText('The Ops box did not load again')).toBeInTheDocument();
    const sheet = within(screen.getByRole('dialog', { name: 'Alert 1' }));
    expect(sheet.getByText('What happened in alert 1.')).toBeInTheDocument();
    await app.user.click(sheet.getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('button', { name: /Alert 1/ })).toBeInTheDocument();
    app.fake.reply('opsInbox', () => Promise.resolve({ items: [itemOf(1)], next: null }));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText('The Ops box did not load again')).toBeNull();
    });
    expect(screen.getByRole('button', { name: /Alert 1/ })).not.toHaveTextContent('(unread)');
  });

  it('a next page that does not load leaves the rows, and "Try again" asks for that page', async () => {
    const app = openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => Promise.resolve(DEVICE),
        opsInbox: () => Promise.resolve({ items: [itemOf(1)], next: id(1) }),
      },
    });
    await screen.findByRole('button', { name: /Alert 1/ });
    app.fake.reply('opsInbox', fails(busy));
    await app.user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('The next alerts did not load')).toBeInTheDocument();
    // The rows are as fresh as they were: only the page after them is missing.
    expect(screen.queryByText(/from before/)).toBeNull();
    expect(screen.getByRole('button', { name: /Alert 1/ })).toBeInTheDocument();
    app.fake.reply('opsInbox', () => Promise.resolve({ items: [itemOf(2)], next: null }));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Alert 2/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Alert 1/ })).toBeInTheDocument();
    expect(screen.queryByText('The next alerts did not load')).toBeNull();
    expect(app.fake.inputs('opsInbox')).toEqual([
      { query: {} },
      { query: { cursor: id(1) } },
      { query: { cursor: id(1) } },
    ]);
  });

  it('the bell opens the Inbox and shows "99+" past 99', async () => {
    const app = openMaster({
      permissions: [
        'identity.session.read',
        gatewayPermissions.opsStatusRead.name,
        notifyPermissions.opsInboxRead.name,
      ],
      replies: {
        opsStatus: () => Promise.reject(new Error('not this test')),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
        opsUnread: () => Promise.resolve({ unread: 120 }),
      },
    });
    const bell = await screen.findByRole('button', { name: 'Inbox, 99+ unread' });
    expect(bell).toHaveTextContent('99+');
    await app.user.click(bell);
    await waitFor(() => {
      expect(app.where()).toBe('/inbox');
    });
  });
});

describe('Other devices with alerts (AC-NOTIFY-9, SR-101, D-535 rule 4)', () => {
  const FRESH = '2099-01-01T00:00:00.000Z';
  const PHONE = {
    id: id(11),
    browser: 'Chrome on Android',
    createdAt: '2026-12-02T04:00:00.000Z',
    lastTestAt: '2026-12-14T04:00:00.000Z',
    lastTestOk: false,
  };
  const OLD = {
    id: id(12),
    browser: 'A browser',
    createdAt: '2026-12-01T04:00:00.000Z',
    lastTestAt: null,
    lastTestOk: null,
  };

  /** The Inbox with two other devices, whose removal the fake server does. */
  function openWithOthers(options: Parameters<typeof openMaster>[0] = {}) {
    let devices = [PHONE, OLD];
    return openMaster({
      path: '/inbox',
      ...options,
      replies: {
        alertDevice: () => Promise.resolve(DEVICE),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
        otherAlertDevices: () => Promise.resolve({ devices }),
        removeAlertDevice: ({ params }: { params: { id: string } }) => {
          devices = devices.filter((device) => device.id !== params.id);
          return Promise.resolve(undefined);
        },
        ...options.replies,
      },
    });
  }
  const rows = async () =>
    within(await screen.findByRole('list', { name: 'Other devices with alerts' })).getAllByRole(
      'listitem',
    );
  const turnOff = (browser: string) =>
    screen.findByRole('button', { name: new RegExp(`^Turn off the alerts on ${browser},`) });
  const said = (text: string) =>
    within(screen.getByRole('region', { name: 'Notifications' })).findAllByText(text);

  it('each has its browser, since when, and its last test', async () => {
    openWithOthers();
    const [phone, old] = await rows();
    expect(phone).toHaveTextContent('Chrome on AndroidOn since 2 Dec 2026');
    expect(phone).toHaveTextContent('Last test push 14 Dec 2026');
    expect(phone).toHaveTextContent('did not go');
    expect(old).toHaveTextContent('A browserOn since 1 Dec 2026');
    expect(old).toHaveTextContent('No test push yet');
  });

  it('"Turn off" asks, then wants a fresh code, and only then sends', async () => {
    const app = openWithOthers({
      replies: { stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }) },
    });
    await app.user.click(await turnOff('Chrome on Android'));
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Turn off the alerts on Chrome on Android?',
    });
    await app.user.click(within(confirm).getByRole('button', { name: 'Turn off' }));
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(code).toHaveTextContent('Turn off the alerts on Chrome on Android');
    expect(app.fake.inputs('removeAlertDevice')).toEqual([]);
    await app.user.type(within(code).getByLabelText('Code from your authenticator app'), '123456');
    expect(await said('Alerts are off on Chrome on Android')).not.toHaveLength(0);
    expect(app.fake.inputs('removeAlertDevice')).toEqual([{ params: { id: PHONE.id } }]);
    await waitFor(async () => {
      expect(await rows()).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  it('with the row gone, the keyboard goes on at the heading of the list (DS-8.4)', async () => {
    const app = openWithOthers({ stepUpUntil: FRESH });
    await app.user.click(await turnOff('Chrome on Android'));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Turn off' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Other devices with alerts' })).toHaveFocus();
    });
  });

  it('no code, or "Cancel": nothing is sent and the device stays', async () => {
    const app = openWithOthers();
    await app.user.click(await turnOff('Chrome on Android'));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    await app.user.click(await turnOff('Chrome on Android'));
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Turn off' }),
    );
    const code = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(code).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(app.fake.inputs('removeAlertDevice')).toEqual([]);
    expect(await rows()).toHaveLength(2);
  });

  it('a device that was off already leaves the list; another failure keeps it', async () => {
    const app = openWithOthers({
      stepUpUntil: FRESH,
      replies: {
        removeAlertDevice: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'The service is busy.')),
      },
    });
    const off = async () => {
      await app.user.click(await turnOff('A browser'));
      await app.user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Turn off' }),
      );
    };
    await off();
    expect(await said('Alerts are still on for A browser')).not.toHaveLength(0);
    expect(await rows()).toHaveLength(2);
    app.fake.reply('otherAlertDevices', () => Promise.resolve({ devices: [PHONE] }));
    app.fake.reply('removeAlertDevice', fails(apiError(404, 'NOT_FOUND', 'Not found.')));
    await off();
    expect(await said('That device had its alerts off already')).not.toHaveLength(0);
    await waitFor(async () => {
      expect(await rows()).toHaveLength(1);
    });
  });

  it('a device with no answer to its "Turn off": the list says how it went, or nobody knows', async () => {
    const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
    const app = openWithOthers({ stepUpUntil: FRESH });
    const off = async (browser: string) => {
      await app.user.click(await turnOff(browser));
      await app.user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Turn off' }),
      );
    };
    app.fake.reply('removeAlertDevice', () => {
      app.fake.reply('otherAlertDevices', () => Promise.resolve({ devices: [OLD] }));
      return Promise.reject(lost);
    });
    await off('Chrome on Android');
    expect(await said('Alerts are off on Chrome on Android')).not.toHaveLength(0);
    await waitFor(async () => {
      expect(await rows()).toHaveLength(1);
    });

    app.fake.reply('removeAlertDevice', () => {
      app.fake.reply('otherAlertDevices', fails(busy));
      return Promise.reject(lost);
    });
    await off('A browser');
    expect(await said('Not known whether alerts are off on A browser')).not.toHaveLength(0);
    expect(screen.queryByText(/^Alerts are still on/)).toBeNull();
    expect(await rows()).toHaveLength(1);
  });

  it('none says so, a list that did not load can be asked again, and no permission, no button', async () => {
    let tries = 0;
    const app = openWithOthers({
      permissions: [
        'identity.session.read',
        notifyPermissions.opsInboxRead.name,
        notifyPermissions.alertDeviceManage.name,
      ],
      replies: {
        otherAlertDevices: () => {
          tries += 1;
          if (tries === 1) {
            return Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'The service is busy.'));
          }
          return Promise.resolve({ devices: tries === 2 ? [PHONE] : [] });
        },
      },
    });
    expect(await screen.findByText('Your other devices did not load')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await rows()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Turn off the alerts/ })).not.toBeInTheDocument();
  });

  it('keeps the devices and an open question when reading again fails', async () => {
    const app = openWithOthers();
    await app.user.click(await turnOff('Chrome on Android'));
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Turn off the alerts on Chrome on Android?',
    });
    app.fake.reply('otherAlertDevices', fails(busy));
    await app.readAgain('otherAlertDevices');
    expect(await screen.findByText('Your other devices did not load again')).toBeInTheDocument();
    expect(confirm).toBeInTheDocument();
    await app.user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(await rows()).toHaveLength(2);
    app.fake.reply('otherAlertDevices', () => Promise.resolve({ devices: [PHONE] }));
    await app.user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(async () => {
      expect(await rows()).toHaveLength(1);
    });
    expect(screen.queryByText('Your other devices did not load again')).toBeNull();
  });

  it('no other device: the card says so', async () => {
    openWithOthers({ replies: { otherAlertDevices: () => Promise.resolve({ devices: [] }) } });
    expect(await screen.findByText('No other device gets the alerts.')).toBeInTheDocument();
  });
});

describe('Alerts on this device (D-508 rule 5)', () => {
  it('"Turn on" asks the browser only then, subscribes with the server\'s key and tells notify', async () => {
    let device: typeof NO_DEVICE | typeof DEVICE = NO_DEVICE;
    const push = fakePush();
    const app = openMaster({
      path: '/inbox',
      push,
      replies: {
        alertDevice: () => Promise.resolve(device),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
        alertDeviceOn: () => {
          device = DEVICE;
          return Promise.resolve(undefined);
        },
      },
    });
    const card = await screen.findByRole('region', { name: 'Alerts on this device' });
    expect(await within(card).findByText('Off')).toBeInTheDocument();
    // Notify pushes both, and leaves severity 3 to the Inbox.
    expect(within(card).getByText(/for every severity 1 and 2 alert/)).toBeInTheDocument();
    expect(push.requestPermission).not.toHaveBeenCalled();
    await app.user.click(within(card).getByRole('button', { name: 'Turn on' }));
    await waitFor(() => {
      expect(app.fake.inputs('alertDeviceOn')).toEqual([
        {
          body: {
            endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
            keys: { p256dh: `B${'a'.repeat(86)}`, auth: 'b'.repeat(22) },
          },
        },
      ]);
    });
    expect(push.requestPermission).toHaveBeenCalledTimes(1);
    expect(push.subscribe).toHaveBeenCalledWith(NO_DEVICE.publicKey);
    expect(await within(card).findByText('On')).toBeInTheDocument();
    expect(within(card).getByText('Ops and Security alerts')).toBeInTheDocument();
    expect(within(card).getByText(/14 Dec 2026, 9:30 am, sent/)).toBeInTheDocument();
  });

  it('a "Block" in the browser is said in words to act on, and nothing is sent', async () => {
    const app = openMaster({
      path: '/inbox',
      push: fakePush({ requestPermission: () => Promise.resolve('denied') }),
      replies: {
        alertDevice: () => Promise.resolve(NO_DEVICE),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText(/did not allow notifications for Master/)).toBeInTheDocument();
    expect(app.fake.inputs('alertDeviceOn')).toEqual([]);
  });

  it.each([
    ['home-screen', 'Add Master to the Home Screen first', 'default'],
    ['unsupported', 'This browser cannot get push alerts', 'default'],
    ['supported', 'Notifications are blocked', 'denied'],
  ] as const)('%s with %s: no "Turn on", and what to do', async (support, title, permission) => {
    openMaster({
      path: '/inbox',
      push: fakePush({ support: () => support, permission: () => permission }),
      replies: {
        alertDevice: () => Promise.resolve(NO_DEVICE),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
      },
    });
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument();
  });

  it('"Send test push" shows its outcome; one that did not go and a 409 say so', async () => {
    const app = openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => Promise.resolve(DEVICE),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
        alertDeviceTest: () =>
          Promise.resolve({
            ...DEVICE,
            device: { ...DEVICE.device, lastTestAt: '2026-12-14T06:30:00.000Z', lastTestOk: false },
          }),
      },
    });
    const card = await screen.findByRole('region', { name: 'Alerts on this device' });
    await app.user.click(await within(card).findByRole('button', { name: 'Send test push' }));
    expect(await screen.findAllByText('The test push did not go')).not.toHaveLength(0);
    expect(await within(card).findByText(/12:00 pm, did not go/)).toBeInTheDocument();

    app.fake.reply('alertDeviceTest', () => Promise.resolve(DEVICE));
    await app.user.click(within(card).getByRole('button', { name: 'Send test push' }));
    expect(await screen.findAllByText('Test push sent')).not.toHaveLength(0);

    app.fake.reply(
      'alertDeviceTest',
      fails(
        apiError(
          409,
          'NOTIFY_NO_ALERT_DEVICE',
          'This device does not get the alerts. Turn them on first.',
        ),
      ),
    );
    await app.user.click(within(card).getByRole('button', { name: 'Send test push' }));
    expect(
      await within(card).findByText('This device does not get the alerts. Turn them on first.'),
    ).toBeInTheDocument();
  });

  it('"Turn off" asks first, then the server forgets the device and the browser unsubscribes', async () => {
    let device: typeof NO_DEVICE | typeof DEVICE = DEVICE;
    const push = fakePush();
    const app = openMaster({
      path: '/inbox',
      push,
      replies: {
        alertDevice: () => Promise.resolve(device),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
        alertDeviceOff: () => {
          device = NO_DEVICE;
          return Promise.resolve(undefined);
        },
      },
    });
    const card = await screen.findByRole('region', { name: 'Alerts on this device' });
    await app.user.click(await within(card).findByRole('button', { name: 'Turn off' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Turn off alerts on this device?',
    });
    await app.user.click(within(dialog).getByRole('button', { name: 'Turn off' }));
    await waitFor(() => {
      expect(app.fake.inputs('alertDeviceOff')).toHaveLength(1);
    });
    expect(push.unsubscribe).toHaveBeenCalledTimes(1);
    expect(await within(card).findByText('Off')).toBeInTheDocument();
  });

  it.each([
    { button: 'Turn on', before: NO_DEVICE, after: DEVICE },
    { button: 'Turn off', before: DEVICE, after: NO_DEVICE },
  ])(
    '"$button" goes with its change, however late, and the keyboard goes on at the card\'s heading (DS-8.4)',
    async ({ button, before, after }) => {
      const app = openMaster({
        path: '/inbox',
        push: fakePush(),
        replies: {
          alertDevice: () => Promise.resolve(before),
          opsInbox: () => Promise.resolve({ items: [], next: null }),
          alertDeviceOn: () => Promise.resolve(undefined),
          alertDeviceOff: () => Promise.resolve(undefined),
        },
      });
      const card = within(await screen.findByRole('region', { name: 'Alerts on this device' }));
      const pressed = await card.findByRole('button', { name: button });
      const again = Promise.withResolvers<unknown>();
      app.fake.reply('alertDevice', () => again.promise);
      await app.user.click(pressed);
      if (button === 'Turn off') {
        await app.user.click(
          within(await screen.findByRole('alertdialog')).getByRole('button', { name: button }),
        );
      }
      await waitFor(() => {
        expect(app.fake.inputs('alertDevice')).toHaveLength(2);
      });
      // Long after a dialog would have closed.
      await new Promise((resolve) => setTimeout(resolve, 300));
      again.resolve(after);
      await waitFor(() => {
        expect(card.queryByRole('button', { name: button })).not.toBeInTheDocument();
      });
      await waitFor(() => {
        expect(card.getByRole('heading', { name: 'Alerts on this device' })).toHaveFocus();
      });
    },
  );

  it('a device that did not load can be asked again', async () => {
    let tries = 0;
    const app = openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => {
          tries += 1;
          return tries === 1
            ? Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.'))
            : Promise.resolve(NO_DEVICE);
        },
        opsInbox: () => Promise.resolve({ items: [], next: null }),
      },
    });
    expect(await screen.findByText("This device's alerts did not load")).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeInTheDocument();
  });

  it('keeps what the card shows, and its buttons, when reading again fails', async () => {
    const app = openMaster({
      path: '/inbox',
      replies: {
        alertDevice: () => Promise.resolve(DEVICE),
        opsInbox: () => Promise.resolve({ items: [], next: null }),
      },
    });
    const card = within(await screen.findByRole('region', { name: 'Alerts on this device' }));
    const test = await card.findByRole('button', { name: 'Send test push' });
    app.fake.reply('alertDevice', fails(busy));
    await app.readAgain('alertDevice');
    expect(await card.findByText("This device's alerts did not load again")).toBeInTheDocument();
    expect(test).toBeInTheDocument();
    expect(card.getByText('Ops and Security alerts')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Turn off' })).toBeEnabled();
    app.fake.reply('alertDevice', () => Promise.resolve(NO_DEVICE));
    await app.user.click(card.getByRole('button', { name: 'Try again' }));
    expect(await card.findByRole('button', { name: 'Turn on' })).toBeInTheDocument();
    expect(card.queryByText("This device's alerts did not load again")).toBeNull();
  });
});
