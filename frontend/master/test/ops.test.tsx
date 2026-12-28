import { gatewayPermissions, notifyPermissions } from '@beautinique/shared-contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  NOW,
  OWNER_PERMISSIONS,
  apiError,
  fails,
  openMaster,
  type Reply,
  type RouteName,
} from './utils/harness.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const EVENT_ID = 'a'.repeat(24);
const busy = apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.');
/** No answer came: the change may have been made all the same. */
const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');

const deadLetter = {
  eventId: EVENT_ID,
  subscriber: 'audit',
  producer: 'identity',
  type: 'identity.staff.invited',
  error: { type: 'MongoServerError', code: '11000' },
  attempts: 5,
  failedAt: '2026-12-14T05:00:00.000Z',
};

const STATUS = {
  at: NOW,
  records: {
    state: 'answered',
    wakes: [
      {
        bootedAt: '2026-12-14T06:00:00.000Z',
        sweptAt: '2026-12-14T06:01:00.000Z',
        version: 'abc1234',
      },
      { bootedAt: '2026-12-13T20:00:00.000Z', sweptAt: null, version: 'abc1234' },
    ],
    backup: { day: '2026-12-01', note: 'Atlas snapshot', recordedAt: '2026-12-01T10:00:00.000Z' },
  },
  services: [
    {
      service: 'audit',
      state: 'answered',
      ops: {
        lastSweepAt: '2026-12-14T06:29:00.000Z',
        dailyJobs: [
          { kind: 'audit.day.close', lastDoneDay: '2026-12-11', state: 'failed' },
          { kind: 'audit.day.anchor', lastDoneDay: null, state: 'not_started' },
        ],
        deadLetters: { open: 0, items: [] },
        failedTimers: [{ kind: 'audit.day.close', ref: '2026-12-12', attempts: 5, dueAt: NOW }],
      },
    },
    {
      service: 'identity',
      state: 'answered',
      ops: {
        lastSweepAt: null,
        dailyJobs: [
          { kind: 'identity.session.sweep', lastDoneDay: '2026-12-13', state: 'running' },
        ],
        deadLetters: { open: 1, items: [deadLetter] },
        failedTimers: [],
      },
    },
    { service: 'media', state: 'not_answering' },
  ],
};

const openAlert = {
  id: 'b'.repeat(24),
  title: 'The audit day did not close',
  body: 'audit.day.close failed for 2026-12-12.',
  createdAt: '2026-12-13T19:00:00.000Z',
  read: false,
  alert: { severity: 1, count: 3, lastAt: '2026-12-14T05:00:00.000Z', resolvedAt: null },
  place: null,
};

// NOW is 14 Dec 2026 IST: the card's days are the 13th back to the 7th (D-526).
const fine = { logsSummary: true, auditSummary: true, devices: 2, pushed: 2 };
const DAYS = {
  days: [
    { day: '2026-12-13', ...fine },
    { day: '2026-12-12', ...fine, logsSummary: false },
    { day: '2026-12-11', ...fine, auditSummary: false },
    { day: '2026-12-10', ...fine, pushed: 1 },
    { day: '2026-12-09', ...fine },
    { day: '2026-12-08', ...fine },
    { day: '2026-12-07', ...fine, devices: 0, pushed: 0 },
  ],
};

function openOps(
  replies: Partial<Record<RouteName, Reply>> = {},
  permissions: readonly string[] = OWNER_PERMISSIONS,
) {
  return openMaster({
    permissions,
    replies: {
      opsStatus: () => Promise.resolve(STATUS),
      opsInbox: () => Promise.resolve({ items: [openAlert], next: null }),
      securityInbox: () => Promise.resolve({ items: [], next: null }),
      alertDays: () => Promise.resolve(DAYS),
      ...replies,
    },
  });
}

/** An open alert: `minute` says how new it is. */
const alertOf = (title: string, severity: 1 | 2, minute: number) => ({
  ...openAlert,
  id: `alert-${title}`,
  title,
  createdAt: `2026-12-14T05:${String(minute).padStart(2, '0')}:00.000Z`,
  alert: { ...openAlert.alert, severity },
});
const boxOf = (items: unknown[], next: string | null = null) => ({
  reply: () => Promise.resolve({ items, next }),
});

/** The card of the open alerts, and its rows' titles in order. */
async function alertsCard() {
  const card = within(await screen.findByRole('region', { name: 'Open alerts' }));
  return {
    card,
    titles: () =>
      card.queryAllByRole('listitem').map((row) => /alert [A-Z]\d*/.exec(row.textContent)?.[0]),
  };
}

describe('the open alerts of the Ops page: both boxes (D-508 rule 4)', () => {
  it('puts the boxes together, the gravest first and then the newest, five at most', async () => {
    const app = openOps({
      // The newest first, as the server gives them: the grave one is the last of the page.
      opsInbox: boxOf([
        alertOf('alert A5', 2, 55),
        alertOf('alert A4', 2, 54),
        alertOf('alert A3', 2, 53),
        alertOf('alert A2', 2, 40),
        alertOf('alert A1', 1, 10),
      ]).reply,
      securityInbox: boxOf([alertOf('alert B2', 2, 50), alertOf('alert B1', 1, 20)]).reply,
    });
    const { card, titles } = await alertsCard();
    await waitFor(() => {
      expect(titles()).toEqual(['alert B1', 'alert A1', 'alert A5', 'alert A4', 'alert A3']);
    });
    expect(card.getByText('And 2 more in the Inbox.')).toBeInTheDocument();
    // Each row says its box, and the link goes to the first one's.
    const [first, second] = card.getAllByRole('listitem').map((row) => within(row));
    expect(first?.getByText('Security')).toBeInTheDocument();
    expect(second?.getByText('Ops')).toBeInTheDocument();
    expect(card.getByRole('link', { name: 'Open the Inbox' })).toHaveAttribute(
      'href',
      '/inbox?box=security&state=open',
    );
    const whole = [{ query: { state: 'open', limit: 50 } }];
    expect(app.fake.inputs('opsInbox')).toEqual(whole);
    expect(app.fake.inputs('securityInbox')).toEqual(whole);
  });

  it('says "or more" when a box has more open alerts than one page of it', async () => {
    openOps({
      opsInbox: boxOf(
        [1, 2, 3, 4, 5, 6].map((n) => alertOf(`alert A${String(n)}`, 2, n)),
        'the next page',
      ).reply,
    });
    const { card } = await alertsCard();
    expect(await card.findByText('And 1 or more in the Inbox.')).toBeInTheDocument();
  });

  it('is all clear only when both boxes are read and empty', async () => {
    const app = openOps({ opsInbox: boxOf([]).reply });
    const { card, titles } = await alertsCard();
    expect(await card.findByText('No open alerts. Everything is put right.')).toBeInTheDocument();
    app.fake.reply('securityInbox', boxOf([alertOf('alert B1', 1, 20)]).reply);
    await app.readAgain('securityInbox');
    await waitFor(() => {
      expect(titles()).toEqual(['alert B1']);
    });
    expect(card.queryByText(/No open alerts/)).not.toBeInTheDocument();
  });

  it('a box that did not load says so, with the rows of the other and no all-clear', async () => {
    const app = openOps({ opsInbox: boxOf([]).reply, securityInbox: fails(busy) });
    const { card, titles } = await alertsCard();
    expect(
      await card.findByText('The open alerts of the Security box did not load'),
    ).toBeInTheDocument();
    expect(card.queryByText(/No open alerts/)).not.toBeInTheDocument();
    app.fake.reply(
      'opsInbox',
      boxOf([1, 2, 3, 4, 5, 6].map((n) => alertOf(`alert A${String(n)}`, 2, n))).reply,
    );
    await app.readAgain('opsInbox');
    await waitFor(() => {
      expect(titles()).toHaveLength(5);
    });
    // How many there are in all is not known without the other box.
    expect(card.getByText('And 1 or more in the Inbox.')).toBeInTheDocument();
    expect(card.getByText('The open alerts of the Security box did not load')).toBeInTheDocument();
  });

  it('without the Security box it is not asked for, and the all-clear is of the Ops box alone', async () => {
    const app = openOps(
      { opsInbox: boxOf([]).reply },
      OWNER_PERMISSIONS.filter((name) => name !== notifyPermissions.securityInboxRead.name),
    );
    const { card } = await alertsCard();
    expect(await card.findByText('No open alerts in the Ops box.')).toBeInTheDocument();
    app.fake.reply('opsInbox', boxOf([alertOf('alert A1', 1, 10)]).reply);
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await card.findByText('alert A1')).toBeInTheDocument();
    expect(card.queryByText('Ops')).not.toBeInTheDocument();
    expect(app.fake.inputs('securityInbox')).toEqual([]);
    expect(app.fake.inputs('securityUnread')).toEqual([]);
  });
});

/** Every read the page shows, and the bell's counts above it. */
const READS = [
  'opsStatus',
  'opsInbox',
  'securityInbox',
  'opsUnread',
  'securityUnread',
  'alertDays',
] as const;

describe('the Ops page read again: all of it, so nothing is older than "As of" (D-508)', () => {
  const counts = (app: ReturnType<typeof openOps>) =>
    READS.map((name) => app.fake.inputs(name).length);

  it('"Refresh" shows an alert that came meanwhile', async () => {
    const app = openOps({ opsInbox: boxOf([]).reply });
    const { card } = await alertsCard();
    expect(await card.findByText(/Everything is put right/)).toBeInTheDocument();
    app.fake.reply('opsInbox', boxOf([alertOf('alert A1', 1, 10)]).reply);
    const before = counts(app);
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await card.findByText('alert A1')).toBeInTheDocument();
    expect(counts(app)).toEqual(before.map((count) => count + 1));
  });

  it('a retry and a written backup day do the same', async () => {
    const app = openOps({
      retryDeadLetter: () => Promise.resolve(undefined),
      recordBackup: () => Promise.resolve(undefined),
    });
    const identity = await screen.findByRole('region', { name: 'Identity' });
    await screen.findByText('The audit day did not close');
    const before = counts(app);
    await app.user.click(within(identity).getByRole('button', { name: 'Retry' }));
    const dialog = await screen.findByRole('alertdialog');
    await app.user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(counts(app)).toEqual(before.map((count) => count + 1));
    });
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    await app.user.click(screen.getByRole('button', { name: 'Save the backup day' }));
    await waitFor(() => {
      expect(counts(app)).toEqual(before.map((count) => count + 2));
    });
  });

  it("the bell's own read each minute does not make the button wait", async () => {
    const app = openOps();
    expect(await screen.findByText('The audit day did not close')).toBeInTheDocument();
    const refresh = screen.getByRole('button', { name: 'Refresh' });
    await waitFor(() => {
      expect(refresh).not.toHaveAttribute('data-pending');
    });
    const held = Promise.withResolvers<{ unread: number }>();
    app.fake.reply('opsUnread', () => held.promise);
    const read = app.readAgain('opsUnread');
    await waitFor(() => {
      expect(app.fake.inputs('opsUnread')).toHaveLength(2);
    });
    expect(refresh).not.toHaveAttribute('data-pending');
    held.resolve({ unread: 0 });
    await read;
  });
});

describe('the Ops page (D-508)', () => {
  it("AC-MASTER-5: is the first page: the open alerts, the wakes, the backup and each service's part", async () => {
    const app = openOps();
    expect(await screen.findByRole('heading', { level: 1, name: 'Ops' })).toBeInTheDocument();
    expect(screen.getByText('owner@example.com')).toBeInTheDocument();
    expect(await screen.findByText('The audit day did not close')).toBeInTheDocument();
    expect(app.fake.inputs('opsInbox')).toEqual([{ query: { state: 'open', limit: 50 } }]);
    expect(screen.getByText('Severity 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the Inbox' })).toHaveAttribute(
      'href',
      '/inbox?box=ops&state=open',
    );

    const wakes = screen.getByRole('region', { name: 'Wakes of the last 24 hours' });
    expect(within(wakes).getAllByRole('listitem')).toHaveLength(2);
    expect(within(wakes).getByText('First pass not done')).toBeInTheDocument();

    const backup = screen.getByRole('region', { name: 'Last backup' });
    expect(within(backup).getByText('1 Dec 2026', { selector: 'span' })).toHaveClass('text-error');
    expect(within(backup).getByText('13 days ago: more than 8')).toBeInTheDocument();
    // A note can be one long link: it breaks, so nothing of the card is cut off.
    expect(within(backup).getByText(/Atlas snapshot/)).toHaveClass('wrap-anywhere');

    const audit = screen.getByRole('region', { name: 'Audit' });
    expect(within(audit).getByText('Stopped at a failed day')).toBeInTheDocument();
    expect(within(audit).getByText('Not started')).toBeInTheDocument();
    expect(within(audit).getByText('1 stuck')).toBeInTheDocument();
    const identity = screen.getByRole('region', { name: 'Identity' });
    expect(within(identity).getByText('None yet in this wake')).toBeInTheDocument();
    expect(within(identity).getByText(/MongoServerError \(11000\), 5 tries/)).toBeInTheDocument();
    const media = screen.getByRole('region', { name: 'Media' });
    expect(within(media).getByText('Not answering')).toBeInTheDocument();
  });

  it('the last 7 days (D-526): a quiet day is red and says what was missing', async () => {
    const app = openOps();
    const card = await screen.findByRole('region', { name: 'Last 7 days' });
    expect(await within(card).findByText('3 quiet days')).toBeInTheDocument();
    expect(app.fake.inputs('alertDays')).toHaveLength(1);
    const rows = within(card).getAllByRole('listitem');
    expect(rows.map((row) => row.className.includes('bg-error-subtle'))).toEqual([
      false,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    const [first, second, third, fourth, , , last] = rows.map((row) => within(row));
    expect(first?.getByText('13 Dec 2026')).toBeInTheDocument();
    expect(first?.getByText('Logs summary')).toBeInTheDocument();
    expect(first?.getByText('Audit summary')).toBeInTheDocument();
    expect(first?.getByText('Test push 2 of 2')).toBeInTheDocument();
    expect(second?.getByText('No logs summary')).toBeInTheDocument();
    expect(third?.getByText('No audit summary')).toBeInTheDocument();
    expect(fourth?.getByText('Test push 1 of 2')).toBeInTheDocument();
    expect(last?.getByText('No alert device')).toBeInTheDocument();
  });

  it('the last 7 days: no audit summary without the security box, and green when every day is there', async () => {
    const days = {
      days: DAYS.days.map((one) => ({
        ...one,
        logsSummary: true,
        auditSummary: null,
        devices: 1,
        pushed: 1,
      })),
    };
    openOps({ alertDays: () => Promise.resolve(days) });
    const card = await screen.findByRole('region', { name: 'Last 7 days' });
    expect(await within(card).findByText('Every day there')).toBeInTheDocument();
    expect(within(card).queryByText(/Audit summary/)).not.toBeInTheDocument();
    expect(within(card).getAllByText('Test push 1 of 1')).toHaveLength(7);
  });

  it('the last 7 days that did not load say so, and leave the rest of the page', async () => {
    openOps({
      alertDays: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.')),
    });
    const card = await screen.findByRole('region', { name: 'Last 7 days' });
    expect(await within(card).findByText('The server is busy.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Last backup' })).toBeInTheDocument();
  });

  it('keeps the page and the typed backup note when reading again fails', async () => {
    const app = openOps();
    const backup = await screen.findByRole('region', { name: 'Last backup' });
    const note = within(backup).getByRole('textbox', { name: /Note/ });
    await app.user.type(note, 'Atlas snapshot');
    app.fake.reply('opsStatus', fails(busy));
    await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('The ops page did not load again')).toBeInTheDocument();
    expect(
      screen.getByText('What you see is from before. The server is busy.'),
    ).toBeInTheDocument();
    expect(note).toBeInTheDocument();
    expect(note).toHaveValue('Atlas snapshot');
    expect(screen.getByRole('region', { name: 'Identity' })).toBeInTheDocument();
    app.fake.reply('opsStatus', () => Promise.resolve(STATUS));
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.queryByText('The ops page did not load again')).toBeNull();
    });
    expect(note).toHaveValue('Atlas snapshot');
  });

  it('keeps the open alerts and the last 7 days when reading them again fails', async () => {
    const app = openOps();
    const alerts = within(await screen.findByRole('region', { name: 'Open alerts' }));
    const days = within(screen.getByRole('region', { name: 'Last 7 days' }));
    expect(await alerts.findByText('The audit day did not close')).toBeInTheDocument();
    expect(await days.findByText('No logs summary')).toBeInTheDocument();
    app.fake.reply('opsInbox', fails(busy));
    app.fake.reply('alertDays', fails(busy));
    await app.readAgain('opsInbox');
    await app.readAgain('alertDays');
    expect(
      await alerts.findByText('The open alerts of the Ops box did not load again'),
    ).toBeInTheDocument();
    expect(alerts.getByText('The audit day did not close')).toBeInTheDocument();
    expect(await days.findByText('The last 7 days did not load again')).toBeInTheDocument();
    expect(days.getByText('No logs summary')).toBeInTheDocument();
    app.fake.reply('opsInbox', () => Promise.resolve({ items: [], next: null }));
    await app.user.click(alerts.getByRole('button', { name: 'Try again' }));
    expect(await alerts.findByText(/No open alerts/)).toBeInTheDocument();
    app.fake.reply('alertDays', () => Promise.resolve(DAYS));
    await app.user.click(days.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(days.queryByText('The last 7 days did not load again')).toBeNull();
    });
  });

  it('AC-MASTER-5: a dead letter is tried again only after its ConfirmDialog, and the page asks again', async () => {
    const app = openOps({ retryDeadLetter: () => Promise.resolve(undefined) });
    const identity = await screen.findByRole('region', { name: 'Identity' });
    await app.user.click(within(identity).getByRole('button', { name: 'Retry' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Retry identity.staff.invited for Audit?',
    });
    expect(within(dialog).getByText(/written to the audit trail/)).toBeInTheDocument();
    expect(app.fake.inputs('retryDeadLetter')).toEqual([]);

    await app.user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(app.fake.inputs('retryDeadLetter')).toEqual([
        { body: { producer: 'identity', eventId: EVENT_ID, subscriber: 'audit' } },
      ]);
    });
    expect(await screen.findAllByText('Sent to try again')).not.toHaveLength(0);
    await waitFor(() => {
      expect(app.fake.inputs('opsStatus')).toHaveLength(2);
    });
  });

  it("a failed timer goes back to its own service; a retry that finds nothing says the server's words", async () => {
    const app = openOps({
      retryFailedTimer: fails(
        apiError(409, 'GATEWAY_NOTHING_TO_RETRY', 'There is nothing to retry: it was dealt with.'),
      ),
    });
    const audit = await screen.findByRole('region', { name: 'Audit' });
    await app.user.click(within(audit).getByRole('button', { name: 'Retry' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Retry audit.day.close of 2026-12-12?',
    });
    await app.user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(app.fake.inputs('retryFailedTimer')).toEqual([
        { body: { service: 'audit', kind: 'audit.day.close', ref: '2026-12-12' } },
      ]);
    });
    expect(
      await screen.findAllByText('There is nothing to retry: it was dealt with.'),
    ).not.toHaveLength(0);
  });

  describe.each([
    ['a dead letter', 'Identity', 'retryDeadLetter'],
    ['a failed timer', 'Audit', 'retryFailedTimer'],
  ] as const)('the retry of %s with no answer', (_, title, route) => {
    const service = title.toLowerCase();
    /** The page once the retry was taken: nothing is stuck in that service. */
    const cleared = {
      ...STATUS,
      services: STATUS.services.map((part) =>
        part.service === service && part.ops !== undefined
          ? {
              ...part,
              ops: { ...part.ops, deadLetters: { open: 0, items: [] }, failedTimers: [] },
            }
          : part,
      ),
    };
    const silent = {
      ...STATUS,
      services: STATUS.services.map((part) =>
        part.service === service ? { service, state: 'not_answering' } : part,
      ),
    };
    it.each([
      ['took it', () => Promise.resolve(cleared), 'Sent to try again'],
      ['did not', () => Promise.resolve(STATUS), 'Not tried again'],
      ['cannot be read', fails(busy), 'Not known whether it is tried again'],
      [
        'has it not answering',
        () => Promise.resolve(silent),
        'Not known whether it is tried again',
      ],
    ])('and the server %s: says so', async (_made, now, words) => {
      const app = openOps({
        [route]: () => {
          app.fake.reply('opsStatus', now);
          return Promise.reject(lost);
        },
      });
      const card = await screen.findByRole('region', { name: title });
      await app.user.click(within(card).getByRole('button', { name: 'Retry' }));
      await app.user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Retry' }),
      );
      expect(await screen.findAllByText(words)).not.toHaveLength(0);
      if (words !== 'Not tried again') expect(screen.queryByText('Not tried again')).toBeNull();
      await waitFor(() => {
        expect(screen.queryByRole('alertdialog')).toBeNull();
      });
    });
  });

  it('the keyboard goes on at the heading of the card, however late the row goes (DS-8.4)', async () => {
    const app = openOps({ retryDeadLetter: () => Promise.resolve(undefined) });
    const identity = await screen.findByRole('region', { name: 'Identity' });
    const cleared = {
      ...STATUS,
      services: STATUS.services.map((part) =>
        part.service === 'identity' && part.ops !== undefined
          ? { ...part, ops: { ...part.ops, deadLetters: { open: 0, items: [] } } }
          : part,
      ),
    };
    for (const late of [0, 300]) {
      app.fake.reply('opsStatus', async () => {
        await new Promise((resolve) => setTimeout(resolve, late));
        return cleared;
      });
      await app.user.click(within(identity).getByRole('button', { name: 'Retry' }));
      await app.user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Retry' }),
      );
      await waitFor(() => {
        expect(within(identity).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
      });
      await waitFor(() => {
        expect(within(identity).getByRole('heading', { name: 'Identity' })).toHaveFocus();
      });
      // Stuck once more, for the next one.
      app.fake.reply('opsStatus', () => Promise.resolve(STATUS));
      await app.user.click(screen.getByRole('button', { name: 'Refresh' }));
      await within(identity).findByRole('button', { name: 'Retry' });
    }
  });

  it('Cancel leaves the dead letter as it is', async () => {
    const app = openOps();
    const identity = await screen.findByRole('region', { name: 'Identity' });
    await app.user.click(within(identity).getByRole('button', { name: 'Retry' }));
    await app.user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(app.fake.inputs('retryDeadLetter')).toEqual([]);
  });

  it("the owner writes the backup's day, today by default; the server's 422 shows on the field", async () => {
    const app = openOps({
      recordBackup: fails(
        apiError(422, 'GATEWAY_BACKUP_DAY_AHEAD', 'The backup’s day cannot be after today.', {
          issues: [{ path: 'day', message: 'The day cannot be after today.' }],
        }),
      ),
    });
    const backup = await screen.findByRole('region', { name: 'Last backup' });
    await app.user.type(within(backup).getByRole('textbox', { name: /Note/ }), '  Atlas  ');
    await app.user.click(within(backup).getByRole('button', { name: 'Save the backup day' }));
    await waitFor(() => {
      expect(app.fake.inputs('recordBackup')).toEqual([
        { body: { day: '2026-12-14', note: 'Atlas' } },
      ]);
    });
    expect(await within(backup).findByText('The day cannot be after today.')).toBeInTheDocument();

    app.fake.reply('recordBackup', () => Promise.resolve(undefined));
    await app.user.click(within(backup).getByRole('button', { name: 'Save the backup day' }));
    // A toast's words are also in its live region.
    expect(await screen.findAllByText('The backup day is saved')).not.toHaveLength(0);
    await waitFor(() => {
      expect(app.fake.inputs('opsStatus')).toHaveLength(2);
    });
  });

  it('a backup day written with no answer is on the card above its form', async () => {
    const app = openOps({
      recordBackup: () => {
        const backup = { day: '2026-12-14', note: 'On the disk', recordedAt: NOW };
        const records = { ...STATUS.records, backup };
        app.fake.reply('opsStatus', () => Promise.resolve({ ...STATUS, records }));
        return Promise.reject(lost);
      },
    });
    const backup = within(await screen.findByRole('region', { name: 'Last backup' }));
    await app.user.type(backup.getByRole('textbox', { name: /Note/ }), 'On the disk');
    await app.user.click(backup.getByRole('button', { name: 'Save the backup day' }));
    expect(await backup.findByText(lost.message)).toBeInTheDocument();
    expect(await backup.findByText(/On the disk Written/)).toBeInTheDocument();
    expect(backup.getByRole('textbox', { name: /Note/ })).toHaveValue('On the disk');
  });

  it('without their permissions there is no Retry, no backup form and no open alerts', async () => {
    openOps({}, ['identity.session.read', gatewayPermissions.opsStatusRead.name]);
    const identity = await screen.findByRole('region', { name: 'Identity' });
    expect(within(identity).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save the backup day' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Open alerts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Last 7 days' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Inbox/ })).not.toBeInTheDocument();
  });

  it('logs not answering leaves the rest; a backup of this week is not red', async () => {
    openOps({
      opsStatus: () =>
        Promise.resolve({
          ...STATUS,
          records: { state: 'not_answering' },
          services: [],
        }),
      opsInbox: () => Promise.resolve({ items: [], next: null }),
    });
    expect(await screen.findByText('Logs is not answering')).toBeInTheDocument();
    expect(screen.getByText('Not known while logs is not answering.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save the backup day' })).not.toBeInTheDocument();
    expect(await screen.findByText(/No open alerts/)).toBeInTheDocument();
  });

  it('a fresh backup is green, and a page that did not load can be asked again', async () => {
    let tries = 0;
    const app = openOps({
      opsStatus: () => {
        tries += 1;
        return tries === 1
          ? Promise.reject(apiError(503, 'SERVICE_UNAVAILABLE', 'The server is busy.'))
          : Promise.resolve({
              ...STATUS,
              records: {
                ...STATUS.records,
                wakes: [],
                backup: { day: '2026-12-13', note: '', recordedAt: NOW },
              },
            });
      },
    });
    expect(await screen.findByText('The ops page did not load')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Yesterday')).toBeInTheDocument();
    expect(screen.getByText(/No note\./)).toBeInTheDocument();
    expect(screen.getByText('No wake in the last 24 hours.')).toBeInTheDocument();
  });
});
