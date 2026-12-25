// The waitlist of the pincodes not served yet (TASK 10 §3.5, AC-LOGISTICS-13, D-541 rules 1, 3 and 4):
// a customer joins, leaves and reads their own; once a pincode has been live for 30 minutes without
// a stop, each of its entries gives one `logistics.waitlist.opened` and is done; and Master sees how
// many wait, district by district, as counts only.
import {
  onTimer,
  scheduleTimer,
  type Outbox,
  type TimerHandler,
} from '@beautinique/backend-events';
import { isDuplicateKey, timeOf } from '@beautinique/backend-mongo';
import { AppError, notFound } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  logisticsErrors,
  WAITLIST_PINCODES_MAX,
  waitlistOpenedEvent,
  type MyWaitlist,
  type PlaceRef,
  type WaitlistDistrict,
  type WaitlistEntry,
  type WaitlistPincode,
  type WaitlistSummary,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db } from 'mongodb';

import type { Areas, Reach } from './areas.ts';
import { SYSTEM_ACTOR } from './audit-entry.ts';
import { liveSinceOf } from './live.ts';
import { stateOfRecords, subDistrictsByCode } from './pincode-reads.ts';
import type { Pincodes } from './pincodes.ts';
import { PINCODES, STATES, type PincodeRecord, type StateRecord } from './places.ts';
import { byState } from './state-primaries.ts';
import {
  readWaiting,
  WAITLIST,
  WAITLIST_OPEN_MS,
  WAITLIST_TIMER,
  waitlistMatch,
  type WaitedPincode,
  type WaitlistRecord,
} from './waitlist-store.ts';

/** The most entries one run of the timer tells: the rest at the next tick, a minute on. */
export const WAITLIST_BATCH = 200;

export interface Waitlist {
  mine(accountId: string): Promise<MyWaitlist>;
  /** One entry a pincode; the same pincode again only moves to the state given. */
  join(accountId: string, pincode: string, stateCode: number): Promise<MyWaitlist>;
  leave(accountId: string, pincode: string): Promise<void>;
  summary(): Promise<WaitlistSummary>;
  district(code: number, reach: Reach): Promise<WaitlistDistrict>;
  /** Tells who waited for a pincode that has been live long enough. */
  readonly timer: TimerHandler;
}

export interface WaitlistOptions {
  db: Db;
  clock: Clock;
  outbox: Outbox;
  areas: Areas;
  pincodes: Pincodes;
}

const appError = (code: keyof typeof logisticsErrors, message: string): AppError =>
  new AppError({ status: logisticsErrors[code], code, message });

/** The most waited first; the lower code or pincode on a tie, so the order is always the same. */
const byPeople =
  <T>(peopleOf: (one: T) => number, tieOf: (one: T) => string | number) =>
  (a: T, b: T) => {
    const people = peopleOf(b) - peopleOf(a);
    if (people !== 0) return people;
    return tieOf(a) < tieOf(b) ? -1 : 1;
  };

const pincodeView = ({ pincode, people, recent }: WaitedPincode): WaitlistPincode => ({
  pincode,
  people,
  recent,
});

const byPincodePeople = byPeople<WaitlistPincode>(
  (one) => one.people,
  (one) => one.pincode,
);

export function createWaitlist({ db, clock, outbox, areas, pincodes }: WaitlistOptions): Waitlist {
  const waitlist = db.collection<WaitlistRecord>(WAITLIST);

  async function stateNames(codes: Iterable<number>): Promise<(code: number) => PlaceRef> {
    const records = await db
      .collection<StateRecord>(STATES)
      .find({ _id: { $in: [...new Set(codes)] } }, { projection: { name: 1 }, ...timeOf() })
      .toArray();
    const names = new Map(records.map((record) => [record._id, record.name]));
    return (code) => ({ code, name: names.get(code) ?? '' });
  }

  async function mine(accountId: string): Promise<MyWaitlist> {
    const entries = await waitlist
      .find({ accountId }, timeOf())
      .sort({ joinedAt: 1, _id: 1 })
      .toArray();
    const stateRef = await stateNames(entries.map((entry) => entry.stateCode));
    // The public check says a place in words and whether it is served; five entries at the most.
    const items = await Promise.all(
      entries.map(async (entry): Promise<WaitlistEntry> => {
        const check = await pincodes.check(entry.pincode);
        const inState =
          check.status === 'known'
            ? check.states.find((one) => one.state.code === entry.stateCode)
            : undefined;
        return {
          pincode: entry.pincode,
          state: stateRef(entry.stateCode),
          place: inState?.place ?? null,
          joinedAt: entry.joinedAt.toISOString(),
          available: inState?.available ?? false,
        };
      }),
    );
    return { items };
  }

  /** Writes a new entry in the account's first free slot; `false` when another join took it. */
  async function insert(accountId: string, pincode: string, stateCode: number): Promise<boolean> {
    const taken = new Set(
      (await waitlist.find({ accountId }, { projection: { slot: 1 }, ...timeOf() }).toArray()).map(
        (entry) => entry.slot,
      ),
    );
    let slot = 1;
    while (taken.has(slot)) slot += 1;
    if (slot > WAITLIST_PINCODES_MAX) {
      throw appError(
        'LOGISTICS_WAITLIST_FULL',
        `You already wait for ${String(WAITLIST_PINCODES_MAX)} pincodes. Remove one to add another.`,
      );
    }
    try {
      await waitlist.insertOne({
        _id: new ObjectId(),
        accountId,
        pincode,
        stateCode,
        slot,
        joinedAt: clock.now(),
      });
      return true;
    } catch (thrown) {
      if (isDuplicateKey(thrown)) return false;
      throw thrown;
    }
  }

  /**
   * The waited pincodes of a filter that are live now, with since when: the later of its area's and
   * of its own last change, so a pincode moved to a live sub-district waits its 30 minutes too.
   */
  async function liveWaited(
    match: { stateCode?: number; pincode?: string },
    session: ClientSession,
  ): Promise<{ stateCode: number; pincode: string; since: Date }[]> {
    const waited = await waitlist
      .aggregate<{
        _id: { state: number; pincode: string };
      }>([{ $match: match }, { $group: { _id: { state: '$stateCode', pincode: '$pincode' } } }], {
        session,
      })
      .toArray();
    if (waited.length === 0) return [];
    const records = await db
      .collection<PincodeRecord>(PINCODES)
      .find(
        { _id: { $in: [...new Set(waited.map(({ _id }) => _id.pincode))] }, retired: false },
        { session },
      )
      .toArray();
    const stateOf = await stateOfRecords(db, records, session);
    const primaries = new Map(
      records.map((record) => [
        record._id,
        {
          changedAt: record.updatedAt,
          byState: new Map(byState(record, stateOf).map((entry) => [entry.state, entry.primary])),
        },
      ]),
    );
    const codes = [...primaries.values()].flatMap((record) =>
      [...record.byState.values()].filter((code) => code !== null),
    );
    const places = await subDistrictsByCode(db, codes, session);
    const liveSince = await liveSinceOf(
      db,
      waited.map(({ _id }) => _id.state),
      session,
    );
    return waited.flatMap(({ _id }) => {
      const record = primaries.get(_id.pincode);
      const place = places.get(record?.byState.get(_id.state) ?? 0);
      const since = place === undefined ? null : liveSince(place);
      if (record === undefined || since === null) return [];
      return [
        {
          stateCode: _id.state,
          pincode: _id.pincode,
          since: since > record.changedAt ? since : record.changedAt,
        },
      ];
    });
  }

  const timer = onTimer(WAITLIST_TIMER, async (due, { session }) => {
    const now = clock.now();
    const ripeBy = new Date(now.getTime() - WAITLIST_OPEN_MS);
    const live = await liveWaited(waitlistMatch(due.ref), session);
    const ripe = live.filter((one) => one.since <= ripeBy);
    let again: Date | null = null;
    if (ripe.length > 0) {
      const entries = await waitlist
        .find(
          { $or: ripe.map(({ stateCode, pincode }) => ({ stateCode, pincode })) },
          { session, limit: WAITLIST_BATCH },
        )
        .toArray();
      const cause = `timer-${due._id.toHexString()}`;
      for (const entry of entries) {
        await outbox.append(db, session, waitlistOpenedEvent, {
          aggregate: { type: 'waitlist', id: entry._id.toHexString(), version: 1 },
          actor: SYSTEM_ACTOR,
          correlationId: cause,
          causationId: cause,
          data: {
            accountId: entry.accountId,
            pincode: entry.pincode,
            stateCode: entry.stateCode,
          },
        });
      }
      // Told once: the entry is done with it, and its person may join again (D-541 rule 3).
      await waitlist.deleteMany({ _id: { $in: entries.map((entry) => entry._id) } }, { session });
      if (entries.length === WAITLIST_BATCH) again = now;
    }
    // One that is not live long enough yet: looked at again when the first of them will be.
    if (again === null && ripe.length < live.length) {
      const next = Math.min(
        ...live.filter((one) => one.since > ripeBy).map((one) => one.since.getTime()),
      );
      again = new Date(next + WAITLIST_OPEN_MS);
    }
    if (again !== null) {
      await scheduleTimer(db, { kind: WAITLIST_TIMER, ref: due.ref, dueAt: again }, { session });
    }
  });

  return {
    timer,
    mine,

    async join(accountId, pincode, stateCode) {
      const check = await pincodes.check(pincode);
      if (check.status === 'unknown') throw notFound();
      if (check.status === 'retired') {
        throw appError('LOGISTICS_PLACE_RETIRED', 'This pincode is no longer in use.');
      }
      const inState = check.states.find((one) => one.state.code === stateCode);
      if (inState === undefined) {
        throw appError('LOGISTICS_PINCODE_STATE', 'This pincode is not in that state.');
      }
      if (inState.available) {
        throw appError('LOGISTICS_WAITLIST_SERVED', 'We already deliver to this pincode.');
      }
      // Two joins at once may take the same slot: the later one takes the next, until it is in.
      for (let turn = 0; turn <= WAITLIST_PINCODES_MAX; turn += 1) {
        const moved = await waitlist.updateOne({ accountId, pincode }, { $set: { stateCode } });
        if (moved.matchedCount === 1 || (await insert(accountId, pincode, stateCode))) {
          return mine(accountId);
        }
      }
      throw new Error('The waitlist of an account kept changing.');
    },

    async leave(accountId, pincode) {
      await waitlist.deleteOne({ accountId, pincode });
    },

    async summary() {
      const waiting = await readWaiting(db, clock.now());
      const byDistrict = waiting.countBy((one) => one.districtCode);
      const unmapped = waiting.pincodes.filter((one) => one.districtCode === null);
      const unmappedByState = waiting.countBy((one) =>
        one.districtCode === null ? one.stateCode : null,
      );
      const views = await areas.districtsOf(
        [...byDistrict.keys()],
        new Map([...byDistrict].map(([code, count]) => [code, count.people])),
      );
      const stateRef = await stateNames([
        ...views.map((view) => view.stateCode),
        ...unmappedByState.keys(),
      ]);
      const [everyone] = await waitlist
        .aggregate<{ people: number }>(
          [{ $group: { _id: '$accountId' } }, { $count: 'people' }],
          timeOf(),
        )
        .toArray();
      return {
        people: everyone?.people ?? 0,
        pincodes: new Set(waiting.pincodes.map((one) => one.pincode)).size,
        districts: views
          .map((district) => ({
            state: stateRef(district.stateCode),
            district,
            recent: byDistrict.get(district.code)?.recent ?? 0,
            pincodes: byDistrict.get(district.code)?.pincodes ?? 0,
          }))
          .sort(
            byPeople(
              (one) => one.district.waiting,
              (one) => one.district.name,
            ),
          ),
        unmapped: [...unmappedByState]
          .map(([code, count]) => ({
            state: stateRef(code),
            people: count.people,
            recent: count.recent,
            pincodes: unmapped
              .filter((one) => one.stateCode === code)
              .map(pincodeView)
              .sort(byPincodePeople),
          }))
          .sort(
            byPeople(
              (one) => one.people,
              (one) => one.state.name,
            ),
          ),
      };
    },

    async district(code, reach) {
      const page = await areas.district(code, reach);
      const waiting = await readWaiting(db, clock.now(), [page.district.stateCode]);
      const here = waiting.pincodes.filter((one) => one.districtCode === code);
      const bySubDistrict = waiting.countBy((one) =>
        one.districtCode === code ? one.subDistrictCode : null,
      );
      return {
        state: { code: page.state.code, name: page.state.name },
        district: page.district,
        recent: waiting.countBy((one) => one.districtCode).get(code)?.recent ?? 0,
        subDistricts: page.subDistricts
          .flatMap((subDistrict) => {
            const count = bySubDistrict.get(subDistrict.code);
            if (count === undefined) return [];
            return [
              {
                subDistrict,
                people: count.people,
                recent: count.recent,
                pincodes: here
                  .filter((one) => one.subDistrictCode === subDistrict.code)
                  .map(pincodeView)
                  .sort(byPincodePeople),
              },
            ];
          })
          .sort(
            byPeople(
              (one) => one.people,
              (one) => one.subDistrict.name,
            ),
          ),
      };
    },
  };
}
