import { renderUi } from '@beautinique/frontend-test-utils';
import { formatDate, formatTime, systemClock } from '@beautinique/shared-clock';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { Button, UiProvider } from '@beautinique/frontend-components';

import {
  FEW_RECOVERY_CODES,
  RecoveryCodesView,
  fewCodesMessage,
  recoveryCodesText,
} from '../src/index.ts';
import { useFewCodesWarning } from '../src/few-codes.ts';
import {
  apiError,
  fails,
  fakeClockAt,
  renderApp,
  sessionOf,
  type App,
  type AppOptions,
} from './harness.tsx';

// D-504 rule 3: the recovery codes, shown once, with copy, download and print; and new ones.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
afterEach(() => {
  vi.restoreAllMocks();
});

const CODES = ['ABCDE-23456', 'FGHIJ-34567', 'KLMNO-45672', 'PQRST-56723'];
const MADE = new Date('2026-12-12T13:30:00.000Z');

function renderView(onContinue = vi.fn()) {
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <RecoveryCodesView
          codes={CODES}
          email="asha@example.com"
          appName="Super Admin"
          continueLabel="Continue to sign in"
          onContinue={onContinue}
          clock={fakeClockAt(MADE.toISOString())}
        />
      ),
    },
  ]);
  const view = renderUi(
    <UiProvider motion="staff">
      <RouterProvider router={router} />
    </UiProvider>,
  );
  return { ...view, onContinue };
}

describe('few codes left', () => {
  it('says so at 3 or fewer, in the right words', () => {
    expect(FEW_RECOVERY_CODES).toBe(3);
    expect(fewCodesMessage(10)).toBeUndefined();
    expect(fewCodesMessage(4)).toBeUndefined();
    expect(fewCodesMessage(3)).toBe('Only 3 recovery codes left. Make new ones.');
    expect(fewCodesMessage(1)).toBe('Only 1 recovery code left. Make new ones.');
    expect(fewCodesMessage(0)).toBe('No recovery codes left. Make new ones.');
  });
});

describe('the warning of few codes', () => {
  function WarnTwice() {
    const warn = useFewCodesWarning();
    return (
      <Button
        onPress={() => {
          warn(5);
          warn(2);
          warn(1);
        }}
      >
        Warn
      </Button>
    );
  }

  it('one at a time: a new one takes the place of the last', async () => {
    const app = renderApp({
      home: <WarnTwice />,
      replies: { currentSession: () => sessionOf(systemClock) },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Warn' }));
    const region = screen.getByRole('region', { name: 'Notifications' });
    await within(region).findAllByText('Only 1 recovery code left. Make new ones.');
    expect(within(region).getAllByRole('listitem')).toHaveLength(1);
    app.events.close();
  });
});

describe('the text of the file and the print', () => {
  it('has the app, the account, when, the codes and how to use them', () => {
    expect(recoveryCodesText(CODES, { appName: 'Master', email: 'asha@example.com' }, MADE)).toBe(
      [
        'Beautinique Master: recovery codes',
        'Account: asha@example.com',
        `Made: ${formatDate(MADE)}, ${formatTime(MADE)}`,
        '',
        ...CODES,
        '',
        'Each code works once, when your authenticator app is not with you. Keep them somewhere safe.',
        '',
      ].join('\n'),
    );
  });
});

describe('RecoveryCodesView', () => {
  it('the codes in a list; Continue waits for "I saved them"', async () => {
    const { user, onContinue } = renderView();
    const list = screen.getByRole('list', { name: 'Recovery codes' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(CODES);
    const go = screen.getByRole('button', { name: 'Continue to sign in' });
    expect(go).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
    await user.click(go);
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it('leaving before "I saved them" asks the browser to warn', async () => {
    const { user } = renderView();
    const before = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(true);
    await user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('"Copy all" copies one code a line', async () => {
    const { user } = renderView();
    await user.click(screen.getByRole('button', { name: 'Copy all' }));
    expect(await navigator.clipboard.readText()).toBe(CODES.join('\n'));
    expect(await screen.findByRole('button', { name: 'Codes copied' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Codes copied');
  });

  it('without a clipboard, the codes are selected to copy by hand', async () => {
    const { user } = renderView();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copy all' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Selected. Copy it.');
    });
    expect(window.getSelection()?.toString()).toContain('ABCDE-23456');
  });

  it('"Download" makes a .txt in the browser, named for the app', async () => {
    const { user } = renderView();
    let blob: Blob | undefined;
    const create = vi.fn((made: Blob) => {
      blob = made;
      return 'blob:recovery';
    });
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('beautinique-super-admin-recovery-codes.txt');
      expect(this.href).toBe('blob:recovery');
    });
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(click).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith('blob:recovery');
    expect(blob?.type).toBe('text/plain');
    expect(await blob?.text()).toBe(
      recoveryCodesText(CODES, { appName: 'Super Admin', email: 'asha@example.com' }, MADE),
    );
  });

  it('"Print" prints only the codes, in a frame that goes after', async () => {
    const { user } = renderView();
    const print = vi.fn();
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype,
      'contentWindow',
    ) as PropertyDescriptor;
    vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function (
      this: HTMLIFrameElement,
    ) {
      const view = descriptor.get?.call(this) as Window | null;
      if (view !== null) view.print = print;
      return view;
    });
    await user.click(screen.getByRole('button', { name: 'Print' }));
    await user.click(screen.getByRole('button', { name: 'Print' }));
    expect(print).toHaveBeenCalledTimes(2);
    // A second print takes the place of the first frame.
    const frames = document.querySelectorAll<HTMLIFrameElement>('iframe[data-recovery-codes]');
    expect(frames).toHaveLength(1);
    const frame = frames[0] as HTMLIFrameElement;
    expect(frame).toHaveAttribute('aria-hidden', 'true');
    expect(frame.contentDocument?.title).toBe('Beautinique Super Admin: recovery codes');
    expect(frame.contentDocument?.body.textContent).toContain('ABCDE-23456');
    fireEvent(frame.contentWindow as Window, new Event('afterprint'));
    expect(document.querySelector('iframe[data-recovery-codes]')).toBeNull();
  });
});

describe('the security page', () => {
  const open: App[] = [];
  afterEach(() => {
    for (const app of open.splice(0)) app.events.close();
  });

  function openSecurity(replies: AppOptions['replies'] = {}) {
    const app = renderApp({
      path: '/account/security',
      replies: {
        currentSession: () => sessionOf(systemClock),
        deviceSessions: () => ({ sessions: [] }),
        newRecoveryCodes: () => ({ recoveryCodes: CODES }),
        ...replies,
      },
    });
    open.push(app);
    return app;
  }

  it('new codes with a fresh code: shown once, then the form again and a toast', async () => {
    const app = openSecurity();
    const codes = await screen.findByRole('region', { name: 'Recovery codes' });
    await app.user.type(within(codes).getByLabelText('Code from your authenticator app'), '123456');
    await app.user.click(within(codes).getByRole('button', { name: 'Make new recovery codes' }));
    expect(app.fake.inputs('newRecoveryCodes')).toEqual([{ body: { code: '123456' } }]);
    const list = await screen.findByRole('list', { name: 'Recovery codes' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(CODES.length);
    await app.user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
    await app.user.click(screen.getByRole('button', { name: 'Done' }));
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(await within(region).findAllByText('New recovery codes are ready')).not.toHaveLength(0);
    expect(
      within(region).getAllByText(
        'The old ones no longer work, and every other device was signed out.',
      ),
    ).not.toHaveLength(0);
    expect(screen.getByLabelText('Code from your authenticator app')).toHaveValue('');
  });

  it('new codes sign the other devices out: said beforehand, and "My devices" loads again', async () => {
    const now = systemClock.now().toISOString();
    const device = (id: string, current: boolean) => ({
      id: id.repeat(24),
      app: 'master',
      browser: 'Chrome 143 on Windows',
      signedInAt: now,
      lastActiveAt: now,
      endsAt: now,
      current,
    });
    let ended = false;
    const app = openSecurity({
      deviceSessions: () => ({
        sessions: ended ? [device('a', true)] : [device('a', true), device('b', false)],
      }),
      newRecoveryCodes: () => {
        ended = true;
        return { recoveryCodes: CODES };
      },
    });
    const devices = await screen.findByRole('region', { name: 'My devices' });
    expect(await within(devices).findAllByRole('listitem')).toHaveLength(2);
    const codes = screen.getByRole('region', { name: 'Recovery codes' });
    expect(codes).toHaveTextContent(
      'the old ones stop working, and every other device is signed out. You stay signed in here.',
    );
    await app.user.type(within(codes).getByLabelText('Code from your authenticator app'), '123456');
    await app.user.click(within(codes).getByRole('button', { name: 'Make new recovery codes' }));
    expect(await within(devices).findByText('No other device is signed in.')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(devices).getAllByRole('listitem')).toHaveLength(1);
    });
    expect(await screen.findByRole('list', { name: 'Recovery codes' })).toBeInTheDocument();
  });

  it('a wrong code gets the hint', async () => {
    const app = openSecurity({
      newRecoveryCodes: fails(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
    });
    const codes = await screen.findByRole('region', { name: 'Recovery codes' });
    await app.user.type(within(codes).getByLabelText('Code from your authenticator app'), '000000');
    await app.user.click(within(codes).getByRole('button', { name: 'Make new recovery codes' }));
    expect(await within(codes).findByText('The code is not right.')).toBeInTheDocument();
    expect(
      within(codes).getByText(
        'Check that the time on your phone is right, then try the newest code.',
      ),
    ).toBeInTheDocument();
    expect(within(codes).queryByText(/may no longer work/)).not.toBeInTheDocument();
  });

  it('an answer that was lost: the old codes may be dead, said until new ones are shown', async () => {
    const TIMEOUT = 'The server took too long to answer. Try again.';
    const app = openSecurity({
      newRecoveryCodes: fails(apiError(0, 'TIMEOUT', TIMEOUT)),
    });
    const codes = await screen.findByRole('region', { name: 'Recovery codes' });
    const field = () => within(codes).getByLabelText('Code from your authenticator app');
    const press = () =>
      app.user.click(within(codes).getByRole('button', { name: 'Make new recovery codes' }));
    const maybeDead =
      'Your old recovery codes may no longer work: an answer did not reach us. Make new ones with the next code of your authenticator app.';
    await app.user.type(field(), '123456');
    await press();
    expect(await within(codes).findByText(TIMEOUT)).toBeInTheDocument();
    expect(within(codes).getByText(maybeDead)).toBeInTheDocument();
    // They may have ended the other sessions too.
    await waitFor(() => {
      expect(app.fake.inputs('deviceSessions')).toHaveLength(2);
    });
    // The same code again: the server takes it once, and says only that it is not right.
    app.fake.reply(
      'newRecoveryCodes',
      fails(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
    );
    await press();
    expect(await within(codes).findByText('The code is not right.')).toBeInTheDocument();
    expect(within(codes).getByText(maybeDead)).toBeInTheDocument();
    app.fake.reply('newRecoveryCodes', () => ({ recoveryCodes: CODES }));
    await app.user.clear(field());
    await app.user.type(field(), '654321');
    await press();
    await screen.findByRole('list', { name: 'Recovery codes' });
    await app.user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
    await app.user.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByLabelText('Code from your authenticator app');
    expect(screen.queryByText(maybeDead)).not.toBeInTheDocument();
  });

  describe('leaving before "I saved them" (D-504 rule 3)', () => {
    const codesShown = () => screen.queryByRole('list', { name: 'Recovery codes' }) !== null;
    const question = () =>
      screen.queryByRole('alertdialog', { name: 'Leave without saving your codes?' });

    /** From Home to the page, with new codes on it. */
    async function openCodes() {
      const app = renderApp({
        replies: {
          currentSession: () => sessionOf(systemClock),
          deviceSessions: () => ({ sessions: [] }),
          newRecoveryCodes: () => ({ recoveryCodes: CODES }),
          signOut: () => undefined,
        },
      });
      open.push(app);
      await screen.findByRole('heading', { name: 'Welcome' });
      await act(() => app.router.navigate('/account/security'));
      const codes = await screen.findByRole('region', { name: 'Recovery codes' });
      const field = within(codes).getByLabelText('Code from your authenticator app');
      await app.user.type(field, '123456');
      await app.user.click(within(codes).getByRole('button', { name: 'Make new recovery codes' }));
      await screen.findByRole('list', { name: 'Recovery codes' });
      const home = screen.getAllByRole('link', { name: 'Home' })[0];
      if (home === undefined) throw new Error('No link to Home.');
      return { app, home };
    }

    it('a link asks first: "Stay and save them" keeps the codes, "Leave" goes', async () => {
      const { app, home } = await openCodes();
      await app.user.click(home);
      expect(question()).toHaveTextContent(
        'You will not see these codes again, and any older ones no longer work.',
      );
      expect(app.where()).toBe('/account/security');
      await app.user.click(screen.getByRole('button', { name: 'Stay and save them' }));
      await waitFor(() => {
        expect(question()).toBeNull();
      });
      expect(codesShown()).toBe(true);
      await app.user.click(home);
      await app.user.click(await screen.findByRole('button', { name: 'Leave' }));
      await waitFor(() => {
        expect(app.where()).toBe('/');
      });
      expect(question()).toBeNull();
    });

    it('the back button asks too, and "Leave" goes back once', async () => {
      const { app } = await openCodes();
      await act(() => app.router.navigate(-1));
      await act(() => app.router.navigate(-1));
      expect(question()).not.toBeNull();
      expect(app.where()).toBe('/account/security');
      await app.user.click(screen.getByRole('button', { name: 'Leave' }));
      await waitFor(() => {
        expect(app.where()).toBe('/');
      });
    });

    it('another view of the same page asks too, and a part of it does not', async () => {
      const { app } = await openCodes();
      await act(() => app.router.navigate('/account/security#recovery-codes'));
      expect(question()).toBeNull();
      await act(() => app.router.navigate('/account/security?view=other'));
      expect(question()).not.toBeNull();
    });

    it('after "I saved them" nothing asks', async () => {
      const { app, home } = await openCodes();
      await app.user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
      await app.user.click(home);
      await waitFor(() => {
        expect(app.where()).toBe('/');
      });
      expect(question()).toBeNull();
    });

    it('the end of the session never waits for the answer, also with the question open', async () => {
      const { app, home } = await openCodes();
      await app.user.click(home);
      expect(question()).not.toBeNull();
      act(() => {
        app.events.sessionEnded();
      });
      await waitFor(() => {
        expect(app.where()).toMatch(/^\/sign-in/);
        expect(codesShown()).toBe(false);
        expect(question()).toBeNull();
      });
    });

    it('"Sign out" of the menu goes at once', async () => {
      const { app } = await openCodes();
      await app.user.click(screen.getByRole('button', { name: /Account/ }));
      await app.user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
      await waitFor(() => {
        expect(app.where()).toBe('/sign-in');
        expect(codesShown()).toBe(false);
      });
      expect(question()).toBeNull();
    });
  });
});
