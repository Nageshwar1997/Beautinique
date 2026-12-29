// A hub or a main warehouse that has fewer staff than the list asks for (D-022, D-549): once its area
// is on and it has been short for 30 minutes, `logistics.staffShort.changed` tells notify, once for
// each shortfall, and again only when it grows. What was last told is on the site's own record. As
// the staff is whole again, or the area is turned off, one more event puts the news right.
import {
  cancelTimer,
  onTimer,
  scheduleTimer,
  TIMERS_COLLECTION,
  type Outbox,
  type TimerHandler,
} from '@beautinique/backend-events';
import { timeOf } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import {
  STAFF_SHORT_MINUTES,
  staffShortChangedEvent,
  type StaffPlan,
  type StaffRole,
} from '@beautinique/shared-contracts';
import type { ClientSession, Collection, Db, Filter } from 'mongodb';

import type { ChangeFrom, HubRecord, SwitchRecord, WarehouseRecord } from './areas.ts';
import { SYSTEM_ACTOR } from './audit-entry.ts';

/** The timer that looks at the staff: of one place, or of every place that is on. */
export const STAFF_SHORT_TIMER = 'logistics.staffShort.tell';

/** How long a site is short before anyone is told. */
export const STAFF_SHORT_MS = STAFF_SHORT_MINUTES * 60_000;

/** The most places one run looks at: the rest at the next tick, a minute on. */
export const STAFF_SHORT_BATCH = 100;

/** The levels of a place with a roster: a sub-district has a hub, a district a main warehouse. */
export type SiteLevel = 'subDistrict' | 'district';

/** What a roster lacks, as `staffShortOf` counts it. */
export type Short = readonly { role: StaffRole; has: number; asked: number }[];

type Missing = Partial<Record<StaffRole, number>>;

/** What was last told of a site's staff, on the site's record. */
export interface ToldShort {
  /** How many of each role were missing; `null` once that is put right. */
  missing: Missing | null;
  /** The version of its last event, so that notify has them in order. */
  version: number;
}

export type SiteRecord = HubRecord | WarehouseRecord;

export interface StaffShortOptions {
  db: Db;
  clock: Clock;
  outbox: Outbox;
  switches: Collection<SwitchRecord>;
  hubs: Collection<HubRecord>;
  warehouses: Collection<WarehouseRecord>;
  planOf: (session?: ClientSession) => Promise<StaffPlan>;
  shortOf: (level: SiteLevel, site: SiteRecord, plan: StaffPlan) => Short;
}

export interface StaffShort {
  /** In the transaction of a save that changed a site's record: its time starts, or its news ends. */
  saved(
    session: ClientSession,
    site: { level: SiteLevel; before: SiteRecord | null; after: SiteRecord },
    from: ChangeFrom,
  ): Promise<void>;
  /** In the transaction that keeps a closing area open: a short staff has its half hour anew. */
  keptOpen(session: ClientSession, level: SiteLevel, code: number): Promise<void>;
  /** In the transaction that turns an area off: nothing is asked of its staff any more. */
  off(session: ClientSession, level: SiteLevel, code: number, from: ChangeFrom): Promise<void>;
  /** In the transaction of an import that moved a site's place: its news is of the new place now. */
  moved(
    session: ClientSession,
    level: SiteLevel,
    site: SiteRecord,
    from: ChangeFrom,
  ): Promise<void>;
  /** In the transaction that changes the staff list. */
  planChanged(session: ClientSession, before: StaffPlan, after: StaffPlan): Promise<void>;
  /** At the service's start: a site that was short before any of this looked is told of too. */
  begin(): Promise<void>;
  readonly timer: TimerHandler;
}

/** Whether a role lacks more than was told: the only thing that is news (D-549 rule 2). */
const isNews = (told: Missing, short: Short): boolean =>
  short.some(({ role, has, asked }) => asked - has > (told[role] ?? 0));

const missingOf = (short: Short): Missing =>
  Object.fromEntries(short.map(({ role, has, asked }) => [role, asked - has]));

const toldOf = (site: SiteRecord): Missing => site.told?.missing ?? {};

/**
 * What a timer looks at, in its ref. `<level>:<code>` is one place. `plan` is every place that is
 * on, after the list asked for more; `whole` every place with news open, after it asked for fewer.
 * Those two go on from a place, `plan:<level>:<code>`, when one run is not enough.
 */
type Look =
  | { what: 'place'; level: SiteLevel; code: number }
  | { what: 'plan' | 'whole'; level: SiteLevel; after: number };

function lookOf(ref: string): Look {
  const [first, ...rest] = ref.split(':');
  if (first === 'plan' || first === 'whole') {
    const [level = 'subDistrict', after = '0'] = rest;
    return { what: first, level: level as SiteLevel, after: Number(after) };
  }
  return { what: 'place', level: first as SiteLevel, code: Number(rest[0]) };
}

const refOf = (level: SiteLevel, code: number) => `${level}:${String(code)}`;

export function createStaffShort(options: StaffShortOptions): StaffShort {
  const { db, clock, outbox, switches, hubs, warehouses, planOf, shortOf } = options;
  // One shape for both: the query differs only in the field of the place's code.
  const sitesOf = (level: SiteLevel) =>
    (level === 'subDistrict' ? hubs : warehouses) as unknown as Collection<SiteRecord>;
  const codeField = (level: SiteLevel) =>
    level === 'subDistrict' ? 'subDistrictCode' : 'districtCode';
  const codeOf = (level: SiteLevel, site: SiteRecord): number =>
    level === 'subDistrict' ? (site as HubRecord).subDistrictCode : site.districtCode;
  const openSites = (level: SiteLevel, codes: unknown, more: object = {}) =>
    ({ [codeField(level)]: codes, archived: false, ...more }) as Filter<SiteRecord>;

  const schedule = (session: ClientSession | undefined, ref: string, dueAt: Date) =>
    scheduleTimer(
      db,
      { kind: STAFF_SHORT_TIMER, ref, dueAt },
      session === undefined ? {} : { session },
    );
  const inHalfAnHour = () => new Date(clock.now().getTime() + STAFF_SHORT_MS);

  async function isOn(session: ClientSession, level: SiteLevel, code: number): Promise<boolean> {
    return (await switches.findOne({ _id: refOf(level, code) }, { session }))?.on === true;
  }

  /** Writes what is told now, and its event. */
  async function tell(
    session: ClientSession,
    level: SiteLevel,
    site: SiteRecord,
    short: Short,
    from: ChangeFrom,
  ): Promise<void> {
    const version = (site.told?.version ?? 0) + 1;
    const told: ToldShort = { missing: short.length === 0 ? null : missingOf(short), version };
    await sitesOf(level).updateOne({ _id: site._id }, { $set: { told } }, { session });
    await outbox.append(db, session, staffShortChangedEvent, {
      aggregate: {
        type: level === 'subDistrict' ? 'hub' : 'warehouse',
        id: site._id.toHexString(),
        version,
      },
      actor: from.actor,
      correlationId: from.cause,
      causationId: from.cause,
      data: {
        site: level === 'subDistrict' ? 'hub' : 'warehouse',
        name: site.name,
        stateCode: site.stateCode,
        districtCode: site.districtCode,
        subDistrictCode: level === 'subDistrict' ? codeOf(level, site) : null,
        short: [...short],
      },
    });
  }

  /**
   * Puts right what was told, as far as it is: with nothing missing any more, the news ends. A role
   * with fewer missing than was told keeps the lower count, so one that leaves again is news again.
   */
  async function settle(
    session: ClientSession,
    level: SiteLevel,
    site: SiteRecord,
    short: Short,
    from: ChangeFrom,
  ): Promise<void> {
    const told = site.told;
    if (told === undefined || told.missing === null) return;
    if (short.length === 0) {
      await tell(session, level, site, short, from);
      return;
    }
    const now = missingOf(short);
    const missing: Missing = {};
    let lower = false;
    for (const [role, count] of Object.entries(told.missing) as [StaffRole, number][]) {
      const left = Math.min(count, now[role] ?? 0);
      if (left < count) lower = true;
      if (left > 0) missing[role] = left;
    }
    if (!lower) return;
    await sitesOf(level).updateOne(
      { _id: site._id },
      { $set: { 'told.missing': missing } as never },
      { session },
    );
  }

  /**
   * The open site of a place whose switch is turned. It is written, not only read, so whatever else
   * looks at the switch and writes the site in the same moment conflicts, and one of the two runs
   * again: a save of the roster that saw the area closing and started no time, or a timer that saw it
   * on and tells of it.
   */
  const markSite = (
    session: ClientSession,
    level: SiteLevel,
    code: number,
    mark: 'lastOnAt' | 'lastOffAt',
  ) =>
    sitesOf(level).findOneAndUpdate(
      openSites(level, code),
      { $set: { [mark]: clock.now() } as never },
      { session, returnDocument: 'after' },
    );

  /** The places a run takes: the next ones after a code, in the order of their codes. */
  async function placesOf(
    look: Extract<Look, { after: number }>,
    session: ClientSession,
  ): Promise<{ site: SiteRecord; on: boolean }[]> {
    const { what, level, after } = look;
    const sorted = { session, sort: { [codeField(level)]: 1 }, limit: STAFF_SHORT_BATCH } as const;
    if (what === 'whole') {
      const told = openSites(level, { $gt: after }, { 'told.missing': { $type: 'object' } });
      const sites = await sitesOf(level).find(told, sorted).toArray();
      return sites.map((site) => ({ site, on: false }));
    }
    const on = await switches
      .find({ on: true, level }, { session, projection: { code: 1 } })
      .toArray();
    const codes = on.map((record) => record.code).filter((code) => code > after);
    const sites = await sitesOf(level)
      .find(openSites(level, { $in: codes }), sorted)
      .toArray();
    // A place with a time of its own is not looked at before that time is up.
    const own = await db
      .collection(TIMERS_COLLECTION)
      .find(
        {
          kind: STAFF_SHORT_TIMER,
          ref: { $in: sites.map((site) => refOf(level, codeOf(level, site))) },
          status: 'pending',
        },
        { session, projection: { ref: 1 } },
      )
      .toArray();
    const waiting = new Set(own.map((timer) => String(timer['ref'])));
    return sites.map((site) => ({ site, on: !waiting.has(refOf(level, codeOf(level, site))) }));
  }

  const timer = onTimer(STAFF_SHORT_TIMER, async (due, { session }) => {
    const look = lookOf(due.ref);
    const from: ChangeFrom = { actor: SYSTEM_ACTOR, cause: `timer-${due._id.toHexString()}` };
    const plan = await planOf(session);
    const lookAt = async (site: SiteRecord, on: boolean) => {
      const short = shortOf(look.level, site, plan);
      if (on && isNews(toldOf(site), short)) await tell(session, look.level, site, short, from);
      else await settle(session, look.level, site, short, from);
    };
    if (look.what === 'place') {
      const site = await sitesOf(look.level).findOne(openSites(look.level, look.code), { session });
      if (site !== null) await lookAt(site, await isOn(session, look.level, look.code));
      return;
    }
    const places = await placesOf(look, session);
    for (const { site, on } of places) await lookAt(site, on);
    const last = places.at(-1);
    if (last !== undefined && places.length === STAFF_SHORT_BATCH) {
      const next = refOf(look.level, codeOf(look.level, last.site));
      await schedule(session, `${look.what}:${next}`, clock.now());
    } else if (look.level === 'subDistrict') {
      // The hubs are done: the warehouses.
      await schedule(session, `${look.what}:${refOf('district', 0)}`, clock.now());
    }
  });

  return {
    timer,

    async saved(session, { level, before, after }, from) {
      const code = codeOf(level, after);
      const plan = await planOf(session);
      const short = shortOf(level, after, plan);
      const told = toldOf(after);
      await settle(session, level, after, short, from);
      if (!isNews(told, short)) {
        await cancelTimer(db, { kind: STAFF_SHORT_TIMER, ref: refOf(level, code) }, { session });
        return;
      }
      // Short before this save too: its time runs already, and a save does not start it again.
      if (before !== null && isNews(told, shortOf(level, before, plan))) return;
      // An area that is off is asked for a whole staff as it goes on, so nobody is told.
      if (await isOn(session, level, code)) {
        await schedule(session, refOf(level, code), inHalfAnHour());
      }
    },

    async keptOpen(session, level, code) {
      const site = await markSite(session, level, code, 'lastOnAt');
      if (site === null) return;
      if (isNews(toldOf(site), shortOf(level, site, await planOf(session)))) {
        await schedule(session, refOf(level, code), inHalfAnHour());
      }
    },

    async off(session, level, code, from) {
      const site = await markSite(session, level, code, 'lastOffAt');
      if (site !== null) await settle(session, level, site, [], from);
    },

    async moved(session, level, site, from) {
      if (Object.keys(toldOf(site)).length === 0) return;
      const short = shortOf(level, site, await planOf(session));
      if (short.length > 0) await tell(session, level, site, short, from);
    },

    async planChanged(session, before, after) {
      const counts = (plan: StaffPlan): Missing => ({ ...plan.hub, ...plan.warehouse });
      const asked = counts(before);
      const roles = Object.entries(counts(after)) as [StaffRole, number][];
      // Asked for more once more within the half hour, it runs from the last change: the list is still
      // being made, and who is told of it is told once.
      if (roles.some(([role, count]) => count > (asked[role] ?? 0))) {
        await schedule(session, 'plan', inHalfAnHour());
      }
      if (roles.some(([role, count]) => count < (asked[role] ?? 0))) {
        await schedule(session, 'whole', clock.now());
      }
    },

    async begin() {
      const waiting = await db
        .collection(TIMERS_COLLECTION)
        .findOne({ kind: STAFF_SHORT_TIMER, status: 'pending' }, timeOf());
      // One that waits is a shortfall whose time still runs: the look at all comes with a later start.
      if (waiting === null) await schedule(undefined, 'plan', clock.now());
    },
  };
}
