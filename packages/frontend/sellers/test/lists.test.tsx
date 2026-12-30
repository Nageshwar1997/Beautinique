import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { EXECUTIVE, LEAD, READER, id, queued, stateOf } from './fixtures.ts';
import { apiError, because, card, fails, openSellers } from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

describe('the lists of applications (D-553 rule 5)', () => {
  it('opens on those that wait, with what to look at first, and each opens its page', async () => {
    const app = openSellers({
      sellerCounts: () => ({ toCheck: 2, appeals: 1, states: 3 }),
      sellerQueue: () => ({
        items: [
          queued(1, { days: 4, late: true, marks: ['sameBrand', 'sameGstin'] }),
          queued(2, {
            days: 0,
            relation: 'distributor',
            marks: ['brandHasDistributor', 'relatedParty'],
          }),
        ],
        next: null,
      }),
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sellers' })).toBeInTheDocument();
    const first = await screen.findByRole('link', { name: /^Rose Labs 1/ });
    expect(first).toHaveAttribute('href', `/sellers/${id(1)}`);
    for (const words of [
      'Late',
      'Same brand',
      'Same GSTIN',
      'Rosy 1, its own brand',
      'Sent on 28 Dec 2026, waits for 4 days',
    ]) {
      expect(first).toHaveTextContent(words);
    }
    const second = screen.getByRole('link', { name: /^Rose Labs 2/ });
    for (const words of [
      'Has a distributor',
      'Related party',
      'as its distributor',
      'waits for less than a day',
    ]) {
      expect(second).toHaveTextContent(words);
    }
    expect(second).not.toHaveTextContent('Late');
    const tabs = within(screen.getByRole('navigation', { name: 'Sellers' }));
    expect(tabs.getAllByRole('link').map((tab) => tab.textContent)).toEqual([
      'To check 2 waiting',
      'Appeals 1 waiting',
      'Sent back',
      'Approved',
      'New states 3 waiting',
    ]);
    expect(app.fake.inputs('sellerQueue')).toEqual([{ query: { queue: 'toCheck' } }]);
  });

  it('a tab is in the address, and an answered one says when and waits for nothing', async () => {
    const app = openSellers();
    await screen.findByRole('link', { name: /^Rose Labs 1/ });
    app.fake.reply('sellerQueue', () => ({
      items: [queued(3, { days: null, at: '2026-12-29T05:30:00.000Z' })],
      next: null,
    }));
    await app.user.click(screen.getByRole('link', { name: 'Sent back' }));
    const row = await screen.findByRole('link', { name: /^Rose Labs 3/ });
    expect(row).toHaveTextContent('Sent back on 29 Dec 2026');
    expect(row).not.toHaveTextContent('waits');
    expect(app.where()).toBe('/sellers?view=sentBack');
    expect(app.fake.inputs('sellerQueue').at(-1)).toEqual({ query: { queue: 'sentBack' } });
    await app.user.click(screen.getByRole('link', { name: 'Approved' }));
    expect(await screen.findByRole('link', { name: /^Rose Labs 3/ })).toHaveTextContent(
      'Approved on 29 Dec 2026',
    );
    app.fake.reply('sellerQueue', () => ({ items: [], next: null }));
    await app.user.click(screen.getByRole('link', { name: 'Appeals' }));
    expect(await screen.findByText('No appeal waits.')).toBeInTheDocument();
  });

  it('"Load more" brings the next page, and one that fails is asked for alone', async () => {
    const app = openSellers({
      sellerQueue: ({ query }: { query: { cursor?: string } }) =>
        query.cursor === undefined
          ? { items: [queued(1)], next: `1.${id(1)}` }
          : Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.')),
    });
    await app.user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('The next applications did not load')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Rose Labs 1/ })).toBeInTheDocument();
    app.fake.reply('sellerQueue', () => ({ items: [queued(2)], next: null }));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /^Rose Labs 2/ })).toBeInTheDocument();
    expect(app.fake.inputs('sellerQueue').at(-1)).toEqual({
      query: { queue: 'toCheck', cursor: `1.${id(1)}` },
    });
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('says that a list did not load, and reads all again with "Refresh"', async () => {
    const app = openSellers({
      sellerQueue: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.')),
    });
    expect(await screen.findByText('The applications did not load')).toBeInTheDocument();
    app.fake.reply('sellerQueue', () => ({ items: [], next: null }));
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('No application waits.')).toBeInTheDocument();
    await waitFor(() => {
      expect(app.fake.inputs('sellerCounts').length).toBeGreaterThan(1);
    });
  });

  it('the menu counts what the person can answer: a Lead’s appeals too, and nothing for a reader', async () => {
    const counts = () => ({ toCheck: 2, appeals: 1, states: 3 });
    const nameFor = async (permissions: readonly string[], answers = true) => {
      openSellers({ sellerCounts: counts }, { permissions, answers });
      await screen.findByText('Appeals');
      const nav = within(screen.getByRole('navigation', { name: 'Main' }));
      await waitFor(() => {
        expect(screen.getAllByText('waiting')).not.toHaveLength(0);
      });
      const name = nav.getByRole('link').textContent;
      document.body.replaceChildren();
      return name;
    };
    expect(await nameFor(EXECUTIVE)).toBe('Sellers 5 to answer');
    expect(await nameFor(LEAD)).toBe('Sellers 6 to answer');
    expect((await nameFor(READER, false)).trim()).toBe('Sellers');
  });
});

describe('the new states (D-553 rule 10)', () => {
  const PATH = '/sellers?view=states';
  const queue = (...items: ReturnType<typeof stateOf>[]) => ({ items, next: null });

  it('shows the GSTIN with its certificate, and approves it after a question', async () => {
    const app = openSellers(
      {
        storeStateQueue: () =>
          queue(stateOf(1, { relatedParty: true, platformEquityPercent: 40, late: true })),
        storeStateApprove: () => ({ requestId: id(1), status: 'approved', version: 4 }),
      },
      { path: PATH },
    );
    const state = await card('Rose Labs 1, Gujarat');
    for (const words of [
      '24DUMMY1234A1Z5',
      'Yes, 40% is owned by its group',
      'Related party',
      'Late',
    ]) {
      expect(state.getByText(words)).toBeInTheDocument();
    }
    app.fake.reply('storeStateQueue', () => queue());
    await app.user.click(state.getByRole('button', { name: 'Approve Rose Labs 1, Gujarat' }));
    const dialog = within(
      await screen.findByRole('alertdialog', { name: 'Add Gujarat to Rose Labs 1?' }),
    );
    expect(app.fake.inputs('storeStateApprove')).toEqual([]);
    await app.user.click(dialog.getByRole('button', { name: 'Approve' }));
    expect(await screen.findAllByText('Gujarat is added to Rose Labs 1')).not.toHaveLength(0);
    expect(app.fake.inputs('storeStateApprove')).toEqual([
      { params: { requestId: id(1) }, body: { version: 3 } },
    ]);
    expect(await screen.findByText('No new state waits.')).toBeInTheDocument();
  });

  it('sends one back with a reason, and "See the note" needs the note', async () => {
    const app = openSellers(
      {
        storeStateQueue: () => queue(stateOf(1)),
        storeStateReject: () => ({ requestId: id(1), status: 'rejected', version: 4 }),
      },
      { path: PATH },
    );
    const state = await card('Rose Labs 1, Gujarat');
    await app.user.click(state.getByRole('button', { name: /^Send it back/ }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Send Gujarat back?' }));
    await app.user.click(dialog.getByRole('button', { name: 'Send it back' }));
    expect(await dialog.findByText('Choose what is wrong.')).toBeInTheDocument();
    await because(app, dialog, 'See the note.');
    await app.user.click(dialog.getByRole('button', { name: 'Send it back' }));
    expect(await dialog.findByText('Write what is wrong.')).toBeInTheDocument();
    expect(app.fake.inputs('storeStateReject')).toEqual([]);
    await app.user.type(
      dialog.getByRole('textbox', { name: /Note to the seller/ }),
      'Page 2{Enter}is missing. ',
    );
    await app.user.click(dialog.getByRole('button', { name: 'Send it back' }));
    expect(await screen.findAllByText('Gujarat is sent back')).not.toHaveLength(0);
    expect(app.fake.inputs('storeStateReject')).toEqual([
      {
        params: { requestId: id(1) },
        body: { version: 3, reason: 'other', note: 'Page 2 is missing.' },
      },
    ]);
  });

  it('one that somebody else answered first says so, and is read again', async () => {
    const app = openSellers(
      {
        storeStateQueue: () => queue(stateOf(1)),
        storeStateApprove: fails(
          apiError(409, 'CATALOG_STORE_STATE_NOT_SENT', 'It is answered already.'),
        ),
      },
      { path: PATH },
    );
    const state = await card('Rose Labs 1, Gujarat');
    await app.user.click(state.getByRole('button', { name: /^Approve/ }));
    const dialog = within(await screen.findByRole('alertdialog'));
    await app.user.click(dialog.getByRole('button', { name: 'Approve' }));
    expect(await state.findByText('It is answered already.')).toBeInTheDocument();
    expect(state.getByText('Ref req_test_1')).toBeInTheDocument();
    expect(app.fake.inputs('storeStateQueue').length).toBeGreaterThan(1);
  });

  it('who has a seller themself, and who only reads, have no buttons', async () => {
    openSellers(
      { storeStateQueue: () => queue(stateOf(1, { stop: 'relatedToSeller' })) },
      { path: PATH },
    );
    const stopped = await card('Rose Labs 1, Gujarat');
    expect(stopped.getByText('You cannot answer sellers')).toBeInTheDocument();
    expect(stopped.queryByRole('button', { name: /Approve|Send/ })).not.toBeInTheDocument();
    document.body.replaceChildren();
    openSellers(
      { storeStateQueue: () => queue(stateOf(1)) },
      { path: PATH, permissions: READER, answers: false },
    );
    expect((await card('Rose Labs 1, Gujarat')).queryByRole('button')).not.toBeInTheDocument();
  });
});
