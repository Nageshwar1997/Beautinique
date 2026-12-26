import { createQueryClient } from '@beautinique/frontend-api-client';
import { UiProvider, createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { formatDate, formatTime, systemClock } from '@beautinique/shared-clock';
import { APPS, type App as AppName } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { MyDevices, type CurrentSession } from '../src/index.ts';
import {
  HOUR,
  MINUTE,
  apiError,
  fails,
  fakeClient,
  renderApp,
  sessionOf,
  type App,
  type AppOptions,
} from './harness.tsx';

// AC-IDENTITY-14, D-533, D-535: "My devices" on the security page, and in any other app.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const shown = (iso: string) => `${formatDate(new Date(iso))}, ${formatTime(new Date(iso))}`;

const device = (
  digit: string,
  app: AppName,
  browser: string,
  { current = false, signedInAt = ago(3 * HOUR), lastActiveAt = ago(20 * MINUTE) } = {},
) => ({
  id: `6750a1b2c3d4e5f6a7b8c9d${digit}`,
  app,
  browser,
  current,
  signedInAt,
  lastActiveAt,
  endsAt: new Date(Date.parse(signedInAt) + 12 * HOUR).toISOString(),
});

type Device = ReturnType<typeof device>;

const HERE = device('1', 'master', 'Chrome on Windows', { current: true, signedInAt: ago(HOUR) });
const ADMIN = device('2', 'admin', 'Chrome on Windows');
const PHONE = device('3', 'logistics-ops', 'Safari on iOS');

/** The server's sessions, which the answers read and change. */
function serverOf(sessions: Device[]) {
  let live = sessions;
  return {
    live: () => live,
    replies: {
      deviceSessions: () => ({ sessions: live }),
      endDeviceSession: ({ params }: { params: { sessionId: string } }) => {
        live = live.filter((one) => one.id !== params.sessionId);
      },
      endOtherDeviceSessions: () => {
        const ended = live.filter((one) => !one.current).length;
        live = live.filter((one) => one.current);
        return { ended };
      },
    },
  };
}

const open: App[] = [];
afterEach(() => {
  for (const app of open.splice(0)) app.events.close();
});

function openSecurity(
  replies: AppOptions['replies'],
  session: CurrentSession = sessionOf(systemClock),
) {
  const app = renderApp({
    path: '/account/security',
    replies: { currentSession: () => session, ...replies },
  });
  open.push(app);
  return app;
}

const card = () => screen.findByRole('region', { name: 'My devices' });
const rowsOf = async () =>
  within(await within(await card()).findByRole('list')).getAllByRole('listitem');
const said = (text: string) =>
  within(screen.getByRole('region', { name: 'Notifications' })).findAllByText(text);

describe('My devices on the security page (AC-IDENTITY-14, D-535)', () => {
  it('who is signed in and where: the app, the browser, since when and the last act', async () => {
    openSecurity(serverOf([HERE, ADMIN, PHONE]).replies);
    expect(await card()).toHaveTextContent('asha@example.com');
    expect(document.title).toBe('Security · Master');
    const [here, admin, phone] = await rowsOf();
    expect(here).toHaveTextContent('MasterThis deviceChrome on Windows');
    expect(here).toHaveTextContent(`Signed in${shown(HERE.signedInAt)}`);
    expect(here).toHaveTextContent('Last activeNow');
    expect(here).toHaveTextContent(`Ends at the latest${shown(HERE.endsAt)}`);
    expect(admin).toHaveTextContent('AdminChrome on Windows');
    expect(admin).toHaveTextContent(`Last active${shown(ADMIN.lastActiveAt)}`);
    expect(phone).toHaveTextContent('Logistics OpsSafari on iOS');
    for (const other of [admin, phone]) {
      expect(other).not.toHaveTextContent('This device');
      expect(other).not.toHaveTextContent('Ends at the latest');
    }
    // This session is signed out from the account menu, not from its row.
    expect(within(here as HTMLElement).queryByRole('button')).not.toBeInTheDocument();
  });

  it('a phone has a phone, a computer has a monitor', async () => {
    openSecurity(
      serverOf([HERE, device('4', 'delivery', 'Chrome on Android'), PHONE, ADMIN]).replies,
    );
    const drawings = (await rowsOf()).map((row) => row.querySelector('svg')?.innerHTML);
    expect(drawings[0]).toBe(drawings[3]);
    expect(drawings[1]).toBe(drawings[2]);
    expect(drawings[0]).not.toBe(drawings[1]);
  });

  it('"Sign out" of a row: one click, that session only, and the row goes', async () => {
    const server = serverOf([HERE, ADMIN, PHONE]);
    const app = openSecurity(server.replies);
    await app.user.click(
      await screen.findByRole('button', { name: 'Sign out of Admin on Chrome on Windows' }),
    );
    expect(app.fake.inputs('endDeviceSession')).toEqual([{ params: { sessionId: ADMIN.id } }]);
    expect(await said('Signed out of Admin')).not.toHaveLength(0);
    await waitFor(async () => {
      expect(await rowsOf()).toHaveLength(2);
    });
    expect(server.live()).toEqual([HERE, PHONE]);
    // The button went with its row: the focus is on the card's title.
    expect(screen.getByRole('heading', { name: 'My devices' })).toHaveFocus();
    // The server's list was asked again.
    expect(app.fake.inputs('deviceSessions')).toHaveLength(2);
  });

  it('a session that had ended already leaves the list; any other failure keeps the row', async () => {
    const server = serverOf([HERE, ADMIN, PHONE]);
    const app = openSecurity({
      ...server.replies,
      endDeviceSession: fails(apiError(500, 'INTERNAL', 'Something went wrong.')),
    });
    const button = () =>
      screen.findByRole('button', { name: 'Sign out of Admin on Chrome on Windows' });
    await app.user.click(await button());
    expect(await said('Still signed in to Admin')).not.toHaveLength(0);
    expect(await rowsOf()).toHaveLength(3);
    app.fake.reply('endDeviceSession', (input: { params: { sessionId: string } }) => {
      server.replies.endDeviceSession(input);
      throw apiError(404, 'NOT_FOUND', 'Not found.');
    });
    await app.user.click(await button());
    expect(await said('That session had ended already')).not.toHaveLength(0);
    await waitFor(async () => {
      expect(await rowsOf()).toHaveLength(2);
    });
  });

  it('"Sign out of all other devices" says how many and what it does; Cancel sends nothing', async () => {
    const server = serverOf([HERE, ADMIN, PHONE]);
    const app = openSecurity(server.replies);
    const button = await screen.findByRole('button', { name: 'Sign out of all other devices' });
    await app.user.click(button);
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Sign out of all other devices?',
    });
    expect(dialog).toHaveTextContent(
      '2 other sessions end now, also other Beautinique apps open on this device. You stay signed in here.',
    );
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(app.fake.inputs('endOtherDeviceSessions')).toHaveLength(0);

    await app.user.click(button);
    await app.user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sign out' }),
    );
    expect(await said('2 other sessions ended')).not.toHaveLength(0);
    expect(app.fake.inputs('endOtherDeviceSessions')).toHaveLength(1);
    expect(server.live()).toEqual([HERE]);
    expect(await screen.findByText('No other device is signed in.')).toBeInTheDocument();
    expect(await rowsOf()).toHaveLength(1);
    expect(
      screen.queryByRole('button', { name: 'Sign out of all other devices' }),
    ).not.toBeInTheDocument();
    // Its button went with the last of them: the focus is on the card's title.
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'My devices' })).toHaveFocus();
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('one other session is "1 other session ends"; a failure keeps it and says so', async () => {
    const app = openSecurity({
      ...serverOf([HERE, ADMIN]).replies,
      endOtherDeviceSessions: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'The service is busy.')),
    });
    await app.user.click(
      await screen.findByRole('button', { name: 'Sign out of all other devices' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('1 other session ends now');
    await app.user.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    expect(await said('No other device was signed out')).not.toHaveLength(0);
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(await rowsOf()).toHaveLength(2);
  });

  describe('an answer that was lost: the list says how it went', () => {
    const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');
    const signOutAdmin = async (app: App) => {
      await app.user.click(
        await screen.findByRole('button', { name: 'Sign out of Admin on Chrome on Windows' }),
      );
    };
    const signOutOthers = async (app: App) => {
      await app.user.click(
        await screen.findByRole('button', { name: 'Sign out of all other devices' }),
      );
      const dialog = await screen.findByRole('alertdialog');
      await app.user.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    };

    it('one session: ended on the server, so its row goes', async () => {
      const server = serverOf([HERE, ADMIN, PHONE]);
      const app = openSecurity({
        ...server.replies,
        endDeviceSession: (input: { params: { sessionId: string } }) => {
          server.replies.endDeviceSession(input);
          throw lost;
        },
      });
      await signOutAdmin(app);
      expect(await said('Signed out of Admin')).not.toHaveLength(0);
      await waitFor(async () => {
        expect(await rowsOf()).toHaveLength(2);
      });
    });

    it('all others: ended on the server, so the list keeps this device only', async () => {
      const server = serverOf([HERE, ADMIN, PHONE]);
      const app = openSecurity({
        ...server.replies,
        endOtherDeviceSessions: () => {
          server.replies.endOtherDeviceSessions();
          throw lost;
        },
      });
      await signOutOthers(app);
      expect(await said('Every other device is signed out')).not.toHaveLength(0);
      expect(await screen.findByText('No other device is signed in.')).toBeInTheDocument();
      expect(await rowsOf()).toHaveLength(1);
    });

    it('the list does not come either: it is not known, for one and for all', async () => {
      const app = openSecurity({
        ...serverOf([HERE, ADMIN, PHONE]).replies,
        endDeviceSession: fails(lost),
        endOtherDeviceSessions: fails(lost),
      });
      await rowsOf();
      app.fake.reply('deviceSessions', fails(lost));
      await signOutAdmin(app);
      expect(await said('Not known whether Admin was signed out')).not.toHaveLength(0);
      await signOutOthers(app);
      expect(await said('Not known whether they were signed out')).not.toHaveLength(0);
      expect(await rowsOf()).toHaveLength(3);
    });

    it('a refusal is an answer: the list is not asked for it', async () => {
      const app = openSecurity({
        ...serverOf([HERE, ADMIN]).replies,
        endDeviceSession: fails(apiError(429, 'RATE_LIMITED', 'Too many tries.')),
      });
      await signOutAdmin(app);
      expect(await said('Still signed in to Admin')).not.toHaveLength(0);
      expect(app.fake.inputs('deviceSessions')).toHaveLength(1);
    });
  });

  it('while it loads the card has its shape; a failure has "Try again"', async () => {
    let tries = 0;
    const app = openSecurity({
      deviceSessions: () => {
        tries += 1;
        if (tries === 1) throw apiError(503, 'SERVICE_UNAVAILABLE', 'The service is busy.');
        return { sessions: [HERE] };
      },
    });
    expect(await screen.findByText('Your devices did not load')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await rowsOf()).toHaveLength(1);
  });

  it('keeps the devices and an open question when reading again fails', async () => {
    const server = serverOf([HERE, ADMIN, PHONE]);
    const app = openSecurity(server.replies);
    await app.user.click(
      await screen.findByRole('button', { name: 'Sign out of all other devices' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    app.fake.reply('deviceSessions', fails(apiError(503, 'SERVICE_UNAVAILABLE', 'It is busy.')));
    await app.readAgain('deviceSessions');
    // It is on the card behind the dialog, hidden from a screen reader till the dialog closes.
    expect(await screen.findByText('Your devices did not load again')).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await rowsOf()).toHaveLength(3);
    // A row signed out goes, though the server's list still cannot be read.
    await app.user.click(
      await screen.findByRole('button', { name: 'Sign out of Admin on Chrome on Windows' }),
    );
    await waitFor(async () => {
      expect(await rowsOf()).toHaveLength(2);
    });
    expect(screen.getByText('What you see is from before. It is busy.')).toBeInTheDocument();
    app.fake.reply('deviceSessions', server.replies.deviceSessions);
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText('Your devices did not load again')).toBeNull();
    });
    expect(await rowsOf()).toHaveLength(2);
  });

  it('the shape of the list is announced while the first answer is on its way', async () => {
    openSecurity({ deviceSessions: () => new Promise(() => undefined) });
    expect(await within(await card()).findByText('Loading your devices')).toBeInTheDocument();
  });
});

describe('My devices in another app (D-535: one card for every app)', () => {
  it("needs only the app's client, toasts and email, and names every app", async () => {
    const sessions = APPS.map((app, index) =>
      device(index.toString(16), app, 'Firefox on macOS', { current: index === 0 }),
    );
    const { client } = fakeClient(serverOf(sessions).replies);
    renderUi(
      <QueryClientProvider client={createQueryClient()}>
        <UiProvider motion="customer">
          <MyDevices client={client} toasts={createToastQueue()} email="meera@example.com" />
        </UiProvider>
      </QueryClientProvider>,
    );
    const rows = await rowsOf();
    expect(rows).toHaveLength(APPS.length);
    expect(await card()).toHaveTextContent('meera@example.com');
    const names = screen
      .getAllByRole('button', { name: / on Firefox on macOS$/ })
      .map((button) => button.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(APPS.length - 1);
    expect(names.join()).not.toMatch(/undefined|-/);
  });
});
