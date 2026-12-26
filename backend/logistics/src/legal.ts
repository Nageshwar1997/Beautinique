// The legal checklist of a state (D-134, D-541 rule 8): what is asked before a state works for real,
// kept as dummy records. The fixed items are in the contracts, so a state has them all before
// anything is saved; its record holds only what was filled in, and the items its own people added.
// It stops no switch. Every change is in the audit trail, its note only named.
import type { Outbox } from '@beautinique/backend-events';
import {
  defineCollection,
  timeOf,
  withTransaction,
  type CollectionSpec,
} from '@beautinique/backend-mongo';
import { AppError, notFound } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  LEGAL_DISTRICT_ITEMS,
  LEGAL_ITEM_NAMES,
  LEGAL_ITEMS_ADDED_MAX,
  LEGAL_STATE_ITEMS,
  LEGAL_STATUSES,
  logisticsErrors,
  type LegalChecklist,
  type LegalFields,
  type LegalItem,
  type PlaceRef,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';

import { WAREHOUSES, type Reach, type WarehouseRecord } from './areas.ts';
import { appendAudit, auditAction, type AreaAsk, type AuditActionOf } from './audit-entry.ts';
import { DISTRICTS, STATES, type DistrictRecord, type StateRecord } from './places.ts';
import { assertSeen } from './seen.ts';

export const LEGAL_CHECKLISTS = 'legal_checklists';

/** An item that was filled in, or that the state's people added (it then has a name of its own). */
export interface LegalItemRecord extends LegalFields {
  id: string;
  /** The district it is of; null for the state's own. */
  districtCode: number | null;
  /** Its name, of an added one; null for a fixed item, whose name is the contracts'. */
  name: string | null;
  changedAt: Date;
  changedBy: string;
}

export interface LegalChecklistRecord {
  /** The state's LGD code. */
  _id: number;
  items: LegalItemRecord[];
  updatedAt: Date;
}

export const legalChecklistsCollection: CollectionSpec = defineCollection({
  name: LEGAL_CHECKLISTS,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['items', 'updatedAt'],
    properties: {
      _id: { bsonType: 'int', minimum: 1 },
      items: {
        bsonType: 'array',
        items: {
          bsonType: 'object',
          required: ['id', 'districtCode', 'name', 'status', 'changedAt', 'changedBy'],
          properties: {
            id: { bsonType: 'string' },
            districtCode: { bsonType: ['int', 'null'] },
            name: { bsonType: ['string', 'null'] },
            status: { enum: [...LEGAL_STATUSES] },
            changedAt: { bsonType: 'date' },
            changedBy: { bsonType: 'string' },
          },
        },
      },
      updatedAt: { bsonType: 'date' },
    },
  },
  indexes: [],
  expiry: { never: 'One record a state: its checklist as it stands.' },
  accountDelete: {
    none: 'A staff account id only, kept as the record of who filled an item in.',
  },
});

export interface Legal {
  get(stateCode: number, reach: Reach): Promise<LegalChecklist>;
  /**
   * Adds an item for the state (`districtCode` null) or for one of its districts with a warehouse.
   * One that is there by the same name is left as it is.
   */
  add(
    stateCode: number,
    item: { districtCode: number | null; name: string },
    reach: Reach,
    ask: AreaAsk,
  ): Promise<LegalChecklist>;
  /** Fills an item in: its four fields at once, unless it was changed since its form opened (`seen`). */
  change(
    stateCode: number,
    itemId: string,
    fields: LegalFields & { seen?: string | null | undefined },
    reach: Reach,
    ask: AreaAsk,
  ): Promise<LegalChecklist>;
  /** Takes an added item away; a fixed one, or one that is not there, is a 404. */
  remove(stateCode: number, itemId: string, reach: Reach, ask: AreaAsk): Promise<LegalChecklist>;
  /**
   * In the last transaction of an import: the items of a district are on the checklist of the state
   * that the master has it in now.
   */
  followMaster(session: ClientSession): Promise<void>;
}

export interface LegalOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
}

const BLANK: LegalFields = { status: 'notStarted', number: null, validUntil: null, note: null };

/** An item before it is filled in: which it is, and whose. */
type ItemOf = Pick<LegalItemRecord, 'id' | 'districtCode' | 'name'>;

const fieldsOf = ({ status, number, validUntil, note }: LegalFields): LegalFields => ({
  status,
  number,
  validUntil,
  note,
});

const nameOf = (item: ItemOf): string => {
  if (item.name !== null) return item.name;
  const fixed = item.districtCode === null ? item.id : item.id.slice(item.id.indexOf('-') + 1);
  return LEGAL_ITEM_NAMES[fixed as keyof typeof LEGAL_ITEM_NAMES];
};

/** The fixed items of a state, or of one of its districts: `490-fire-safety`. */
const fixedItems = (districtCode: number | null): ItemOf[] =>
  districtCode === null
    ? LEGAL_STATE_ITEMS.map((id) => ({ id, districtCode: null, name: null }))
    : LEGAL_DISTRICT_ITEMS.map((id) => ({
        id: `${String(districtCode)}-${id}`,
        districtCode,
        name: null,
      }));

export function createLegal({ client, db, clock, outbox }: LegalOptions): Legal {
  const checklists = db.collection<LegalChecklistRecord>(LEGAL_CHECKLISTS);
  const added = auditAction('logistics.legalItem.added');
  const changed = auditAction('logistics.legalItem.changed');
  const removed = auditAction('logistics.legalItem.removed');

  async function stateOf(code: number): Promise<PlaceRef> {
    const record = await db
      .collection<StateRecord>(STATES)
      .findOne({ _id: code }, { projection: { name: 1 }, ...timeOf() });
    if (record === null) throw notFound();
    return { code, name: record.name };
  }

  /** The state's districts with an open warehouse, by name: whose registrations are asked. */
  async function districtsOf(stateCode: number, session?: ClientSession): Promise<PlaceRef[]> {
    const s = timeOf(session);
    const sites = await db
      .collection<WarehouseRecord>(WAREHOUSES)
      .find({ stateCode, archived: false }, { ...s, projection: { districtCode: 1 } })
      .toArray();
    const records = await db
      .collection<DistrictRecord>(DISTRICTS)
      .find(
        { _id: { $in: sites.map((site) => site.districtCode) } },
        { ...s, projection: { name: 1 }, sort: { name: 1 } },
      )
      .toArray();
    return records.map((record) => ({ code: record._id, name: record.name }));
  }

  async function view(state: PlaceRef): Promise<LegalChecklist> {
    const [record, districts] = await Promise.all([
      checklists.findOne({ _id: state.code }, timeOf()),
      districtsOf(state.code),
    ]);
    const saved = record?.items ?? [];
    const byId = new Map(saved.map((item) => [item.id, item]));
    const itemView = (item: ItemOf): LegalItem => {
      const filled = byId.get(item.id);
      return {
        ...fieldsOf(filled ?? BLANK),
        id: item.id,
        name: nameOf(item),
        added: item.name !== null,
        changedAt: filled?.changedAt.toISOString() ?? null,
        changedBy: filled?.changedBy ?? null,
      };
    };
    // A district whose warehouse is archived keeps its items; they come back with a warehouse.
    const areas = [null, ...districts].map((district) => ({
      district,
      items: [
        ...fixedItems(district?.code ?? null),
        ...saved.filter(
          (item) => item.name !== null && item.districtCode === (district?.code ?? null),
        ),
      ].map(itemView),
    }));
    const items = areas.flatMap((area) => area.items);
    return {
      state,
      done: items.filter((item) => item.status === 'done').length,
      total: items.length,
      areas,
    };
  }

  /**
   * Changes a state's items in one transaction with its audit entry. `edit` gives the items after
   * the change and what audit is told, or nothing when nothing changes.
   */
  async function write(
    stateCode: number,
    role: string,
    ask: AreaAsk,
    edit: (
      items: readonly LegalItemRecord[],
      session: ClientSession,
    ) => Promise<
      | {
          items: LegalItemRecord[];
          id: string;
          action: AuditActionOf;
          before: Readonly<Record<string, unknown>> | null;
          after: Readonly<Record<string, unknown>> | null;
        }
      | undefined
    >,
  ): Promise<void> {
    await withTransaction(
      client,
      async (session) => {
        const record = await checklists.findOne({ _id: stateCode }, { session });
        const change = await edit(record?.items ?? [], session);
        if (change === undefined) return;
        await checklists.updateOne(
          { _id: stateCode },
          { $set: { items: change.items, updatedAt: clock.now() } },
          { upsert: true, session },
        );
        await appendAudit(outbox, db, session, change.action, {
          ask,
          role,
          target: { type: 'legal_item', id: change.id },
          scope: { type: 'state', id: String(stateCode) },
          before: change.before,
          after: change.after,
          reason: null,
        });
      },
      { clock },
    );
  }

  const nameAudit = (item: ItemOf) => ({
    name: nameOf(item),
    district: item.districtCode === null ? null : String(item.districtCode),
  });

  return {
    async get(stateCode, reach) {
      const state = await stateOf(stateCode);
      reach({ state: String(stateCode) });
      return view(state);
    },

    async add(stateCode, { districtCode, name }, reach, ask) {
      const state = await stateOf(stateCode);
      const role = reach({ state: String(stateCode) });
      const id = new ObjectId().toHexString();
      await write(stateCode, role, ask, async (items, session) => {
        if (districtCode !== null) {
          const districts = await districtsOf(stateCode, session);
          if (!districts.some((district) => district.code === districtCode)) throw notFound();
        }
        // The same item again, as after an answer that was lost, changes nothing.
        if (items.some((item) => item.name === name && item.districtCode === districtCode)) {
          return undefined;
        }
        if (items.filter((item) => item.name !== null).length >= LEGAL_ITEMS_ADDED_MAX) {
          throw new AppError({
            status: logisticsErrors.LOGISTICS_LEGAL_ITEMS_FULL,
            code: 'LOGISTICS_LEGAL_ITEMS_FULL',
            message: `A state's checklist takes ${String(LEGAL_ITEMS_ADDED_MAX)} items of its own. Remove one to add another.`,
          });
        }
        const item: LegalItemRecord = {
          ...BLANK,
          id,
          districtCode,
          name,
          changedAt: clock.now(),
          changedBy: ask.actor.accountId,
        };
        return {
          items: [...items, item],
          id,
          action: added,
          before: null,
          after: nameAudit(item),
        };
      });
      return view(state);
    },

    async change(stateCode, itemId, fields, reach, ask) {
      const state = await stateOf(stateCode);
      const role = reach({ state: String(stateCode) });
      await write(stateCode, role, ask, async (items, session) => {
        const saved = items.find((item) => item.id === itemId);
        const item: ItemOf | undefined =
          saved ??
          [
            ...fixedItems(null),
            ...(await districtsOf(stateCode, session)).flatMap(({ code }) => fixedItems(code)),
          ].find((one) => one.id === itemId);
        if (item === undefined) throw notFound();
        const before = fieldsOf(saved ?? BLANK);
        const after = fieldsOf(fields);
        if (
          before.status === after.status &&
          before.number === after.number &&
          before.validUntil === after.validUntil &&
          before.note === after.note
        ) {
          return undefined;
        }
        assertSeen(fields.seen, saved?.changedAt ?? null, 'item');
        const next: LegalItemRecord = {
          ...after,
          id: item.id,
          districtCode: item.districtCode,
          name: item.name,
          changedAt: clock.now(),
          changedBy: ask.actor.accountId,
        };
        return {
          items:
            saved === undefined
              ? [...items, next]
              : items.map((one) => (one.id === itemId ? next : one)),
          id: itemId,
          action: changed,
          before: { ...before },
          after: { ...after },
        };
      });
      return view(state);
    },

    async remove(stateCode, itemId, reach, ask) {
      const state = await stateOf(stateCode);
      const role = reach({ state: String(stateCode) });
      await write(stateCode, role, ask, (items) => {
        const item = items.find((one) => one.id === itemId && one.name !== null);
        if (item === undefined) throw notFound();
        return Promise.resolve({
          items: items.filter((one) => one.id !== itemId),
          id: itemId,
          action: removed,
          before: nameAudit(item),
          after: null,
        });
      });
      return view(state);
    },

    async followMaster(session) {
      // One record a state at the most. All are compared with the master, as the areas are.
      const records = await checklists.find({}, { session }).toArray();
      const codes = records.flatMap(({ items }) =>
        items.flatMap((item) => item.districtCode ?? []),
      );
      const stateNow = new Map(
        (
          await db
            .collection<DistrictRecord>(DISTRICTS)
            .find({ _id: { $in: codes } }, { session, projection: { stateCode: 1 } })
            .toArray()
        ).map((district) => [district._id, district.stateCode]),
      );
      const itemsOf = new Map<number, LegalItemRecord[]>();
      const moved: { item: LegalItemRecord; from: number; to: number }[] = [];
      for (const { _id: from, items } of records) {
        const staying: LegalItemRecord[] = [];
        for (const item of items) {
          const to = item.districtCode === null ? from : (stateNow.get(item.districtCode) ?? from);
          if (to === from) staying.push(item);
          else moved.push({ item, from, to });
        }
        itemsOf.set(from, staying);
      }
      for (const { item, to } of moved) {
        const there = itemsOf.get(to) ?? [];
        // One that was filled in under its new state already is the newer: it stays.
        if (!there.some((one) => one.id === item.id)) itemsOf.set(to, [...there, item]);
      }
      for (const state of new Set(moved.flatMap(({ from, to }) => [from, to]))) {
        await checklists.updateOne(
          { _id: state },
          { $set: { items: itemsOf.get(state) ?? [], updatedAt: clock.now() } },
          { upsert: true, session },
        );
      }
    },
  };
}
