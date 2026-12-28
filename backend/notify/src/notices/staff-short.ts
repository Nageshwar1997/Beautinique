// The news that a hub or a main warehouse is short of staff (D-022, D-549): in the inbox of who answers
// for it as it comes, and by day in one email for a person with all their places. The event only
// records what is to be told: who answers for the place is identity's to say, which no event's
// transaction may ask, so a job tells it. Each place has one row in an inbox: more missing takes the
// row's place, and once it is put right the same row says "Resolved".
import { defineJob, type JobKind } from '@beautinique/backend-events';
import { defineCollection, QUERY_MAX_TIME_MS, withTransaction } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import type { App, AreaLevel, StaffRole, StaffSite } from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';

import type { Alerts } from '../alerts/alerts.ts';
import type {
  FreshParams,
  PlaceStaff,
  QueuedEmail,
  RecipientResolver,
  StaffedPlace,
} from '../email/queued.ts';
import type { Inbox } from '../inbox/inbox.ts';
import { INBOX, type InboxItem } from '../inbox/records.ts';
import { staffShortEmailTemplate, staffShortParamsOf } from '../templates/staff-short.ts';
import { isNoticeTime } from './hours.ts';

export const STAFF_SHORTS = 'staff_shorts';

/** Tells who answers for a place: its job's id is `notify.staffShort.tell.<the site's id>`. */
export const STAFF_SHORT_TELL_JOB = 'notify.staffShort.tell';
/** Sends a person their one email: its job's id is `notify.staffShort.email.<their account's id>`. */
export const STAFF_SHORT_EMAIL_JOB = 'notify.staffShort.email';

/**
 * How long a person's email waits for more of their places: a change of Master's staff list is told
 * place by place, over a few minutes.
 */
export const STAFF_SHORT_EMAIL_WAIT_MS = 5 * 60_000;

/** How often identity is asked again of a place that nobody answers for, until somebody does. */
export const STAFF_SHORT_LOOK_MS = 5 * 60_000;

/** The most places one email is about: as many as identity is asked of at once. */
export const STAFF_SHORT_EMAIL_PLACES = 100;

const DAY_MS = 24 * 60 * 60_000;
/** How long news waits to be told at the most; the ticker tells it within a minute. */
const SHORT_KEEP_MS = 30 * DAY_MS;

/** What logistics' event says of a site (`staffShortChangedEvent`). */
export interface ShortSite extends StaffedPlace {
  site: StaffSite;
  name: string;
  /** What it lacks; nothing once that is put right. */
  short: readonly { role: StaffRole; has: number; asked: number }[];
}

/** A site's news that is still to be told; it goes once it is. */
export interface StaffShortRecord extends ShortSite {
  /** The site's id. */
  _id: ObjectId;
  /** The version of its event: a job never tells of an older one. */
  version: number;
  /** Nobody answered for it at the last look: when to look again. */
  lookAt?: Date;
  createdAt: Date;
  expireAt: Date;
}

export const staffShortsCollection = defineCollection({
  name: STAFF_SHORTS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: [
      'site',
      'name',
      'stateCode',
      'districtCode',
      'subDistrictCode',
      'short',
      'version',
      'createdAt',
      'expireAt',
    ],
    properties: {
      site: { enum: ['hub', 'warehouse'] },
      name: { bsonType: 'string' },
      stateCode: { bsonType: 'int' },
      districtCode: { bsonType: 'int' },
      subDistrictCode: { bsonType: ['int', 'null'] },
      short: { bsonType: 'array' },
      version: { bsonType: 'int', minimum: 1 },
      lookAt: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 }],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: { none: 'Only a place and the counts of its staff, with no account in them.' },
});

export interface Told {
  accountId: string;
  app: 'admin' | 'super-admin';
}

/**
 * Who is told of a place (D-549 rule 3): who can put it right, and who is right above them. A hub's
 * Admins and its district's Super Admins; a warehouse's Super Admins and its state's State Admins.
 * Where a level has nobody, the next one above stands in.
 */
export function toldOf(site: StaffSite, staff: PlaceStaff): Told[] {
  const levels = [
    staff.admins.map((accountId): Told => ({ accountId, app: 'admin' })),
    staff.superAdmins.map((accountId): Told => ({ accountId, app: 'super-admin' })),
    staff.stateAdmins.map((accountId): Told => ({ accountId, app: 'super-admin' })),
  ];
  const wanted = site === 'hub' ? [0, 1] : [1, 2];
  const told = new Map<string, Told>();
  for (const from of wanted) {
    const first = levels.slice(from).find((level) => level.length > 0) ?? [];
    for (const one of first) told.set(one.accountId, one);
  }
  return [...told.values()];
}

/**
 * Whether a person who was told of a place still answers for it, at any level that may be told: whoever
 * stood in for an empty level has their email too when somebody has that level since, for the new one
 * was told nothing.
 */
const answersFor = (accountId: string, site: StaffSite, staff: PlaceStaff): boolean =>
  [...(site === 'hub' ? staff.admins : []), ...staff.superAdmins, ...staff.stateAdmins].includes(
    accountId,
  );

/** The place whose page has a site. */
const placeOf = (site: ShortSite): { level: AreaLevel; code: number } =>
  site.subDistrictCode === null
    ? { level: 'district', code: site.districtCode }
    : { level: 'subDistrict', code: site.subDistrictCode };

export interface StaffShortOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  inbox: Pick<Inbox, 'addForAccount'>;
  areaStaff: RecipientResolver['areaStaff'];
  alerts: Pick<Alerts, 'raise' | 'resolve'>;
  queueEmail: (email: QueuedEmail) => Promise<string>;
}

export function createStaffShortNews(options: StaffShortOptions) {
  const { client, db, clock, inbox, areaStaff, alerts, queueEmail } = options;
  const items = db.collection<InboxItem>(INBOX);
  const shorts = db.collection<StaffShortRecord>(STAFF_SHORTS);
  const opts = { maxTimeMS: QUERY_MAX_TIME_MS };

  /** Takes a site's event, in its transaction: what is put right is so at once in every inbox. */
  async function changed(
    siteId: string,
    version: number,
    site: ShortSite,
    session: ClientSession,
  ): Promise<void> {
    const now = clock.now();
    if (site.short.length === 0) {
      await items.updateMany(
        { 'place.siteId': siteId, 'place.resolvedAt': { $exists: false } },
        { $set: { 'place.resolvedAt': now, 'place.emailDue': false } },
        { session },
      );
    }
    await shorts.replaceOne(
      { _id: new ObjectId(siteId) },
      { ...site, version, createdAt: now, expireAt: new Date(now.getTime() + SHORT_KEEP_MS) },
      { session, upsert: true },
    );
  }

  /** Puts a site's news in the inbox of each who answers for it, in the place of what they had. */
  async function tell(siteId: string): Promise<void> {
    if (!ObjectId.isValid(siteId)) {
      throw new RangeError("A place's job has an id that is not a site's.");
    }
    const _id = new ObjectId(siteId);
    const record = await shorts.findOne({ _id }, opts);
    if (record === null) return;
    const isShort = record.short.length > 0;
    const { stateCode, districtCode, subDistrictCode } = record;
    const [staff] = isShort ? await areaStaff([{ stateCode, districtCode, subDistrictCode }]) : [];
    const people = staff === undefined ? [] : toldOf(record.site, staff);

    // Nobody answers for it: the owner does (D-549 rule 3), who is told once, and it is looked at again
    // until somebody does. Both are safe to do again after a crash.
    const noOne = isShort && people.length === 0;
    const alert = {
      kind: 'logistics.staffShort.noOne',
      service: 'logistics',
      key: siteId,
    } as const;
    if (noOne) {
      if (record.lookAt === undefined) {
        await alerts.raise({
          ...alert,
          details: {
            site: record.site,
            state: stateCode,
            district: districtCode,
            ...(subDistrictCode === null ? {} : { subDistrict: subDistrictCode }),
          },
        });
      }
    } else {
      await alerts.resolve(alert);
    }

    await withTransaction(
      client,
      async (session) => {
        // A newer event of the site, or another process, has it: that one tells.
        const its = { _id, version: record.version };
        if (noOne) {
          const now = clock.now().getTime();
          const next = {
            lookAt: new Date(now + STAFF_SHORT_LOOK_MS),
            expireAt: new Date(now + SHORT_KEEP_MS),
          };
          const kept = await shorts.updateOne(its, { $set: next }, { session });
          if (kept.matchedCount === 0) return;
        } else {
          const taken = await shorts.deleteOne(its, { session });
          if (taken.deletedCount === 0 || !isShort) return;
        }
        await items.deleteMany(
          { 'place.siteId': siteId, 'place.resolvedAt': { $exists: false } },
          { session },
        );
        for (const { accountId, app } of people) {
          await inbox.addForAccount(
            {
              accountId,
              app,
              template: staffShortEmailTemplate.id,
              params: {
                site: record.site,
                name: record.name,
                ...Object.fromEntries(
                  record.short.map(({ role, has, asked }) => [
                    role,
                    `${String(has)}/${String(asked)}`,
                  ]),
                ),
              },
            },
            {
              session,
              place: { siteId, ...placeOf(record), stateCode, districtCode, emailDue: true },
            },
          );
        }
      },
      { clock },
    );
  }

  /** The values of a person's email about some of their items. */
  const paramsOf = (app: App, its: readonly InboxItem[]): QueuedEmail['params'] => ({
    ...staffShortParamsOf(
      app === 'admin' ? 'admin' : 'super-admin',
      its.map((item) => String(item.params['name'])),
    ),
  });
  const dueBefore = () => new Date(clock.now().getTime() - STAFF_SHORT_EMAIL_WAIT_MS);

  /**
   * Sends a person one email about all their places that are still short, by day only. The items take
   * the email's id before it is asked for, so a crash between the two never makes it two emails.
   */
  async function email(accountId: string): Promise<void> {
    if (!isNoticeTime(clock.now())) return;
    const due = await items
      .find(
        { accountId, 'place.emailDue': true },
        { ...opts, sort: { _id: 1 }, limit: STAFF_SHORT_EMAIL_PLACES },
      )
      .toArray();
    const [first] = due;
    if (first === undefined || first.createdAt > dueBefore()) return;

    // Those a run before this one had taken when it stopped, or all of them.
    const emailId = first.place?.emailId ?? new ObjectId();
    const its = due.filter(({ place }) =>
      first.place?.emailId === undefined
        ? place?.emailId === undefined
        : place?.emailId?.equals(emailId) === true,
    );
    const ids = its.map((item) => item._id);
    await items.updateMany(
      { _id: { $in: ids }, 'place.emailDue': true },
      { $set: { 'place.emailId': emailId } },
      opts,
    );
    const app = first.app === 'admin' ? 'admin' : 'super-admin';
    await queueEmail({
      id: emailId.toHexString(),
      line: 'other',
      template: staffShortEmailTemplate.id,
      app,
      recipient: { kind: 'account', accountId },
      params: paramsOf(app, its),
      dayOnly: true,
    });
    await items.updateMany({ _id: { $in: ids } }, { $set: { 'place.emailDue': false } }, opts);
  }

  /**
   * What an email says at its send: the places that are still short, of those it was asked for, and that
   * the person still answers for; `null` with none left. It may have waited the night, or for days.
   */
  const emailParams: FreshParams = async ({ id, accountId, app }) => {
    const its = await items
      .find(
        {
          accountId,
          'place.emailId': new ObjectId(id),
          'place.resolvedAt': { $exists: false },
        },
        { ...opts, sort: { _id: 1 }, limit: STAFF_SHORT_EMAIL_PLACES },
      )
      .toArray();
    if (its.length === 0) return null;
    const staff = await areaStaff(
      its.flatMap(({ place }) =>
        place === undefined
          ? []
          : [
              {
                stateCode: place.stateCode,
                districtCode: place.districtCode,
                subDistrictCode: place.level === 'subDistrict' ? place.code : null,
              },
            ],
      ),
    );
    const still = its.filter((item, at) => {
      const of = staff[at];
      const site = item.params['site'] === 'hub' ? 'hub' : 'warehouse';
      return of !== undefined && answersFor(accountId, site, of);
    });
    return still.length === 0 ? null : paramsOf(app, still);
  };

  const tellKind: JobKind = defineJob({
    name: STAFF_SHORT_TELL_JOB,
    queue: 'light',
    async pending(pendingDb, limit) {
      const waiting = await pendingDb
        .collection<StaffShortRecord>(STAFF_SHORTS)
        .find(
          { $or: [{ lookAt: { $exists: false } }, { lookAt: { $lte: clock.now() } }] },
          { ...opts, projection: { _id: 1 }, sort: { _id: 1 }, limit },
        )
        .toArray();
      return waiting.map((record) => record._id.toHexString());
    },
    run: tell,
  });

  const emailKind: JobKind = defineJob({
    name: STAFF_SHORT_EMAIL_JOB,
    queue: 'light',
    async pending(pendingDb, limit) {
      if (!isNoticeTime(clock.now())) return [];
      const owed = await pendingDb
        .collection<InboxItem>(INBOX)
        .aggregate<{ _id: string }>(
          [
            { $match: { 'place.emailDue': true, createdAt: { $lte: dueBefore() } } },
            { $group: { _id: '$accountId' } },
            { $sort: { _id: 1 } },
            { $limit: limit },
          ],
          opts,
        )
        .toArray();
      return owed.map(({ _id }) => _id);
    },
    run: email,
  });

  return { changed, tell, email, emailParams, kinds: [tellKind, emailKind] };
}

export type StaffShortNews = ReturnType<typeof createStaffShortNews>;
