import { auditPermissions, notifyPermissions } from '@beautinique/shared-contracts';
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
const OTHER = id(77);
const HOUR = 3_600_000;
// A code given a moment ago: the step-up holds for the whole test.
const FRESH = new Date(Date.now() + HOUR).toISOString();
const REASON = 'Checking who changed the allowlist';

function entryOf(n: number, overrides: Record<string, unknown> = {}) {
  return {
    id: id(n),
    service: 'identity',
    action: `identity.allowlist.added${String(n)}`,
    permission: 'identity.allowlist.manage',
    actor: { accountId: SELF, personId: id(90), role: 'owner', app: 'master', sessionId: id(91) },
    target: { type: 'allowlistEntry', id: id(92) },
    scope: null,
    changes: [
      { field: 'email', shown: true, before: null, after: 'ravi@example.com' },
      { field: 'note', shown: false },
    ],
    reason: null,
    result: 'succeeded',
    ip: '203.0.113.7',
    browser: 'Chrome 140 on Windows',
    requestId: 'req_abc123',
    occurredAt: '2026-12-14T05:00:00.000Z',
    recordedAt: '2026-12-14T05:00:01.000Z',
    contentHash: 'a'.repeat(64),
    ...overrides,
  };
}

const EVENT = {
  id: id(5),
  kind: 'identity.signIn.failed',
  counted: true,
  count: 3,
  accountId: SELF,
  personId: null,
  app: 'master',
  sessionId: null,
  ip: '203.0.113.9',
  browser: null,
  requestId: null,
  firstAt: '2026-12-14T05:00:00.000Z',
  lastAt: '2026-12-14T05:00:40.000Z',
  recordedAt: '2026-12-14T05:01:00.000Z',
};

const LINE = {
  kind: 'request',
  at: '2026-12-14T05:00:00.000Z',
  requestId: 'req_abc123',
  method: 'POST',
  route: '/api/v1/identity/allowlist',
  status: 201,
  durationMs: 84,
  ip: '203.0.113.7',
  app: 'master',
  accountId: OTHER,
};

const ENTRIES = {
  items: [entryOf(1), entryOf(2, { actor: null, result: 'denied' })],
  next: null,
  lostDays: [],
};

type Query = Record<string, string>;
const queryOf = (input: unknown) => (input as { query: Query }).query;

/**
 * Fills a field at once: typed, each key is a render of the whole page, too slow for a slow machine.
 * Pressed first, as a person does: a page just opened puts the focus on its heading until then.
 */
async function fill(app: ReturnType<typeof openMaster>, field: HTMLElement, text: string) {
  await app.user.click(field);
  await app.user.clear(field);
  await app.user.paste(text);
}

async function showWith(app: ReturnType<typeof openMaster>, reason = REASON) {
  const field = screen.queryByRole('textbox', { name: /Reason/ });
  if (field !== null) await fill(app, field, reason);
  await app.user.click(screen.getByRole('button', { name: 'Show' }));
}

describe('the Audit page (D-517)', () => {
  it('reads nothing until Show; then asks the reason and a fresh code, and lists the entries', async () => {
    const app = openMaster({
      path: '/audit',
      replies: {
        auditEntries: () => Promise.resolve(ENTRIES),
        stepUp: () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 10 }),
      },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Audit' })).toBeInTheDocument();
    const lists = screen.getByRole('navigation', { name: 'Lists' });
    expect(
      within(lists)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Entries', 'Security events', 'Request logs']);
    expect(screen.getByText(/Nothing is read before/)).toBeInTheDocument();

    await app.user.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('Write 10 characters or more.')).toBeInTheDocument();
    expect(app.fake.inputs('auditEntries')).toEqual([]);

    await showWith(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(dialog).toHaveTextContent('Read the audit entries');
    await app.user.type(
      within(dialog).getByLabelText('Code from your authenticator app'),
      '123456',
    );
    const table = await screen.findByRole('grid', { name: 'Audit entries' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getAllByText('You')).toHaveLength(1);
    expect(within(table).getByText('The system')).toBeInTheDocument();
    expect(within(table).getByText('Denied')).toBeInTheDocument();
    expect(screen.getByText('2 audit entries.')).toBeInTheDocument();

    const [input] = app.fake.inputs('auditEntries');
    const query = queryOf(input);
    expect(query.reason).toBe(REASON);
    expect(Date.parse(query.to ?? '') - Date.parse(query.from ?? '')).toBe(24 * HOUR);
    // The window ends past the moment of the code, so this read's own entry is in it.
    expect(Date.parse(query.to ?? '')).toBeGreaterThan(Date.now());
    expect(app.where()).toBe('/audit?view=entries&window=24h');
    expect(app.where()).not.toContain('reason');
    // The reason stays for the next read, to change on purpose.
    expect(screen.getByText(REASON)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Reason/ })).toBeNull();
  });

  it('a row opens its detail; "Only this account" reads again with the same reason', async () => {
    const app = openMaster({
      path: '/audit?view=entries&window=7d',
      stepUpUntil: FRESH,
      replies: { auditEntries: () => Promise.resolve(ENTRIES) },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    await app.user.click(await screen.findByRole('button', { name: 'identity.allowlist.added1' }));
    const sheet = await screen.findByRole('dialog', { name: 'identity.allowlist.added1' });
    expect(within(sheet).getByText(SELF)).toBeInTheDocument();
    expect(within(sheet).getByText('"ravi@example.com"', { exact: false })).toBeInTheDocument();
    expect(within(sheet).getByText('Changed; its values are not kept.')).toBeInTheDocument();
    expect(within(sheet).getByText('a'.repeat(64))).toBeInTheDocument();

    await app.user.click(within(sheet).getByRole('button', { name: 'Only this account' }));
    await waitFor(() => {
      expect(app.fake.inputs('auditEntries')).toHaveLength(2);
    });
    const second = queryOf(app.fake.inputs('auditEntries')[1]);
    expect(second.accountId).toBe(SELF);
    expect(second.reason).toBe(REASON);
    expect(Date.parse(second.to ?? '') - Date.parse(second.from ?? '')).toBe(7 * 24 * HOUR);
    expect(app.where()).toBe(`/audit?view=entries&window=7d&account=${SELF}`);

    // Back shows the read before, from memory: nothing is read again.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await app.router.navigate(-1);
    expect(await screen.findByRole('grid', { name: 'Audit entries' })).toBeInTheDocument();
    expect(app.fake.inputs('auditEntries')).toHaveLength(2);
  });

  describe('Back', () => {
    const accounts = { a: 'a'.repeat(24), b: 'b'.repeat(24), c: 'c'.repeat(24) };
    /** The audit with one entry a read, named after the account that it was read for. */
    const open = () =>
      openMaster({
        path: '/audit',
        stepUpUntil: FRESH,
        replies: {
          auditEntries: (input: { query: Query }) =>
            Promise.resolve({
              ...ENTRIES,
              items: [entryOf(1, { action: `of.${input.query.accountId?.slice(0, 1) ?? 'all'}` })],
            }),
          alertDevice: () => Promise.resolve({ device: null }),
          opsInbox: () => Promise.resolve({ items: [], next: null }),
        },
      });
    const accountField = () => screen.getByRole('textbox', { name: 'Account id' });
    async function read(app: ReturnType<typeof open>, account: keyof typeof accounts) {
      await screen.findByRole('heading', { level: 1, name: 'Audit' });
      await fill(app, accountField(), accounts[account]);
      await showWith(app);
      expect(await screen.findByRole('button', { name: `of.${account}` })).toBeInTheDocument();
    }

    it('shows the read before with the filters it was made with', async () => {
      const app = open();
      await read(app, 'a');
      await read(app, 'b');
      await app.router.navigate(-1);
      expect(await screen.findByRole('button', { name: 'of.a' })).toBeInTheDocument();
      expect(app.where()).toContain(accounts.a);
      expect(accountField()).toHaveValue(accounts.a);
      await app.router.navigate(1);
      expect(await screen.findByRole('button', { name: 'of.b' })).toBeInTheDocument();
      expect(accountField()).toHaveValue(accounts.b);
      expect(app.fake.inputs('auditEntries')).toHaveLength(2);
    });

    it('after a read made on the way back shows the form of the read it goes to', async () => {
      const app = open();
      await read(app, 'a');
      await read(app, 'b');
      await app.router.navigate(-1);
      expect(await screen.findByRole('button', { name: 'of.a' })).toBeInTheDocument();
      await read(app, 'c');
      await app.router.navigate(-1);
      expect(await screen.findByRole('button', { name: 'of.a' })).toBeInTheDocument();
      expect(accountField()).toHaveValue(accounts.a);
      await app.router.navigate(1);
      expect(await screen.findByRole('button', { name: 'of.c' })).toBeInTheDocument();
      expect(accountField()).toHaveValue(accounts.c);
    });

    it('to a read of before the page was left shows no rows, never those of a later read', async () => {
      const app = open();
      await read(app, 'a');
      await read(app, 'b');
      await app.router.navigate('/inbox');
      expect(await screen.findByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
      await app.router.navigate(-1);
      await read(app, 'c');
      await app.router.navigate(-1);
      await app.router.navigate(-1);
      await waitFor(() => {
        expect(app.where()).toContain(accounts.a);
      });
      expect(await screen.findByText(/Nothing is read before/)).toBeInTheDocument();
      expect(screen.queryByRole('grid')).not.toBeInTheDocument();
      expect(accountField()).toHaveValue(accounts.a);
    });
  });

  it("an entry's request id opens the request logs around its time", async () => {
    const app = openMaster({
      path: '/audit',
      stepUpUntil: FRESH,
      replies: {
        auditEntries: () => Promise.resolve(ENTRIES),
        requestLogs: () =>
          Promise.resolve({
            items: [
              LINE,
              {
                kind: 'summary',
                of: 'rejected',
                network: '198.51.100.0/24',
                route: '/api/v1/identity/sign-in',
                count: 40,
                firstAt: '2026-12-14T04:50:00.000Z',
                lastAt: '2026-12-14T04:51:00.000Z',
              },
              {
                kind: 'ping',
                at: '2026-12-14T04:45:00.000Z',
                requestId: 'req_ping01',
                method: 'HEAD',
                route: '/ping',
                status: 204,
                durationMs: 2,
                ip: '216.144.248.20',
              },
              {
                kind: 'summary',
                of: 'ping',
                network: '216.144.248.0/24',
                route: '/ping',
                count: 31,
                firstAt: '2026-12-14T04:40:00.000Z',
                lastAt: '2026-12-14T04:41:00.000Z',
              },
            ],
            next: null,
          }),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    await app.user.click(await screen.findByRole('button', { name: 'identity.allowlist.added1' }));
    const sheet = await screen.findByRole('dialog', { name: 'identity.allowlist.added1' });
    await app.user.click(within(sheet).getByRole('button', { name: 'Request logs' }));

    const table = await screen.findByRole('grid', { name: 'Request logs' });
    expect(within(table).getByText('POST /api/v1/identity/allowlist')).toBeInTheDocument();
    expect(within(table).getByText('201')).toBeInTheDocument();
    // On one line: it would break after its "…".
    expect(within(table).getByText(`…${OTHER.slice(-6)}`)).toHaveClass('whitespace-nowrap');
    expect(within(table).getByText('Rejected: /api/v1/identity/sign-in')).toBeInTheDocument();
    expect(within(table).getByText('40 times')).toBeInTheDocument();
    // An outside pinger's line and its count (D-523 rule 5).
    expect(within(table).getByText('HEAD /ping')).toBeInTheDocument();
    expect(within(table).getByText('Ping')).toBeInTheDocument();
    expect(within(table).getByText('Pings: /ping')).toBeInTheDocument();
    const query = queryOf(app.fake.inputs('requestLogs')[0]);
    expect(query).toEqual({
      reason: REASON,
      from: '2026-12-14T04:30:00.000Z',
      to: '2026-12-14T05:30:00.000Z',
      requestId: 'req_abc123',
    });
    const lists = screen.getByRole('navigation', { name: 'Lists' });
    expect(within(lists).getByRole('link', { name: 'Request logs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it("a read's own entry shows the filters it was given, not changes", async () => {
    const readEntry = entryOf(3, {
      service: 'audit',
      action: 'audit.entries.read',
      permission: null,
      target: null,
      changes: [
        { field: 'from', shown: false },
        { field: 'to', shown: false },
      ],
      reason: REASON,
    });
    const app = openMaster({
      path: '/audit',
      stepUpUntil: FRESH,
      replies: {
        auditEntries: () => Promise.resolve({ items: [readEntry], next: null, lostDays: [] }),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    await app.user.click(await screen.findByRole('button', { name: 'audit.entries.read' }));
    const sheet = await screen.findByRole('dialog', { name: 'audit.entries.read' });
    expect(within(sheet).getByRole('heading', { name: 'Filters' })).toBeInTheDocument();
    expect(within(sheet).getAllByText('Given; its value is not kept.')).toHaveLength(2);
    expect(within(sheet).queryByText('Changed; its values are not kept.')).toBeNull();
  });

  it('a value that stayed is said once, and a role that Master made by the one it is under', async () => {
    const subRoleId = `superAdmin${id(93)}`;
    const moved = entryOf(4, {
      action: 'identity.grant.changed',
      actor: {
        accountId: OTHER,
        personId: null,
        role: subRoleId,
        app: 'super-admin',
        sessionId: id(91),
      },
      changes: [
        { field: 'place', shown: true, before: 'subDistrict:4194', after: 'subDistrict:4194' },
        { field: 'lastDay', shown: true, before: '2027-06-30', after: '2027-01-10' },
      ],
    });
    const app = openMaster({
      path: '/audit',
      stepUpUntil: FRESH,
      replies: {
        auditEntries: () => Promise.resolve({ items: [moved], next: null, lostDays: [] }),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    await app.user.click(await screen.findByRole('button', { name: 'identity.grant.changed' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'identity.grant.changed' }));
    expect(sheet.getByText('"subDistrict:4194"')).toBeInTheDocument();
    expect(sheet.getByText('"2027-06-30" → "2027-01-10"')).toBeInTheDocument();
    expect(sheet.getByText('A role under Super Admin')).toBeInTheDocument();
    expect(sheet.getByText(subRoleId)).toBeInTheDocument();
  });

  it('says which days are not whole, and Load more asks the next page with its cursor', async () => {
    const app = openMaster({
      path: '/audit',
      stepUpUntil: FRESH,
      replies: {
        auditEntries: (input: { query: Query }) =>
          Promise.resolve(
            input.query.cursor === undefined
              ? {
                  items: [entryOf(1)],
                  next: '1765688400000.aaaaaaaaaaaaaaaaaaaaaaaa',
                  lostDays: ['2026-12-03'],
                }
              : { items: [entryOf(2)], next: null, lostDays: ['2026-12-03', '2026-12-01'] },
          ),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    expect(await screen.findByText('Some days are not whole')).toBeInTheDocument();
    expect(screen.getByText(/misses some: 3 Dec 2026\.$/)).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: 'identity.allowlist.added2' })).toHaveLength(1);
    });
    // A day that only the next page reached joins it, and one that both say is there once.
    expect(screen.getByText(/misses some: 3 Dec 2026, 1 Dec 2026\.$/)).toBeInTheDocument();
    const [first, next] = app.fake.inputs('auditEntries').map(queryOf);
    expect(next?.cursor).toBe('1765688400000.aaaaaaaaaaaaaaaaaaaaaaaa');
    // The next page keeps the first page's window, though the clock went on.
    expect(next?.from).toBe(first?.from);
    expect(next?.to).toBe(first?.to);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it.each([
    [
      'auditEntries',
      'entries',
      'audit entries',
      '1 audit entry',
      { items: [entryOf(1)], lostDays: [] },
    ],
    ['securityEvents', 'security', 'security events', '1 security event', { items: [EVENT] }],
    ['requestLogs', 'requests', 'request logs', '1 line', { items: [LINE] }],
  ] as const)(
    '%s: a next page that does not load leaves the rows, and "Try again" asks for that page',
    async (route, view, noun, one, page) => {
      const app = openMaster({
        path: `/audit?view=${view}`,
        stepUpUntil: FRESH,
        replies: { [route]: () => Promise.resolve({ ...page, next: 'the-next-page' }) },
      });
      await screen.findByRole('heading', { level: 1, name: 'Audit' });
      await showWith(app);
      const more = await screen.findByRole('button', { name: 'Load more' });
      expect(screen.getByText(`${one} so far.`)).toBeInTheDocument();
      const table = screen.getByRole('grid');
      app.fake.reply(route, fails(apiError(503, 'SERVICE_UNAVAILABLE', 'It is not answering.')));
      await app.user.click(more);
      expect(await screen.findByText(`The next ${noun} did not load`)).toBeInTheDocument();
      expect(screen.getByText('It is not answering.')).toBeInTheDocument();
      expect(table).toBeInTheDocument();
      expect(within(table).getAllByRole('row')).toHaveLength(2);

      app.fake.reply(route, () => Promise.resolve({ ...page, items: [], next: null }));
      await app.user.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => {
        expect(screen.queryByText(`The next ${noun} did not load`)).toBeNull();
      });
      expect(within(table).getAllByRole('row')).toHaveLength(2);
      expect(screen.getByText(`${one}.`)).toBeInTheDocument();
      // Every read is an entry of the audit: the rows read already are not read once more.
      const [first, failed, again, ...rest] = app.fake.inputs(route).map(queryOf);
      expect(first?.cursor).toBeUndefined();
      expect(failed?.cursor).toBe('the-next-page');
      expect(again).toEqual(failed);
      expect(rest).toEqual([]);
    },
  );

  it('a search with nothing in its first part goes on with "Load more", and says none at the end', async () => {
    const app = openMaster({
      path: '/audit?view=requests&window=24h&request=req_rare',
      stepUpUntil: FRESH,
      replies: {
        requestLogs: ({ query }: { query: Query }) =>
          Promise.resolve({
            items: [],
            next: query.cursor === undefined ? 'part2' : query.cursor === 'part2' ? 'part3' : null,
          }),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    expect(await screen.findByText('Nothing in the part searched so far.')).toBeInTheDocument();
    expect(screen.queryByText('No requests in this window.')).toBeNull();
    await app.user.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => {
      expect(app.fake.inputs('requestLogs')).toHaveLength(2);
    });
    expect(screen.getByText('Nothing in the part searched so far.')).toBeInTheDocument();
    await app.user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('No requests in this window.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(app.fake.inputs('requestLogs').map((input) => queryOf(input).cursor)).toEqual([
      undefined,
      'part2',
      'part3',
    ]);
  });

  it('a next page whose code is not given keeps the rows and says nothing', async () => {
    const app = openMaster({
      path: '/audit',
      stepUpUntil: FRESH,
      replies: { auditEntries: () => Promise.resolve({ ...ENTRIES, next: 'the-next-page' }) },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    const more = await screen.findByRole('button', { name: 'Load more' });
    app.fake.reply('auditEntries', fails(apiError(403, 'STEP_UP_REQUIRED', 'Give a code.')));
    await app.user.click(more);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await screen.findByRole('button', { name: 'Load more' })).toBeEnabled();
    expect(within(screen.getByRole('grid')).getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByText(/did not load/)).toBeNull();
  });

  it('a closed code dialog reads nothing and says nothing; a failed read says why', async () => {
    const app = openMaster({
      path: '/audit?view=security',
      replies: {
        securityEvents: fails(apiError(503, 'SERVICE_UNAVAILABLE', 'Audit is not answering.')),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    // Closed on purpose (D-521): the page is as before "Show", with no message and the reason kept.
    expect(await screen.findByText(/Choose the window and press Show/)).toBeInTheDocument();
    expect(screen.queryByText(/were not read/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByText(REASON)).toBeInTheDocument();
    expect(app.fake.inputs('securityEvents')).toEqual([]);

    app.fake.reply('stepUp', () => Promise.resolve({ stepUpUntil: FRESH, recoveryCodesLeft: 9 }));
    await showWith(app);
    const again = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.type(within(again).getByLabelText('Code from your authenticator app'), '123456');
    expect(await screen.findByText('The security events did not load')).toBeInTheDocument();
    expect(app.fake.inputs('securityEvents')).toHaveLength(1);
  });

  it('lists the security events, "You" for the own account, and a kind as a filter', async () => {
    const app = openMaster({
      path: '/audit?view=security&kind=identity.signIn.failed',
      stepUpUntil: FRESH,
      replies: {
        securityEvents: () => Promise.resolve({ items: [EVENT], next: null }),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    expect(screen.getByRole('textbox', { name: 'Kind' })).toHaveValue('identity.signIn.failed');
    await showWith(app);
    const table = await screen.findByRole('grid', { name: 'Security events' });
    expect(within(table).getByText('3 times')).toBeInTheDocument();
    expect(within(table).getByText('You')).toBeInTheDocument();
    expect(queryOf(app.fake.inputs('securityEvents')[0]).kind).toBe('identity.signIn.failed');
    await app.user.click(screen.getByRole('button', { name: 'identity.signIn.failed' }));
    const sheet = await screen.findByRole('dialog', { name: 'identity.signIn.failed' });
    expect(within(sheet).getByText(/Counted/)).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Only this request' })).toBeNull();
  });

  it('a request id of the entries reads its last 45 days; the custom window of the logs is sent as it is', async () => {
    const app = openMaster({
      path: '/audit?view=entries&request=req_abc123',
      stepUpUntil: FRESH,
      replies: {
        auditEntries: () => Promise.resolve(ENTRIES),
        requestLogs: () => Promise.resolve({ items: [], next: null }),
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    expect(
      screen.getByText('For a request id the last 45 days; choose Custom for older ones.'),
    ).toBeInTheDocument();
    await showWith(app);
    await screen.findByRole('grid', { name: 'Audit entries' });
    expect(queryOf(app.fake.inputs('auditEntries')[0])).toEqual({
      reason: REASON,
      requestId: 'req_abc123',
    });

    await app.router.navigate(
      '/audit?view=requests&window=custom&from=2026-12-14T04:00:00.000Z&to=2026-12-14T06:00:00.000Z',
    );
    const form = await screen.findByRole('form', { name: 'Read the request logs' });
    await app.user.click(within(form).getByRole('button', { name: 'Show' }));
    expect(await screen.findByText('No requests in this window.')).toBeInTheDocument();
    expect(queryOf(app.fake.inputs('requestLogs')[0])).toEqual({
      reason: REASON,
      from: '2026-12-14T04:00:00.000Z',
      to: '2026-12-14T06:00:00.000Z',
    });
  });

  it('a request id older than that is read with a custom window, from the form and from a row', async () => {
    const october = { from: '2026-10-05T00:00:00.000Z', to: '2026-10-06T00:00:00.000Z' };
    const app = openMaster({
      path: `/audit?view=entries&window=custom&from=${october.from}&to=${october.to}`,
      stepUpUntil: FRESH,
      replies: { auditEntries: () => Promise.resolve(ENTRIES) },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await app.user.type(screen.getByRole('textbox', { name: 'Request id' }), 'req_abc123');
    expect(screen.getByText('From and to')).toBeInTheDocument();
    await showWith(app);
    await app.user.click(await screen.findByRole('button', { name: 'identity.allowlist.added1' }));
    const asked = { reason: REASON, ...october, requestId: 'req_abc123' };
    expect(queryOf(app.fake.inputs('auditEntries')[0])).toEqual(asked);
    const sheet = within(await screen.findByRole('dialog', { name: 'identity.allowlist.added1' }));
    await app.user.click(sheet.getByRole('button', { name: 'Only this request' }));
    await waitFor(() => {
      expect(app.fake.inputs('auditEntries')).toHaveLength(2);
    });
    expect(queryOf(app.fake.inputs('auditEntries')[1])).toEqual(asked);
  });

  it('a request id is read with the window on "Custom" and no dates in it', async () => {
    const app = openMaster({
      path: '/audit',
      stepUpUntil: FRESH,
      replies: { auditEntries: () => Promise.resolve(ENTRIES) },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await app.user.click(screen.getByRole('button', { name: /Window/ }));
    await app.user.click(await screen.findByRole('option', { name: 'Custom' }));
    await app.user.type(screen.getByRole('textbox', { name: 'Request id' }), 'req_abc123');
    await showWith(app);
    expect(await screen.findByRole('grid', { name: 'Audit entries' })).toBeInTheDocument();
    expect(app.fake.inputs('auditEntries')).toEqual([
      { query: { reason: REASON, requestId: 'req_abc123' } },
    ]);
    // The address opens again to the same read.
    expect(app.where()).toBe('/audit?view=entries&window=24h&request=req_abc123');
  });

  it('after a read, a custom window says nothing is wrong until the next Show', async () => {
    const app = openMaster({
      path: '/audit?view=requests',
      stepUpUntil: FRESH,
      replies: { requestLogs: () => Promise.resolve({ items: [], next: null }) },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    await showWith(app);
    expect(await screen.findByText('No requests in this window.')).toBeInTheDocument();

    await app.user.click(screen.getByRole('button', { name: /Window/ }));
    await app.user.click(await screen.findByRole('option', { name: 'Custom' }));
    expect(await screen.findByText('From and to')).toBeInTheDocument();
    expect(screen.queryByText('Choose both ends.')).toBeNull();

    await app.user.click(screen.getByRole('button', { name: 'Show' }));
    expect(await screen.findByText('Choose both ends.')).toBeInTheDocument();
    expect(app.fake.inputs('requestLogs')).toHaveLength(1);
  });

  it('Change reason asks a new one; the tabs follow the permissions', async () => {
    const app = openMaster({
      path: '/audit',
      stepUpUntil: FRESH,
      permissions: [
        'identity.session.read',
        notifyPermissions.opsInboxRead.name,
        auditPermissions.entriesRead.name,
        auditPermissions.securityEventsRead.name,
      ],
      replies: { auditEntries: () => Promise.resolve(ENTRIES) },
    });
    await screen.findByRole('heading', { level: 1, name: 'Audit' });
    const lists = screen.getByRole('navigation', { name: 'Lists' });
    expect(
      within(lists)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Entries', 'Security events']);
    await showWith(app);
    await screen.findByRole('grid', { name: 'Audit entries' });
    await app.user.click(screen.getByRole('button', { name: 'Change reason' }));
    const field = screen.getByRole('textbox', { name: /Reason/ });
    expect(field).toHaveValue(REASON);
    expect(field).toHaveFocus();
    await app.user.clear(field);
    await showWith(app, 'A second look at the same day');
    await waitFor(() => {
      expect(app.fake.inputs('auditEntries')).toHaveLength(2);
    });
    expect(queryOf(app.fake.inputs('auditEntries')[1]).reason).toBe(
      'A second look at the same day',
    );
  });
});
