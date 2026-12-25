// The pincodes of the areas (D-531, D-534): a pincode's primary sub-district in each of its states,
// its "Needs a look", the lists of a sub-district's page, the asker's own sub-districts, and the
// public check. A change of a primary, a "Looks right" and a "Look again" (D-536) each write their
// audit entry in the transaction of the change. A pincode served by its live primary moves only by
// that sub-district's Admin or a role above (D-534 rule 3).
import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction, type DataMigration } from '@beautinique/backend-mongo';
import { AppError, notFound, type Scope } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  logisticsErrors,
  MY_SUB_DISTRICTS_MAX,
  type MyAreas,
  type PincodeCheck,
  type PincodePlaces,
  type PincodeSubDistrict,
  type PlaceRef,
  type StatePincode,
  type UnmappedPincode,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import type { AreaOf, Reach } from './areas.ts';
import { appendAudit, auditAction, type AreaAsk } from './audit-entry.ts';
import { publicDeliveryOf } from './delivery.ts';
import { liveSinceOf } from './live.ts';
import {
  pincodesOfPlace,
  pincodesUnmapped,
  stateOfRecords,
  subDistrictsByCode,
} from './pincode-reads.ts';
import {
  DISTRICTS,
  PINCODES,
  STATES,
  SUB_DISTRICTS,
  type DistrictRecord,
  type PincodeRecord,
  type StateRecord,
  type SubDistrictRecord,
} from './places.ts';
import { byState, hasStateShape, stateUpdate, type StateOf } from './state-primaries.ts';
import { scheduleWaitlist } from './waitlist-store.ts';

/** A pincode's new primary in one of its states, and why. */
export interface PrimaryChange {
  stateCode: number;
  subDistrictCode: number;
  reason: string;
}

export interface Pincodes {
  /** The asker's sub-districts (D-534 rule 1): `wide` with a scope of a state or more. */
  mine(scopes: readonly Scope[]): Promise<MyAreas>;
  /** A sub-district's pincodes in its state: those of its data and those it serves (D-534 rule 2). */
  list(code: number, reach: Reach): Promise<StatePincode[]>;
  /** The pincodes with no sub-district in a sub-district's state (D-531 rule 4). */
  unmapped(code: number, reach: Reach): Promise<UnmappedPincode[]>;
  /**
   * "Looks right": "Needs a look" goes off in that state. With `again`, "Look again" (D-536): it
   * comes back, where the data has more than one sub-district. Each kept in the audit trail.
   */
  look(
    pincode: string,
    stateCode: number,
    reach: Reach,
    ask: AreaAsk,
    again: boolean,
  ): Promise<void>;
  /**
   * A new primary in a state (D-531 rule 5, D-534 rules 3 and 4): among the data's sub-districts
   * there, or an unmapped one on the asker's own; `outside` takes any sub-district of the state.
   */
  setPrimary(
    pincode: string,
    change: PrimaryChange,
    reach: Reach,
    ask: AreaAsk,
    outside: boolean,
  ): Promise<void>;
  /** Where the master has a pincode, for the address of a hub or a warehouse (D-537 rule 5). */
  places(pincode: string): Promise<PincodePlaces>;
  /**
   * The public check (D-531 rule 6): each state's place in words and whether it is served; where it
   * is, also what an order placed now is promised and what delivery costs (D-538 rule 6).
   */
  check(pincode: string): Promise<PincodeCheck>;
}

export interface PincodesOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
}

const appError = (code: keyof typeof logisticsErrors, message: string): AppError =>
  new AppError({ status: logisticsErrors[code], code, message });

const WIDE_SCOPES: ReadonlySet<string> = new Set(['global', 'national', 'state']);

const areaOf = (place: SubDistrictRecord): AreaOf => ({
  state: String(place.stateCode),
  district: String(place.districtCode),
  subDistrict: String(place._id),
});

/** Whether the actor's areas reach a place: the route's `authorize`, its 404 a no. */
function reaches(reach: Reach, place: SubDistrictRecord): string | null {
  try {
    return reach(areaOf(place));
  } catch (error) {
    if (error instanceof AppError && error.status === 404) return null;
    throw error;
  }
}

const byVillagesThenCode = (
  a: { code: number; villages: number },
  b: { code: number; villages: number },
) => b.villages - a.villages || a.code - b.code;

export function createPincodes({ client, db, clock, outbox }: PincodesOptions): Pincodes {
  const primaryChanged = auditAction('logistics.pincode.primaryChanged');
  const lookedRight = auditAction('logistics.pincode.lookedRight');
  const lookAgain = auditAction('logistics.pincode.lookAgain');
  const pincodes = db.collection<PincodeRecord>(PINCODES);
  const subDistricts = db.collection<SubDistrictRecord>(SUB_DISTRICTS);
  const districts = db.collection<DistrictRecord>(DISTRICTS);
  const states = db.collection<StateRecord>(STATES);

  async function subDistrictOf(code: number, session?: ClientSession) {
    const record = await subDistricts.findOne({ _id: code }, timeOf(session));
    if (record === null) throw notFound();
    return record;
  }

  /** The names of these districts or states, by code: one read. */
  async function namesOf(
    kind: typeof DISTRICTS | typeof STATES,
    codes: Iterable<number>,
  ): Promise<Map<number, string>> {
    const list = [...new Set(codes)];
    if (list.length === 0) return new Map();
    const records = await (kind === DISTRICTS ? districts : states)
      .find({ _id: { $in: list } }, { projection: { name: 1 }, ...timeOf() })
      .toArray();
    return new Map(records.map((record) => [record._id, record.name]));
  }

  /**
   * Whether a sub-district is live (D-015): its switch, its district's and its state's all on.
   * One read of the switches of these states.
   */
  async function liveOf(stateCodes: Iterable<number>, session?: ClientSession) {
    const since = await liveSinceOf(db, stateCodes, session);
    return (place: SubDistrictRecord) => since(place) !== null;
  }

  /** The places a page of pincodes names, read once each kind. */
  async function placesOf(records: readonly PincodeRecord[], stateOf: StateOf) {
    const codes = new Set<number>();
    const stateCodes = new Set<number>();
    for (const record of records) {
      for (const entry of record.subDistricts) codes.add(entry.code);
      for (const entry of byState(record, stateOf)) {
        stateCodes.add(entry.state);
        if (entry.primary !== null) codes.add(entry.primary);
      }
    }
    const places = await subDistrictsByCode(db, codes);
    const [districtNames, stateNames, live] = await Promise.all([
      namesOf(
        DISTRICTS,
        [...places.values()].map((place) => place.districtCode),
      ),
      namesOf(STATES, stateCodes),
      liveOf(stateCodes),
    ]);
    const stateRef = (code: number): PlaceRef => ({ code, name: stateNames.get(code) ?? '' });
    const view = (place: SubDistrictRecord): PincodeSubDistrict => ({
      code: place._id,
      name: place.name,
      district: { code: place.districtCode, name: districtNames.get(place.districtCode) ?? '' },
      live: live(place),
    });
    return { places, stateRef, view, live };
  }

  /** The pincode in force, a 404 for one the master has not, a 409 for a retired one. */
  async function pincodeOf(pincode: string, session: ClientSession) {
    const record = await pincodes.findOne({ _id: pincode }, { session });
    if (record === null) throw notFound();
    if (record.retired) {
      throw appError(
        'LOGISTICS_PLACE_RETIRED',
        'This pincode is not in the last location import, so its primary does not change.',
      );
    }
    return record;
  }

  function stateEntry(record: PincodeRecord, stateCode: number, stateOf: StateOf) {
    const entries = byState(record, stateOf);
    const entry = entries.find((one) => one.state === stateCode);
    if (entry === undefined) {
      throw appError('LOGISTICS_PINCODE_STATE', 'This pincode is not in that state.');
    }
    return { entries, entry };
  }

  /** The primaries a record names: the top one and its others'. */
  const primariesOf = (record: PincodeRecord) =>
    [record.primary, ...(record.others ?? []).map((entry) => entry.primary)].filter(
      (code): code is number => code !== null,
    );

  /** The record's sub-districts and primaries, with their states, for a change. */
  async function stateOfChange(record: PincodeRecord, session: ClientSession) {
    const codes = [...record.subDistricts.map((entry) => entry.code), ...primariesOf(record)];
    const places = await subDistrictsByCode(db, codes, session);
    const stateOf: StateOf = (code) => places.get(code)?.stateCode;
    return { places, stateOf };
  }

  /** The first of these places the actor reaches, its role; a 404 when none. */
  function firstReach(reach: Reach, places: readonly SubDistrictRecord[]): string {
    for (const place of places) {
      const role = reaches(reach, place);
      if (role !== null) return role;
    }
    throw notFound();
  }

  const placeList = (places: ReadonlyMap<number, SubDistrictRecord>, codes: Iterable<number>) =>
    [...new Set(codes)].flatMap((code) => {
      const place = places.get(code);
      return place === undefined ? [] : [place];
    });

  return {
    async mine(scopes) {
      if (scopes.some((scope) => WIDE_SCOPES.has(scope.type))) {
        return { wide: true, subDistricts: [] };
      }
      const ids = (type: string) =>
        scopes.filter((scope) => scope.type === type).map((scope) => Number(scope.id));
      const reached = await subDistricts
        .find(
          {
            retired: false,
            $or: [{ _id: { $in: ids('subDistrict') } }, { districtCode: { $in: ids('district') } }],
          },
          timeOf(),
        )
        .toArray();
      const [districtNames, stateNames] = await Promise.all([
        namesOf(
          DISTRICTS,
          reached.map((place) => place.districtCode),
        ),
        namesOf(
          STATES,
          reached.map((place) => place.stateCode),
        ),
      ]);
      const list = reached.map((place) => ({
        code: place._id,
        name: place.name,
        district: { code: place.districtCode, name: districtNames.get(place.districtCode) ?? '' },
        state: { code: place.stateCode, name: stateNames.get(place.stateCode) ?? '' },
      }));
      list.sort(
        (a, b) =>
          a.state.name.localeCompare(b.state.name, 'en-IN') ||
          a.district.name.localeCompare(b.district.name, 'en-IN') ||
          a.name.localeCompare(b.name, 'en-IN'),
      );
      return { wide: false, subDistricts: list.slice(0, MY_SUB_DISTRICTS_MAX) };
    },

    async list(code, reach) {
      const place = await subDistrictOf(code);
      reach(areaOf(place));
      const state = place.stateCode;
      const records = await pincodes.find(pincodesOfPlace(code, state), timeOf()).toArray();
      const stateOf = await stateOfRecords(db, records);
      const { places, stateRef, view, live } = await placesOf(records, stateOf);
      const placeState: StateOf = (sub) => places.get(sub)?.stateCode ?? stateOf(sub);
      const rows: StatePincode[] = [];
      for (const record of records) {
        const entry = byState(record, placeState).find((one) => one.state === state);
        if (entry === undefined) continue;
        const data = record.subDistricts
          .filter((one) => placeState(one.code) === state)
          .sort(byVillagesThenCode)
          .flatMap((one) => {
            const sub = places.get(one.code);
            return sub === undefined ? [] : [{ ...view(sub), villages: one.villages }];
          });
        if (entry.primary !== code && !data.some((one) => one.code === code)) continue;
        const primary = entry.primary === null ? undefined : places.get(entry.primary);
        rows.push({
          pincode: record._id,
          state: stateRef(state),
          otherStates: record.states.filter((other) => other !== state).map(stateRef),
          subDistricts: data,
          primary: primary === undefined ? null : view(primary),
          primaryBy: entry.primaryBy,
          dataPrimary: entry.dataPrimary,
          review: entry.review,
          movable: primary === undefined || !live(primary) || reaches(reach, primary) !== null,
        });
      }
      return rows.sort((a, b) => a.pincode.localeCompare(b.pincode));
    },

    async unmapped(code, reach) {
      const place = await subDistrictOf(code);
      reach(areaOf(place));
      const state = place.stateCode;
      // One of two states has its first state's primary at the top: the exact state is read below.
      const records = await pincodes.find(pincodesUnmapped(state), timeOf()).toArray();
      const stateOf = await stateOfRecords(db, records);
      const unmapped = records.filter(
        (record) =>
          byState(record, stateOf).find((entry) => entry.state === state)?.primary === null,
      );
      const stateNames = await namesOf(
        STATES,
        unmapped.flatMap((record) => record.states),
      );
      const ref = (one: number): PlaceRef => ({ code: one, name: stateNames.get(one) ?? '' });
      return unmapped
        .map((record) => ({
          pincode: record._id,
          state: ref(state),
          otherStates: record.states.filter((other) => other !== state).map(ref),
        }))
        .sort((a, b) => a.pincode.localeCompare(b.pincode));
    },

    async look(pincode, stateCode, reach, ask, again) {
      await withTransaction(
        client,
        async (session) => {
          const record = await pincodeOf(pincode, session);
          const { places, stateOf } = await stateOfChange(record, session);
          const { entries, entry } = stateEntry(record, stateCode, stateOf);
          const data = record.subDistricts
            .filter((one) => stateOf(one.code) === stateCode)
            .map((one) => one.code);
          // Its Admins: those of its data in that state, and of its primary there.
          const role = firstReach(
            reach,
            placeList(places, [...data, ...(entry.primary === null ? [] : [entry.primary])]),
          );
          if (again && data.length < 2) {
            // A look would only hold its sub-district's switch (D-531 rule 7), with nothing to choose.
            throw appError(
              'LOGISTICS_PINCODE_ONE_PLACE',
              'The data does not have this pincode in more than one sub-district, so there is nothing to look at.',
            );
          }
          if (entry.review === again) return;
          entry.review = again;
          await pincodes.updateOne(
            { _id: pincode },
            stateUpdate(entries, { updatedAt: clock.now() }),
            { session },
          );
          await appendAudit(outbox, db, session, again ? lookAgain : lookedRight, {
            ask,
            role,
            target: { type: 'pincode', id: pincode },
            scope: { type: 'state', id: String(stateCode) },
            before: { review: !again },
            after: { review: again },
            reason: null,
          });
        },
        { clock },
      );
    },

    async setPrimary(pincode, change, reach, ask, outside) {
      await withTransaction(
        client,
        async (session) => {
          const record = await pincodeOf(pincode, session);
          const target = await subDistrictOf(change.subDistrictCode, session);
          if (target.stateCode !== change.stateCode) {
            throw appError(
              'LOGISTICS_PINCODE_STATE',
              `${target.name} is not in that state: a pincode's primary in a state is one of its sub-districts.`,
            );
          }
          if (target.retired) {
            throw appError(
              'LOGISTICS_PLACE_RETIRED',
              `${target.name} is not in the last location import, so it takes no pincode.`,
            );
          }
          const { places, stateOf } = await stateOfChange(record, session);
          const { entries, entry } = stateEntry(record, change.stateCode, stateOf);
          if (entry.primary === target._id) return;
          const data = record.subDistricts
            .filter((one) => stateOf(one.code) === change.stateCode)
            .map((one) => one.code);
          let role: string;
          if (outside || data.length === 0) {
            // Any sub-district of the state (D-534 rule 4), or an unmapped one on the Admin's own
            // (D-531 rule 5): the asker reaches the new primary.
            role = reaches(reach, target) ?? throwNotFound();
          } else {
            if (!data.includes(target._id)) {
              throw appError(
                'LOGISTICS_PRIMARY_OUTSIDE_DATA',
                'Choose one of the sub-districts of this pincode in the data. Another sub-district needs a Super Admin or the Master.',
              );
            }
            role = firstReach(
              reach,
              placeList(places, [...data, ...(entry.primary === null ? [] : [entry.primary])]),
            );
          }
          // Served now by a live primary: only its Admin, or a role above, moves it (D-534 rule 3).
          const current = entry.primary === null ? undefined : places.get(entry.primary);
          if (current !== undefined && reaches(reach, current) === null) {
            const live = await liveOf([current.stateCode], session);
            if (live(current)) {
              throw appError(
                'LOGISTICS_PRIMARY_LIVE_ELSEWHERE',
                `${current.name} serves this pincode now. Its Admin can move it.`,
              );
            }
          }
          const before = {
            primary: entry.primary,
            primaryBy: entry.primaryBy,
            review: entry.review,
          };
          entry.primary = target._id;
          entry.primaryBy = 'admin';
          entry.review = false;
          const now = clock.now();
          await pincodes.updateOne({ _id: pincode }, stateUpdate(entries, { updatedAt: now }), {
            session,
          });
          // On a live sub-district it is served now: whoever waits for it is told once that has
          // held (D-541 rule 3). On one that is not, the switch that goes on tells them.
          if ((await liveOf([change.stateCode], session))(target)) {
            await scheduleWaitlist(db, session, { stateCode: change.stateCode, pincode }, now);
          }
          await appendAudit(outbox, db, session, primaryChanged, {
            ask,
            role,
            target: { type: 'pincode', id: pincode },
            scope: { type: 'state', id: String(change.stateCode) },
            before,
            after: { primary: entry.primary, primaryBy: entry.primaryBy, review: entry.review },
            reason: change.reason,
          });
        },
        { clock },
      );
    },

    async places(pincode) {
      const record = await pincodes.findOne({ _id: pincode, retired: false }, timeOf());
      if (record === null) return { pincode, known: false, states: [] };
      const subs = await subDistrictsByCode(
        db,
        record.subDistricts.map((entry) => entry.code),
      );
      const inForce = placeList(
        subs,
        record.subDistricts.map((entry) => entry.code),
      ).filter((place) => !place.retired);
      const [districtNames, stateNames] = await Promise.all([
        namesOf(
          DISTRICTS,
          inForce.map((place) => place.districtCode),
        ),
        namesOf(STATES, record.states),
      ]);
      return {
        pincode,
        known: true,
        states: record.states.map((code) => ({
          state: { code, name: stateNames.get(code) ?? '' },
          subDistricts: inForce
            .filter((place) => place.stateCode === code)
            .map((place) => ({
              code: place._id,
              name: place.name,
              district: {
                code: place.districtCode,
                name: districtNames.get(place.districtCode) ?? '',
              },
            })),
        })),
      };
    },

    async check(pincode) {
      const record = await pincodes.findOne({ _id: pincode }, timeOf());
      if (record === null) return { status: 'unknown', pincode };
      if (record.retired) return { status: 'retired', pincode };
      const stateOf = await stateOfRecords(db, [record]);
      const { places, stateRef, view } = await placesOf([record], stateOf);
      const entries = byState(record, stateOf).map((entry) => {
        const place = entry.primary === null ? undefined : places.get(entry.primary);
        return { entry, place, primary: place === undefined ? undefined : view(place) };
      });
      const served = entries.flatMap(({ place, primary }) =>
        place !== undefined && primary?.live === true ? [place] : [],
      );
      const deliveries = await publicDeliveryOf(db, served, clock.now());
      const [first, ...rest] = entries.map(({ entry, primary }) => {
        const state = stateRef(entry.state);
        return {
          state,
          place:
            primary === undefined
              ? null
              : {
                  subDistrict: primary.name,
                  district: primary.district.name,
                  state: state.name,
                },
          available: primary?.live ?? false,
          delivery: primary === undefined ? null : (deliveries.get(primary.code) ?? null),
        };
      });
      if (first === undefined) throw new RangeError(`The pincode ${pincode} has no state.`);
      return { status: 'known', pincode, states: [first, ...rest] };
    },
  };
}

function throwNotFound(): never {
  throw notFound();
}

/** The data migration of D-531 (its id, once): a pincode of several states gets its `others`. */
export const PINCODE_STATES_MIGRATION = '2026-12-pincode-states';

/**
 * D-531's change of the pincodes of more than one state, once (Q-520's trade-off): each gets its
 * primary in each state from its own sub-districts, its first state's at the top and the others'
 * in `others`; no import again. In `_id` order, a batch at a time; a record already changed (by an
 * Admin's change, say) is left as it is, so a batch done twice does no harm (§10.4 rule 4).
 */
export function pincodeStatesMigration(): DataMigration {
  return {
    id: PINCODE_STATES_MIGRATION,
    async batch({ db, after, size }) {
      const collection = db.collection<PincodeRecord>(PINCODES);
      const records = await collection
        .find({
          _id: { $gt: typeof after === 'string' ? after : '' },
          'states.1': { $exists: true },
        })
        .sort({ _id: 1 })
        .limit(size)
        .toArray();
      const last = records.at(-1);
      if (last === undefined) return null;
      const old = records.filter((record) => !hasStateShape(record));
      const stateOf = await stateOfRecords(db, old);
      for (const record of old) {
        await collection.updateOne(
          { _id: record._id, updatedAt: record.updatedAt, others: { $exists: false } },
          stateUpdate(byState(record, stateOf)),
        );
      }
      return last._id;
    },
  };
}
