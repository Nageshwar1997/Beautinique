import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { BoxList, InboxRow, useInboxClient } from '../src/index.ts';
import { renderUi } from '@beautinique/frontend-test-utils';
import { alertOf, id, shortOf } from './fixtures.ts';
import { busy, fails, openInbox } from './harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const RIGHT = '2026-12-28T09:00:00.000Z';

describe('a person’s own inbox (D-549)', () => {
  it('a row opens what happened with the page of its place, and is read from then on', async () => {
    let unread = 1;
    const app = openInbox({
      inbox: () => ({
        items: [
          shortOf(1, { read: unread === 0 }),
          shortOf(2, {
            title: 'Pune warehouse is short of staff',
            read: true,
            place: { level: 'district', code: 490, resolvedAt: RIGHT },
          }),
        ],
        next: null,
      }),
      inboxUnread: () => ({ unread }),
      inboxRead: () => {
        unread = 0;
        return undefined;
      },
    });
    const row = await screen.findByRole('button', { name: /Haveli hub is short of staff/ });
    expect(row).toHaveTextContent('(unread)');
    // When it came, in India's time, and no word of an alert.
    expect(row).toHaveTextContent('28 Dec 2026');
    expect(row).not.toHaveTextContent(/Severity|last|Resolved/);
    const right = screen.getByRole('button', { name: /Pune warehouse/ });
    expect(right).toHaveTextContent('Resolved');
    expect(right).not.toHaveTextContent('(unread)');
    expect(await screen.findByRole('button', { name: 'Inbox, 1 unread' })).toBeInTheDocument();

    await app.user.click(row);
    const sheet = within(
      await screen.findByRole('dialog', { name: 'Haveli hub is short of staff' }),
    );
    expect(sheet.getByText(/^Hub Manager 0\/1, Delivery Partner 1\/2\./)).toBeInTheDocument();
    expect(sheet.getByText('When')).toBeInTheDocument();
    expect(sheet.getByText('Not yet')).toBeInTheDocument();
    expect(sheet.queryByText('How often')).not.toBeInTheDocument();
    expect(sheet.getByRole('link', { name: 'Open the sub-district' })).toHaveAttribute(
      'href',
      '/sub-districts/4185',
    );
    await waitFor(() => {
      expect(app.fake.inputs('inboxRead')).toEqual([{ params: { id: id(1) } }]);
    });
    await app.user.click(sheet.getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('button', { name: 'Inbox' })).toBeInTheDocument();

    // One put right says when; read already, it is not marked again.
    await app.user.click(screen.getByRole('button', { name: /Pune warehouse/ }));
    const other = within(await screen.findByRole('dialog', { name: /Pune warehouse/ }));
    expect(other.queryByText('Not yet')).not.toBeInTheDocument();
    expect(app.fake.inputs('inboxRead')).toHaveLength(1);
    await app.user.click(other.getByRole('link', { name: 'Open the district' }));
    await waitFor(() => {
      expect(app.where()).toBe('/districts/490');
    });
  });

  it('says when nothing came yet, and when it could not be read', async () => {
    openInbox({ inbox: () => ({ items: [], next: null }), inboxUnread: () => ({ unread: 0 }) });
    expect(await screen.findByText('Nothing here yet.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
  });

  it('a read that failed is said, and "Try again" asks once more', async () => {
    let asked = 0;
    const app = openInbox({
      inbox: () => {
        asked += 1;
        if (asked === 1) throw busy;
        return { items: [shortOf(1)], next: null };
      },
    });
    expect(await screen.findByText('Your inbox did not load')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /Haveli hub/ })).toBeInTheDocument();
  });

  it('"Load more" asks for the next page, the keyboard goes on there, and a failed one is said at its button', async () => {
    let failing = true;
    const app = openInbox({
      inbox: ({ query }: { query?: { cursor?: string } }) => {
        if (query?.cursor === undefined) return { items: [shortOf(1)], next: id(1) };
        if (failing) throw busy;
        return { items: [shortOf(2, { title: 'Mulshi hub is short of staff' })], next: null };
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('The next notifications did not load')).toBeInTheDocument();
    failing = false;
    await app.user.click(screen.getByRole('button', { name: 'Load more' }));
    const next = await screen.findByRole('button', { name: /Mulshi hub/ });
    await waitFor(() => {
      expect(next).toHaveFocus();
    });
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    // SR-094: read again behind the page, it is not the person's own act.
    await app.readAgain('inbox');
    await waitFor(() => {
      expect(app.fake.inBackground('inbox').slice(-2)).toEqual([true, true]);
    });
  });
});

describe('the bell (D-508 rule 4, D-549 rule 4)', () => {
  it('opens the Inbox, and shows and says a count past 99 as "99+"', async () => {
    const app = openInbox({ inboxUnread: () => ({ unread: 120 }) });
    const bell = await screen.findByRole('button', { name: 'Inbox, 99+ unread' });
    expect(bell).toHaveTextContent('99+');
    await app.user.click(bell);
    expect(app.where()).toBe('/inbox');
  });

  it('asks every minute, and what came shows on the open page and its open detail', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let items = [shortOf(1)];
      const app = openInbox({
        inbox: () => ({ items, next: null }),
        inboxUnread: () => ({ unread: items.length }),
        inboxRead: () => new Promise(() => undefined),
      });
      await app.user.click(await screen.findByRole('button', { name: /Haveli hub/ }));
      const sheet = within(await screen.findByRole('dialog'));
      expect(sheet.getByText('Not yet')).toBeInTheDocument();
      const asked = app.fake.inputs('inboxUnread').length;
      const read = app.fake.inputs('inbox').length;

      // The same count: the list is not read again.
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(app.fake.inputs('inboxUnread').length).toBe(asked + 1);
      expect(app.fake.inputs('inbox').length).toBe(read);

      items = [
        shortOf(2, { title: 'Mulshi hub is short of staff' }),
        shortOf(1, { place: { level: 'subDistrict', code: 4185, resolvedAt: RIGHT } }),
      ];
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(app.fake.inputs('inbox').length).toBe(read + 1);
      await waitFor(() => {
        expect(sheet.queryByText('Not yet')).not.toBeInTheDocument();
      });
      expect(screen.getByText('Mulshi hub is short of staff')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('what came while the person was on another page is there as they come back', async () => {
    let items = [shortOf(1, { read: true })];
    const app = openInbox({
      inbox: () => ({ items, next: null }),
      inboxUnread: () => ({ unread: items.length - 1 }),
    });
    await app.user.click(await screen.findByRole('button', { name: /Haveli hub/ }));
    await app.user.click(await screen.findByRole('link', { name: 'Open the sub-district' }));
    expect(await screen.findByRole('heading', { name: 'A place' })).toBeInTheDocument();
    items = [shortOf(2, { title: 'Mulshi hub is short of staff' }), ...items];
    await app.user.click(await screen.findByRole('button', { name: /^Inbox/ }));
    expect(
      await screen.findByRole('button', { name: /Mulshi hub is short of staff/ }),
    ).toBeInTheDocument();
  });

  it('is not there for whoever has no inbox, and nothing is asked for them', async () => {
    const app = openInbox({}, { permissions: [], page: () => <h1>Home</h1> });
    expect(await screen.findByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Inbox/ })).not.toBeInTheDocument();
    expect(app.fake.inputs('inboxUnread')).toEqual([]);
  });

  it('a count that could not be read leaves the bell without one', async () => {
    openInbox({ inboxUnread: fails(busy) });
    expect(await screen.findByRole('button', { name: 'Inbox' })).toBeInTheDocument();
  });
});

describe('an alert box (D-508)', () => {
  const box = (open?: boolean) => ({
    page: (ops: Parameters<typeof BoxList>[0]['routes']) => (
      <BoxList
        routes={ops}
        name="the Ops box"
        rows="alerts"
        empty="No open alerts."
        {...(open === undefined ? {} : { open })}
      />
    ),
  });

  it('a row says how grave it is, how often and when last; its detail has the first time too', async () => {
    const app = openInbox(
      { ops: () => ({ items: [alertOf(1, { severity: 1, count: 1234 })], next: null }) },
      box(),
    );
    const row = await screen.findByRole('button', { name: /Alert 1/ });
    expect(row).toHaveTextContent('Severity 1');
    expect(row).toHaveTextContent('1,234 times, last 14 Dec 2026');
    expect(app.fake.inputs('ops')).toEqual([{ query: {} }]);
    await app.user.click(row);
    const sheet = within(await screen.findByRole('dialog', { name: 'Alert 1' }));
    for (const term of ['First', 'Last', 'How often', 'Put right'])
      expect(sheet.getByText(term)).toBeInTheDocument();
    expect(sheet.queryByRole('link')).not.toBeInTheDocument();
  });

  it('opens an item of the last release’s server, whose items had no place yet', async () => {
    const older = Object.fromEntries(Object.entries(alertOf(1)).filter(([key]) => key !== 'place'));
    const app = openInbox({ ops: () => ({ items: [older], next: null }) }, box());
    await app.user.click(await screen.findByRole('button', { name: /Alert 1/ }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Alert 1' }));
    expect(sheet.getByText('Not yet')).toBeInTheDocument();
    expect(sheet.queryByRole('link')).not.toBeInTheDocument();
  });

  it('asks for the open ones alone, and says when there is none', async () => {
    const app = openInbox({ ops: () => ({ items: [], next: null }) }, box(true));
    expect(await screen.findByText('No open alerts.')).toBeInTheDocument();
    expect(app.fake.inputs('ops')).toEqual([{ query: { state: 'open' } }]);
  });

  it('an open alert that is put right while its detail is open says so, with what was last known', async () => {
    const three = alertOf(3);
    let page: { items: ReturnType<typeof alertOf>[]; next: string | null } = {
      items: [three, alertOf(1)],
      next: null,
    };
    const app = openInbox({ ops: () => page, opsRead: () => undefined }, box(true));
    await app.user.click(await screen.findByRole('button', { name: /Alert 3/ }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Alert 3' }));
    expect(sheet.getByText('Not yet')).toBeInTheDocument();
    // It came again.
    page = { items: [alertOf(3, { count: 5 }), alertOf(1)], next: null };
    await app.readAgain('ops');
    expect(await sheet.findByText('5 times')).toBeInTheDocument();
    // Newer ones pushed it off the page that is loaded: nothing is known of it.
    page = { items: [alertOf(5), alertOf(4)], next: id(4) };
    await app.readAgain('ops');
    expect(await screen.findByText('Alert 5')).toBeInTheDocument();
    expect(sheet.getByText('Not yet')).toBeInTheDocument();
    // Gone from between two that are there.
    page = { items: [alertOf(4), alertOf(1)], next: null };
    await app.readAgain('ops');
    expect(await sheet.findByText('Since you opened it')).toBeInTheDocument();
    expect(sheet.getByText('5 times')).toBeInTheDocument();
  });

  it('a row without a detail is plain text, with its box where a list has more than one', () => {
    renderUi(
      <ul>
        <InboxRow item={alertOf(1)} index={0} box="Security" />
      </ul>,
    );
    expect(screen.getByRole('listitem')).toHaveTextContent('Security');
    expect(screen.getByRole('listitem')).toHaveTextContent('Once, last');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

it('works only inside its provider', () => {
  function Outside() {
    useInboxClient();
    return null;
  }
  expect(() => renderUi(<Outside />)).toThrow('only inside InboxProvider');
});
