import { randomUUID } from 'node:crypto';

import {
  createMongoClient,
  queryPlanProblems,
  releaseSchema,
  withTransaction,
} from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import type { AlertWho, RaisedAlert } from '../src/alerts/alerts.ts';
import { notifyCollections } from '../src/collections.ts';
import type { PlaceStaff, QueuedEmail, StaffedPlace } from '../src/email/queued.ts';
import { createInbox, DEFAULT_INBOX_DAYS } from '../src/inbox/inbox.ts';
import { INBOX, type InboxItem } from '../src/inbox/records.ts';
import { INBOX_TEMPLATES } from '../src/inbox/templates.ts';
import {
  createStaffShortNews,
  STAFF_SHORT_EMAIL_WAIT_MS,
  STAFF_SHORT_LOOK_MS,
  STAFF_SHORTS,
  toldOf,
  type ShortSite,
} from '../src/notices/staff-short.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { memoryLogger } from './utils/fakes.ts';

const runs = await integrationRuns('staff-short.int.test.ts', [MONGO_PORT]);

// 11:30 IST, and 22:30 IST of the same day.
const DAY = new Date('2026-12-28T06:00:00.000Z');
const NIGHT = new Date('2026-12-28T17:00:00.000Z');
const MORNING = new Date('2026-12-29T03:30:00.000Z');

const HAVELI = '1'.repeat(24);
const MULSHI = '2'.repeat(24);
const PUNE = '3'.repeat(24);
const hub = (change: Partial<ShortSite> = {}): ShortSite => ({
  site: 'hub',
  name: 'Haveli hub',
  stateCode: 27,
  districtCode: 490,
  subDistrictCode: 4185,
  short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
  ...change,
});
const mulshi = () => hub({ name: 'Mulshi hub', subDistrictCode: 4186 });
const warehouse = (change: Partial<ShortSite> = {}): ShortSite => ({
  site: 'warehouse',
  name: 'Pune warehouse',
  stateCode: 27,
  districtCode: 490,
  subDistrictCode: null,
  short: [{ role: 'returnsQc', has: 0, asked: 1 }],
  ...change,
});

const staff = (change: Partial<PlaceStaff> = {}): PlaceStaff => ({
  admins: [],
  superAdmins: [],
  stateAdmins: [],
  ...change,
});

describe('who is told of a place short of staff (D-549 rule 3)', () => {
  const all = staff({ admins: ['a1', 'a2'], superAdmins: ['s1'], stateAdmins: ['t1'] });
  const ids = (site: 'hub' | 'warehouse', of: PlaceStaff) =>
    toldOf(site, of).map(({ accountId, app }) => `${accountId} ${app}`);

  test('a hub: its Admins and the Super Admins; a warehouse: the Super Admins and the State Admins', () => {
    expect(ids('hub', all)).toEqual(['a1 admin', 'a2 admin', 's1 super-admin']);
    expect(ids('warehouse', all)).toEqual(['s1 super-admin', 't1 super-admin']);
  });

  test('where a level has nobody, the one above stands in, and is told once', () => {
    expect(ids('hub', staff({ superAdmins: ['s1'], stateAdmins: ['t1'] }))).toEqual([
      's1 super-admin',
    ]);
    expect(ids('hub', staff({ admins: ['a1'], stateAdmins: ['t1'] }))).toEqual([
      'a1 admin',
      't1 super-admin',
    ]);
    expect(ids('hub', staff({ stateAdmins: ['t1'] }))).toEqual(['t1 super-admin']);
    expect(ids('warehouse', staff({ admins: ['a1'], stateAdmins: ['t1'] }))).toEqual([
      't1 super-admin',
    ]);
    expect(ids('warehouse', staff({ superAdmins: ['s1'] }))).toEqual(['s1 super-admin']);
    // An Admin cannot fill a warehouse's roster: nobody answers for it.
    expect(ids('warehouse', staff({ admins: ['a1'] }))).toEqual([]);
    expect(ids('hub', staff())).toEqual([]);
  });
});

describe.skipIf(!runs)('the news of a place short of staff on the real MongoDB (D-549)', () => {
  const clock = createFakeClock(DAY);
  const dbName = `bq_test_staff_short_${randomUUID().slice(0, 8)}`;
  let client: MongoClient;

  /** The parts for one test, on the file's one database with nothing of the tests before in it. */
  const open = async () => {
    const db = client.db(dbName);
    await Promise.all([INBOX, STAFF_SHORTS].map((name) => db.collection(name).deleteMany()));
    const items = db.collection<InboxItem>(INBOX);
    const emails: QueuedEmail[] = [];
    const alerts: (RaisedAlert | { put: 'right'; key: string | undefined })[] = [];
    // Who answers for the places now; a test changes it, or has identity not answer.
    const people = { now: staff({ admins: ['adm'], superAdmins: ['sup'] }), away: false };
    const asked: StaffedPlace[][] = [];
    const inbox = createInbox({
      db,
      clock,
      templates: INBOX_TEMPLATES,
      days: () => DEFAULT_INBOX_DAYS,
      logger: memoryLogger(),
    });
    const news = createStaffShortNews({
      client,
      db,
      clock,
      inbox,
      areaStaff: (places) => {
        asked.push([...places]);
        return people.away
          ? Promise.reject(new Error('identity does not answer'))
          : Promise.resolve(places.map(() => people.now));
      },
      alerts: {
        raise: (alert: RaisedAlert) => {
          alerts.push(alert);
          return Promise.resolve();
        },
        resolve: ({ key }: AlertWho) => {
          alerts.push({ put: 'right', key });
          return Promise.resolve();
        },
      },
      queueEmail: (email) => {
        emails.push(email);
        return Promise.resolve(email.id ?? 'no-id');
      },
    });
    const [tellKind, emailKind] = news.kinds;
    /** An event of a site, as notify's inbox gives it. */
    const event = (siteId: string, version: number, site: ShortSite) =>
      withTransaction(client, (session) => news.changed(siteId, version, site, session), { clock });
    return {
      db,
      items,
      emails,
      alerts,
      people,
      asked,
      news,
      event,
      toTell: () => tellKind?.pending(db, 10),
      toEmail: () => emailKind?.pending(db, 10),
      happens: async (siteId: string, version: number, site: ShortSite) => {
        await event(siteId, version, site);
        await news.tell(siteId);
      },
      /** What an account sees in its inbox, the newest first. */
      sees: async (accountId: string) => {
        const page = await inbox.page({ kind: 'account', accountId }, { limit: 20 });
        return page.items.map(({ title, body, read, place }) => ({ title, body, read, place }));
      },
    };
  };

  beforeAll(async () => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-notify-staff-short',
      maxPoolSize: 5,
    });
    const db = client.db(dbName);
    await releaseSchema(db, notifyCollections, { clock, owner: `test-${dbName}` });
    await holdTtls(db);
  });

  beforeEach(() => {
    clock.set(DAY);
  });

  afterAll(async () => {
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  test('it is a row in the inbox of each who answers for the place, with its page and what it lacks', async () => {
    const { event, toTell, news, sees, items, asked, alerts, db } = await open();
    await event(HAVELI, 1, hub());
    // The event only records it: nobody has a row before the job.
    expect(await items.countDocuments()).toBe(0);
    expect(await toTell()).toEqual([HAVELI]);
    await news.tell(HAVELI);

    expect(asked).toEqual([[{ stateCode: 27, districtCode: 490, subDistrictCode: 4185 }]]);
    const row = {
      title: 'Haveli hub is short of staff',
      body: 'Delivery Partner 1/2. The hub stays on. Its Admin can add the staff, or turn the sub-district off.',
      read: false,
      place: { level: 'subDistrict', code: 4185, resolvedAt: null },
    };
    expect(await sees('adm')).toEqual([row]);
    expect(await sees('sup')).toEqual([row]);
    expect((await items.findOne({ accountId: 'adm' }))?.app).toBe('admin');
    expect((await items.findOne({ accountId: 'sup' }))?.app).toBe('super-admin');
    expect(alerts).toEqual([{ put: 'right', key: HAVELI }]);

    // Told: the same job again tells nobody twice.
    expect(await toTell()).toEqual([]);
    await news.tell(HAVELI);
    expect(await items.countDocuments()).toBe(2);
    expect(await db.collection(STAFF_SHORTS).countDocuments()).toBe(0);
  });

  test("a warehouse's row has its district's page", async () => {
    const { happens, sees, people } = await open();
    people.now = staff({ superAdmins: ['sup'], stateAdmins: ['sta'] });
    await happens(PUNE, 1, warehouse());
    expect(await sees('sup')).toEqual([
      {
        title: 'Pune warehouse is short of staff',
        body: 'Returns QC 0/1. The warehouse stays on. Its Super Admin can add the staff, or turn the district off.',
        read: false,
        place: { level: 'district', code: 490, resolvedAt: null },
      },
    ]);
    expect(await sees('sta')).toHaveLength(1);
  });

  test('more missing takes the place of the row it had, unread again', async () => {
    const { happens, sees, items } = await open();
    await happens(HAVELI, 1, hub());
    await items.updateMany({}, { $set: { read: true } });
    await happens(MULSHI, 1, mulshi());
    await happens(
      HAVELI,
      2,
      hub({
        short: [
          { role: 'hubOperations', has: 0, asked: 1 },
          { role: 'deliveryPartner', has: 1, asked: 2 },
        ],
      }),
    );
    expect(
      (await sees('adm')).map(({ title, body, read }) => [title, body.split('.')[0], read]),
    ).toEqual([
      ['Haveli hub is short of staff', 'Hub Operations 0/1, Delivery Partner 1/2', false],
      ['Mulshi hub is short of staff', 'Delivery Partner 1/2', false],
    ]);
  });

  test('once it is put right the same row says so, with no new one and no email', async () => {
    const { happens, sees, toEmail, emails, news, event } = await open();
    await happens(HAVELI, 1, hub());
    await happens(MULSHI, 1, mulshi());
    clock.advance(60_000);
    const resolvedAt = clock.now().toISOString();
    await event(HAVELI, 2, hub({ short: [] }));
    // In the event itself: the inbox says so before the job ran.
    expect((await sees('adm')).map(({ place }) => place)).toEqual([
      { level: 'subDistrict', code: 4186, resolvedAt: null },
      { level: 'subDistrict', code: 4185, resolvedAt },
    ]);
    await news.tell(HAVELI);
    expect(await sees('adm')).toHaveLength(2);

    clock.advance(STAFF_SHORT_EMAIL_WAIT_MS);
    expect(await toEmail()).toEqual(['adm', 'sup']);
    await news.email('adm');
    expect(emails.map(({ params }) => params['places'])).toEqual(['Mulshi hub']);

    // The next shortfall is a row of its own; the one put right stays as it is.
    await happens(HAVELI, 3, hub());
    expect((await sees('adm')).map(({ place }) => [place?.code, place?.resolvedAt])).toEqual([
      [4185, null],
      [4186, null],
      [4185, resolvedAt],
    ]);
  });

  test('news that was put right before it was told is told to nobody', async () => {
    const { event, news, items, toTell } = await open();
    await event(HAVELI, 1, hub());
    await event(HAVELI, 2, hub({ short: [] }));
    await news.tell(HAVELI);
    expect(await items.countDocuments()).toBe(0);
    expect(await toTell()).toEqual([]);
  });

  test('a place that nobody answers for is an alert of the owner, put right with it', async () => {
    const { happens, people, alerts, items } = await open();
    people.now = staff();
    await happens(HAVELI, 1, hub());
    expect(alerts).toEqual([
      {
        kind: 'logistics.staffShort.noOne',
        service: 'logistics',
        key: HAVELI,
        details: { site: 'hub', state: 27, district: 490, subDistrict: 4185 },
      },
    ]);
    expect(await items.countDocuments()).toBe(0);
    await happens(HAVELI, 2, hub({ short: [] }));
    expect(alerts.at(-1)).toEqual({ put: 'right', key: HAVELI });
  });

  test('whoever answers for it later is told then, and the alert is put right', async () => {
    const { happens, news, people, alerts, sees, toTell, toEmail } = await open();
    people.now = staff();
    await happens(HAVELI, 1, hub());
    // It is looked at again every five minutes, and the owner is told of it once.
    expect(await toTell()).toEqual([]);
    clock.advance(STAFF_SHORT_LOOK_MS - 1);
    expect(await toTell()).toEqual([]);
    clock.advance(1);
    expect(await toTell()).toEqual([HAVELI]);
    await news.tell(HAVELI);
    expect(await toTell()).toEqual([]);
    expect(alerts).toHaveLength(1);

    people.now = staff({ admins: ['adm'] });
    clock.advance(STAFF_SHORT_LOOK_MS);
    expect(await toTell()).toEqual([HAVELI]);
    await news.tell(HAVELI);
    expect(alerts.slice(1)).toEqual([{ put: 'right', key: HAVELI }]);
    expect((await sees('adm')).map(({ title }) => title)).toEqual(['Haveli hub is short of staff']);
    expect(await toTell()).toEqual([]);
    clock.advance(STAFF_SHORT_EMAIL_WAIT_MS);
    expect(await toEmail()).toEqual(['adm']);
  });

  test('with nobody left to answer for it, no row of it stays, and more missing is the owner’s again', async () => {
    const { happens, people, alerts, items, sees } = await open();
    await happens(HAVELI, 1, hub());
    expect(await sees('adm')).toHaveLength(1);
    people.now = staff();
    for (const version of [2, 3]) {
      await happens(
        HAVELI,
        version,
        hub({ short: [{ role: 'deliveryPartner', has: 0, asked: version }] }),
      );
    }
    expect(await items.countDocuments()).toBe(0);
    expect(alerts.map((alert) => 'kind' in alert)).toEqual([false, true, true]);
  });

  test('with identity not answering nobody is told, and the news stays to be told', async () => {
    const { event, news, people, items, toTell } = await open();
    people.away = true;
    await event(HAVELI, 1, hub());
    await expect(news.tell(HAVELI)).rejects.toThrow('identity does not answer');
    expect(await items.countDocuments()).toBe(0);
    expect(await toTell()).toEqual([HAVELI]);
    people.away = false;
    await news.tell(HAVELI);
    expect(await items.countDocuments()).toBe(2);
  });

  test('one email for a person, with all their places, once each has had its time', async () => {
    const { happens, news, toEmail, emails, items } = await open();
    await happens(HAVELI, 1, hub());
    clock.advance(60_000);
    await happens(MULSHI, 1, mulshi());
    clock.advance(STAFF_SHORT_EMAIL_WAIT_MS - 60_001);
    expect(await toEmail()).toEqual([]);
    await news.email('adm');
    expect(emails).toEqual([]);

    clock.advance(1);
    expect(await toEmail()).toEqual(['adm', 'sup']);
    await news.email('adm');
    await news.email('sup');
    expect(emails).toEqual([
      {
        id: expect.stringMatching(/^[a-f0-9]{24}$/) as string,
        line: 'other',
        template: 'staffShort@1',
        app: 'admin',
        recipient: { kind: 'account', accountId: 'adm' },
        params: { app: 'admin', places: 'Haveli hub\nMulshi hub', more: 0 },
        dayOnly: true,
      },
      expect.objectContaining({
        app: 'super-admin',
        recipient: { kind: 'account', accountId: 'sup' },
      }),
    ]);
    // Once: the same job again sends nothing.
    expect(await toEmail()).toEqual([]);
    await news.email('adm');
    expect(emails).toHaveLength(2);
    expect(await items.countDocuments({ 'place.emailDue': true })).toBe(0);
  });

  test('at night the row is there at once, and the email waits for the morning', async () => {
    const { happens, news, toEmail, emails, sees } = await open();
    clock.set(NIGHT);
    await happens(HAVELI, 1, hub());
    clock.advance(STAFF_SHORT_EMAIL_WAIT_MS);
    expect(await sees('adm')).toHaveLength(1);
    expect(await toEmail()).toEqual([]);
    await news.email('adm');
    expect(emails).toEqual([]);
    clock.set(MORNING);
    expect(await toEmail()).toEqual(['adm', 'sup']);
    await news.email('adm');
    expect(emails).toHaveLength(1);
  });

  test('an email says at its send only what is still so: the places still short, and still theirs', async () => {
    const { happens, event, news, emails, people, items } = await open();
    await happens(HAVELI, 1, hub());
    await happens(MULSHI, 1, mulshi());
    clock.advance(STAFF_SHORT_EMAIL_WAIT_MS);
    await news.email('adm');
    await news.email('sup');
    const says = async (at: number) => {
      const { id = '', app, recipient } = emails[at] ?? { app: 'admin', recipient: undefined };
      const accountId = recipient?.kind === 'account' ? recipient.accountId : '';
      return (await news.emailParams({ id, accountId, app }))?.['places'] ?? null;
    };
    expect(await says(0)).toBe('Haveli hub\nMulshi hub');
    await event(HAVELI, 2, hub({ short: [] }));
    expect(await says(0)).toBe('Mulshi hub');

    // Another Admin since: the one before hears no more of it.
    people.now = staff({ admins: ['new'], superAdmins: ['sup'] });
    expect(await says(0)).toBeNull();
    expect(await says(1)).toBe('Mulshi hub');
    await event(MULSHI, 2, hub({ short: [] }));
    expect(await says(1)).toBeNull();
    await items.deleteMany({});
    expect(await says(1)).toBeNull();
  });

  test('whoever stood in for an empty level has their email, though that level has somebody by then', async () => {
    const { happens, news, emails, people } = await open();
    people.now = staff({ stateAdmins: ['sta'] });
    clock.set(NIGHT);
    await happens(HAVELI, 1, hub());
    await happens(PUNE, 1, warehouse());
    people.now = staff({ superAdmins: ['sup'], stateAdmins: ['sta'] });
    clock.set(MORNING);
    await news.email('sta');
    expect(
      await news.emailParams({
        id: emails[0]?.id ?? '',
        accountId: 'sta',
        app: 'super-admin',
      }),
    ).toEqual({ app: 'super-admin', places: 'Haveli hub\nPune warehouse', more: 0 });
    // An Admin never answers for a warehouse.
    people.now = staff({ admins: ['sta'] });
    expect(
      await news.emailParams({ id: emails[0]?.id ?? '', accountId: 'sta', app: 'super-admin' }),
    ).toMatchObject({ places: 'Haveli hub' });
  });

  test('a run that stopped after it took an email goes on with the same one', async () => {
    const { happens, news, items, emails, people } = await open();
    people.now = staff({ admins: ['adm'] });
    await happens(HAVELI, 1, hub());
    clock.advance(STAFF_SHORT_EMAIL_WAIT_MS);
    await news.email('adm');
    // As if it had stopped before it wrote that the email went, with another place told since.
    await items.updateMany({}, { $set: { 'place.emailDue': true } });
    await happens(MULSHI, 1, mulshi());
    clock.advance(STAFF_SHORT_EMAIL_WAIT_MS);
    await news.email('adm');
    await news.email('adm');
    expect(emails.map(({ params }) => params['places'])).toEqual([
      'Haveli hub',
      'Haveli hub',
      'Mulshi hub',
    ]);
    // The first two are one email: the queue takes an id once.
    expect(emails[1]?.id).toBe(emails[0]?.id);
    expect(emails[2]?.id).not.toBe(emails[0]?.id);
  });

  test('it reads by its indexes, and so do the alerts by their fingerprint', async () => {
    const { db, items, happens } = await open();
    await happens(HAVELI, 1, hub());
    const notRight = { $exists: false };
    for (const query of [
      { name: 'items.ofSite', filter: { 'place.siteId': HAVELI, 'place.resolvedAt': notRight } },
      { name: 'items.due', filter: { 'place.emailDue': true, createdAt: { $lte: clock.now() } } },
      {
        name: 'items.dueOf',
        filter: { accountId: 'adm', 'place.emailDue': true },
        sort: { _id: 1 },
        limit: 100,
      },
      {
        name: 'items.ofEmail',
        filter: { accountId: 'adm', 'place.emailId': new ObjectId(), 'place.resolvedAt': notRight },
        sort: { _id: 1 },
        limit: 100,
      },
      {
        name: 'items.ofFingerprint',
        filter: { 'alert.fingerprint': 'one', 'alert.resolvedAt': notRight },
        sort: { _id: -1 },
      },
    ]) {
      expect(await queryPlanProblems(db.collection(INBOX), query), query.name).toEqual([]);
    }
    // By the fingerprint itself: a walk of every item by its id has no stage that the guard refuses.
    const plan = JSON.stringify(
      await items.find({ 'alert.fingerprint': 'one' }).sort({ _id: -1 }).explain('queryPlanner'),
    );
    expect(plan).toContain('alertFingerprintSet_id');
  });

  test('a job with an id that is not a site’s is an error', async () => {
    const { news } = await open();
    await expect(news.tell('not-an-id')).rejects.toThrow(RangeError);
  });
});
