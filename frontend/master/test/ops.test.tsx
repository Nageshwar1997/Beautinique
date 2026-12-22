import { gatewayPermissions } from '@beautinique/shared-contracts';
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
      alertDays: () => Promise.resolve(DAYS),
      ...replies,
    },
  });
}

describe('the Ops page (D-508)', () => {
  it("AC-MASTER-5: is the first page: the open alerts, the wakes, the backup and each service's part", async () => {
    const app = openOps();
    expect(await screen.findByRole('heading', { level: 1, name: 'Ops' })).toBeInTheDocument();
    expect(screen.getByText('owner@example.com')).toBeInTheDocument();
    expect(await screen.findByText('The audit day did not close')).toBeInTheDocument();
    expect(app.fake.inputs('opsInbox')).toEqual([{ query: { state: 'open' } }]);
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
    expect(within(backup).getByText(/Atlas snapshot/)).toBeInTheDocument();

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
    expect(await alerts.findByText('The open alerts did not load again')).toBeInTheDocument();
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
