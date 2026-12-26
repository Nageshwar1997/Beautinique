import { createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import { renderUi } from '@beautinique/frontend-test-utils';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { APP, APP_NAME, HOST } from '../src/app.ts';
import { pincodeProblem } from '../src/place-check.tsx';
import type { CheckAnswer } from '../src/place.tsx';
import { customerRoutes } from '../src/routes.tsx';
import { GOA, PUNE, answer, failure, known } from './utils/answers.ts';

const report = vi.fn();
const reporter: ErrorReporter = {
  pageLoadId: 'page-load-0001',
  report,
  reportViolation: vi.fn(),
  install: vi.fn(() => () => undefined),
};

/** What each pincode answers; one not here is not a pincode. */
const ANSWERS: Record<string, CheckAnswer> = {
  '411001': answer(known('411001', PUNE), 60 * 60_000),
  '403512': answer(known('403512', GOA)),
  '416510': answer(known('416510', PUNE, GOA)),
  '411099': answer({ status: 'retired', pincode: '411099' }),
};
const ask = vi.fn<(pincode: string) => Promise<CheckAnswer>>();

const phone = { now: false };
const scrollIntoView = vi.fn();

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout, and so no scrolling.
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
beforeEach(() => {
  ask.mockImplementation((pincode) =>
    Promise.resolve(ANSWERS[pincode] ?? answer({ status: 'unknown', pincode })),
  );
  // The gateway is awake.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))),
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /max-width: 639px|pointer: coarse/.test(query) && phone.now,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  phone.now = false;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

async function open(path = '/') {
  const router = createMemoryRouter(
    customerRoutes({
      wakeUrl: 'http://127.0.0.1:8000/wake',
      shellEvents: createShellEvents(),
      reporter,
      ask,
    }),
    { initialEntries: [path] },
  );
  const view = renderUi(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, { timeout: 10_000 });
  return { router, ...view };
}

type User = Awaited<ReturnType<typeof open>>['user'];

async function checkOf(user: User, pincode: string, within_ = within(screen.getByRole('main'))) {
  const field = within_.getByRole('textbox', { name: 'Pincode' });
  await user.clear(field);
  await user.type(field, pincode);
  await user.click(within_.getByRole('button', { name: 'Check' }));
}

describe('Customer (16-app-customer ST-1 and ST-2, D-542)', () => {
  it('is the customer app at its one address, under the name of the brand', () => {
    expect([APP, APP_NAME, HOST]).toEqual([
      'customer',
      'Beautinique',
      'beautinique-customer.vercel.app',
    ]);
  });

  it('has four tabs, and pages that say what is not there yet, with no date', async () => {
    const { user } = await open();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Do we deliver to you?');
    expect(screen.getByText('Products are on their way.')).toBeVisible();
    const tabs = within(screen.getByRole('navigation', { name: 'Tabs' }));
    expect(tabs.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Home',
      'Orders',
      'Cart',
      'Account',
    ]);
    for (const [tab, heading] of [
      ['Orders', 'No orders yet'],
      ['Cart', 'Your cart is empty'],
      ['Account', 'Accounts are not open yet'],
    ] as const) {
      await user.click(tabs.getByRole('link', { name: tab }));
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeVisible();
      await waitFor(() => {
        expect(document.title).toBe(`${tab} · Beautinique`);
      });
    }
    expect(report).not.toHaveBeenCalled();
  });

  it('has its credits, and says so when a page is not there', async () => {
    const { router } = await open('/credits');
    expect(screen.getByRole('heading', { level: 1, name: 'Credits' })).toBeVisible();
    await act(() => router.navigate('/no/such/page'));
    expect(await screen.findByRole('heading', { level: 1, name: /not found/i })).toBeVisible();
    expect(report).not.toHaveBeenCalled();
  });

  it('says a pincode that cannot be one, without a call', async () => {
    expect(pincodeProblem('411001')).toBeUndefined();
    expect(pincodeProblem('011001')).toContain('start with 0');
    expect(pincodeProblem('')).toContain('all 6 digits');
    const { user } = await open();
    const field = screen.getByRole('textbox', { name: 'Pincode' });
    // Only digits, and six of them, whatever is typed or pasted.
    await user.type(field, '41a 1-0');
    expect(field).toHaveValue('4110');
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription(/Enter all 6 digits/);
    expect(ask).not.toHaveBeenCalled();
    await user.type(field, '0123');
    expect(field).toHaveValue('411001');
    expect(field).not.toHaveAccessibleDescription(/Enter all 6 digits/);
  });

  it('AC-CUSTOMER-5: a served pincode has its day, its fee and how to pay, and the header keeps it', async () => {
    const { router, user } = await open();
    await user.type(screen.getByRole('textbox', { name: 'Pincode' }), '411001{Enter}');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'We deliver to 411001' }),
    ).toBeVisible();
    expect(screen.getByText('Haveli, Pune, Maharashtra')).toBeVisible();
    expect(screen.getByText('Delivery by Sat, 26 Dec')).toBeVisible();
    expect(screen.getByText('₹49 for delivery')).toBeVisible();
    expect(screen.getByText('Free on orders of ₹499 or more')).toBeVisible();
    expect(screen.getByText('Pay on delivery')).toBeVisible();
    expect(screen.getByText('We deliver to 411001.')).toHaveAttribute('role', 'status');

    await act(() => router.navigate('/cart'));
    expect(await screen.findByRole('button', { name: 'Delivery to 411001, Pune' })).toBeVisible();
  });

  it('AC-LOGISTICS-1: an unserved pincode is unavailable, with no button that does nothing', async () => {
    const { user } = await open();
    await checkOf(user, '403512');
    expect(
      await screen.findByRole('heading', { name: "We don't deliver to 403512 yet" }),
    ).toBeVisible();
    const main = within(screen.getByRole('main'));
    expect(main.getByText('Unavailable')).toBeVisible();
    expect(main.queryByText(/for delivery/)).toBeNull();
    expect(main.getAllByRole('button').map((button) => button.textContent)).toEqual(['Check']);
  });

  it('a pincode in two states asks which, and each has its own answer', async () => {
    const { user } = await open();
    await checkOf(user, '416510');
    const group = await screen.findByRole('radiogroup', {
      name: 'Which state is your address in?',
    });
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(screen.getByRole('button', { name: 'Check delivery' })).toBeVisible();
    await user.click(within(group).getByRole('radio', { name: /Goa/ }));
    expect(
      await screen.findByRole('heading', { name: "We don't deliver to 416510 yet" }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delivery to 416510, North Goa' })).toBeVisible();
    await user.click(within(group).getByRole('radio', { name: /Maharashtra/ }));
    expect(await screen.findByRole('heading', { name: 'We deliver to 416510' })).toBeVisible();
  });

  it("an answer comes into view, and a phone's keyboard goes; one that was there does not move the page", async () => {
    phone.now = true;
    const { router, user } = await open();
    await user.type(screen.getByRole('textbox', { name: 'Pincode' }), '411001{Enter}');
    await screen.findByRole('heading', { name: 'We deliver to 411001' });
    expect(screen.getByRole('button', { name: 'Check' })).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledOnce();

    await act(() => router.navigate('/orders'));
    await screen.findByRole('heading', { level: 1, name: 'No orders yet' });
    await act(() => router.navigate('/'));
    await screen.findByRole('heading', { name: 'We deliver to 411001' });
    expect(scrollIntoView).toHaveBeenCalledOnce();
  });

  it('a number that is no pincode, and one not in use any more', async () => {
    const { user } = await open();
    await checkOf(user, '999999');
    expect(await screen.findByText("We don't know the pincode 999999")).toBeVisible();
    await checkOf(user, '411099');
    expect(await screen.findByText('411099 is not in use any more')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Check delivery' })).toBeVisible();
  });

  it('a failed check says so with its Ref, and tries again after the wait', async () => {
    ask.mockResolvedValueOnce(failure({ requestId: 'req-1', message: 'Try later.' }));
    const { user } = await open();
    await checkOf(user, '411001');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not check 411001');
    expect(alert).toHaveTextContent('Ref: req-1');

    ask.mockResolvedValueOnce(failure({ kind: 'rate-limited', retryAfterSeconds: 40 }));
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /^Try again in \d+ s$/ })).toBeDisabled();

    await checkOf(user, '411001');
    expect(await screen.findByRole('heading', { name: 'We deliver to 411001' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  describe('while a pincode is asked', () => {
    const asks = () => ask.mock.calls.map(([pincode]) => pincode);
    /** Holds every answer until `give` lets that of one pincode come. */
    function hold() {
      const waits = new Map<string, (found: CheckAnswer) => void>();
      ask.mockImplementation((pincode) => new Promise((resolve) => waits.set(pincode, resolve)));
      return async (pincode: string, found = ANSWERS[pincode] ?? failure()) => {
        await act(async () => {
          waits.get(pincode)?.(found);
          await Promise.resolve();
        });
      };
    }
    const field = () => screen.getByRole('textbox', { name: 'Pincode' });

    it('another one can be typed and asked, and the answer of the first is not shown', async () => {
      const give = hold();
      const { user } = await open();
      await user.type(field(), '411001{Enter}');
      await user.clear(field());
      await user.type(field(), '4035');
      await give('411001');
      // The answer came, and what is being typed is still there.
      expect(screen.getByRole('heading', { name: 'We deliver to 411001' })).toBeVisible();
      expect(field()).toHaveValue('4035');

      await user.type(field(), '12{Enter}');
      await user.clear(field());
      await user.type(field(), '416510{Enter}');
      expect(asks()).toEqual(['411001', '403512', '416510']);
      await give('403512');
      expect(screen.queryByRole('heading', { name: /403512/ })).toBeNull();
      await give('416510');
      expect(screen.getByRole('radio', { name: /Goa/ })).toBeVisible();
      expect(field()).toHaveValue('416510');
    });

    it('the same one is not asked twice', async () => {
      const give = hold();
      const { user } = await open();
      await user.type(field(), '411001{Enter}');
      await user.keyboard('{Enter}');
      await user.click(screen.getByRole('button', { name: /Check$/ }));
      expect(asks()).toEqual(['411001']);
      await give('411001');
      expect(field()).toHaveValue('411001');
    });

    it('a failed ask keeps its own pincode in the field', async () => {
      const give = hold();
      const { user } = await open();
      await user.type(field(), '411001{Enter}');
      await give('411001');
      await user.clear(field());
      await user.type(field(), '403512{Enter}');
      await give('403512', failure());
      expect(screen.getByRole('alert')).toHaveTextContent('We could not check 403512');
      expect(field()).toHaveValue('403512');
    });

    it('an error of the field goes with the text it was about', async () => {
      const give = hold();
      const { user } = await open();
      await user.type(field(), '411001{Enter}');
      await give('411001', failure());
      await user.clear(field());
      await user.type(field(), '41{Enter}');
      expect(field()).toHaveAccessibleDescription(/Enter all 6 digits/);
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      await give('411001');
      expect(field()).toHaveValue('411001');
      expect(field()).toBeValid();
      expect(field()).not.toHaveAccessibleDescription(/Enter all 6 digits/);
    });
  });

  it('a day that passed is asked again: by a button here, and by itself when the page opens', async () => {
    ask.mockResolvedValueOnce(answer(known('411001', PUNE), 0));
    const { router, user } = await open();
    await checkOf(user, '411001');
    expect(await screen.findByText('The delivery day may have changed')).toBeVisible();
    // The answer ends at a cut-off or at midnight, and the page does not say which.
    expect(screen.getByText('This answer is from earlier.')).toBeVisible();
    expect(screen.queryByText(/cut-off passed/)).toBeNull();
    expect(screen.queryByText(/^Delivery by/)).toBeNull();
    ask.mockResolvedValueOnce(answer(known('411001', PUNE), 0));
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => {
      expect(ask).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('The delivery day may have changed')).toBeVisible();

    await act(() => router.navigate('/orders'));
    await screen.findByRole('heading', { level: 1, name: 'No orders yet' });
    await act(() => router.navigate('/'));
    expect(await screen.findByText('Delivery by Sat, 26 Dec')).toBeVisible();
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("the header's place opens the same check over any page, a sheet on a phone", async () => {
    for (const isPhone of [false, true]) {
      phone.now = isPhone;
      ask.mockClear();
      const { user, unmount } = await open('/cart');
      await user.click(screen.getByRole('button', { name: 'Check your pincode' }));
      const panel = await screen.findByRole('dialog', { name: 'Where do you want it delivered?' });
      expect(panel.closest('.bottom-0') !== null).toBe(isPhone);
      expect(within(panel).getByRole('textbox', { name: 'Pincode' })).toHaveFocus();
      await checkOf(user, '411001', within(panel));
      expect(
        await within(panel).findByRole('heading', { level: 3, name: 'We deliver to 411001' }),
      ).toBeVisible();
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });

      // Opened again, it has the answer, and no keyboard over it.
      await user.click(screen.getByRole('button', { name: 'Delivery to 411001, Pune' }));
      const again = await screen.findByRole('dialog');
      expect(within(again).getByRole('heading', { level: 3 })).toBeVisible();
      expect(within(again).getByRole('textbox', { name: 'Pincode' })).not.toHaveFocus();
      expect(ask).toHaveBeenCalledOnce();
      unmount();
    }
  });
});
