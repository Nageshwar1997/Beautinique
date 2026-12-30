// The places of the areas' flows in the TEST logistics database. Each app's flows run alone in CI,
// so each starts from its own: Master's Areas page finds Pune on, with Haveli under it (D-529),
// Admin's finds the places as an import leaves them, with no hub (D-534), and Super Admin's finds
// Haveli's hub in, as its Admin leaves it, and Pune with no warehouse (D-537). The delivery settings
// of each are the first ones (D-538), no one waits for a pincode, and no legal checklist is filled in
// (D-541). Customer's finds all of Pune live, a state beside it that is not, and a pincode in both
// (D-542).
import { MongoClient, ObjectId, type Db } from 'mongodb';

import { testDatabaseOf } from './setup.ts';

/** The account that turned them on: a Super Admin's, of no account in the TEST identity. */
const SUPER_ADMIN = '6750a1b2c3d4e5f6a7b8c9d1';

/** A small file of `npm run location:prepare` (D-528): one state, one district, two sub-districts. */
export const LOCATION_FILE = {
  format: 1,
  source: 'lgd',
  downloadedOn: '2026-11-22',
  states: [{ code: 27, name: 'Maharashtra' }],
  districts: [{ code: 490, name: 'Pune', stateCode: 27 }],
  subDistricts: [
    { code: 4185, name: 'Haveli', districtCode: 490 },
    { code: 4186, name: 'Mulshi', districtCode: 490 },
  ],
  pincodes: [
    {
      pincode: '411001',
      states: [27],
      subDistricts: [{ code: 4185, villages: 12 }],
      primary: 4185,
    },
    // In the state, and in no sub-district of the data: "No mapping" (D-531 rule 8).
    { pincode: '411099', states: [27], subDistricts: [], primary: null },
    {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 3 },
        { code: 4186, villages: 9 },
      ],
      primary: 4186,
    },
  ],
};

/** Every switch off for good, one that was closing too (D-541 rule 5). */
const switchAllOff = (db: Db) =>
  db.collection('area_switches').updateMany({}, { $set: { on: false, closing: null } });

/** Every switch off, then Pune and its Haveli on: the start of each run, whatever the last one left. */
export async function openPuneBelowItsState(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    await switchAllOff(client.db(dbName));
    const switches = client.db(dbName).collection<{ _id: string }>('area_switches');
    const at = new Date();
    for (const place of [
      { _id: 'district:490', level: 'district', code: 490, districtCode: 490 },
      { _id: 'subDistrict:4185', level: 'subDistrict', code: 4185, districtCode: 490 },
    ]) {
      const { _id, ...fields } = place;
      await switches.updateOne(
        { _id },
        { $set: { ...fields, stateCode: 27, on: true, changedAt: at, changedBy: SUPER_ADMIN } },
        { upsert: true },
      );
    }
  } finally {
    await client.close();
  }
}

/**
 * The places of `LOCATION_FILE` as its import leaves them, whatever the last run did: no Admin's
 * choice on a pincode, Haveli with no hub, and every switch off.
 */
export async function seedHaveliAsImported(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const db = client.db(dbName);
    const stamp = { retired: false, importId: new ObjectId(), updatedAt: new Date() };
    const put = async (name: string, _id: number | string, fields: object) => {
      await db
        .collection<{ _id: number | string }>(name)
        .updateOne({ _id }, { $set: { ...stamp, formerNames: [], ...fields } }, { upsert: true });
    };
    for (const { code, ...fields } of LOCATION_FILE.states) await put('states', code, fields);
    for (const { code, ...fields } of LOCATION_FILE.districts) await put('districts', code, fields);
    for (const { code, ...fields } of LOCATION_FILE.subDistricts) {
      await put('sub_districts', code, { ...fields, stateCode: 27 });
    }
    for (const { pincode, ...fields } of LOCATION_FILE.pincodes) {
      await db.collection<{ _id: string }>('pincodes').updateOne(
        { _id: pincode },
        {
          $set: {
            ...stamp,
            ...fields,
            dataPrimary: fields.primary,
            primaryBy: 'data',
            review: fields.subDistricts.length > 1,
          },
        },
        { upsert: true },
      );
    }
    await db.collection('hubs').deleteMany({ subDistrictCode: 4185 });
    for (const name of ['area_settings', 'legal_checklists', 'waitlist']) {
      await db.collection(name).deleteMany({});
    }
    await switchAllOff(db);
  } finally {
    await client.close();
  }
}

/** Three partners fill the staff list whichever count Master's flow leaves it at. */
const HAVELI_HUB = {
  stateCode: 27,
  districtCode: 490,
  subDistrictCode: 4185,
  name: 'Haveli hub',
  addressLines: ['Plot 4, Market Yard'],
  pincode: '411001',
  phone: '02024260000',
  roster: [
    { role: 'hubManager', email: 'e2e+hm@example.com' },
    { role: 'hubOperations', email: 'e2e+ops@example.com' },
    { role: 'deliveryPartner', email: 'e2e+dp1@example.com' },
    { role: 'deliveryPartner', email: 'e2e+dp2@example.com' },
    { role: 'deliveryPartner', email: 'e2e+dp3@example.com' },
  ],
  archived: false,
};

/** The places as imported, then Haveli's hub as its Admin leaves it; Pune has no warehouse. */
export async function seedPuneWithoutWarehouse(): Promise<void> {
  await seedHaveliAsImported();
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const db = client.db(dbName);
    const at = new Date();
    await db.collection('warehouses').deleteMany({ districtCode: 490 });
    await db
      .collection('hubs')
      .insertOne({ ...HAVELI_HUB, createdAt: at, updatedAt: at, updatedBy: SUPER_ADMIN });
  } finally {
    await client.close();
  }
}

/**
 * Who waits for a pincode (D-541 rule 4), of no account in the TEST identity: three for Haveli's
 * 411001, one of them long ago, and one for 411099, which is in no sub-district.
 */
export async function seedWaitlist(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const db = client.db(dbName);
    // An Admin's "Map here" of an earlier run stays through an import (D-531): not here.
    await db
      .collection<{ _id: string }>('pincodes')
      .updateOne({ _id: '411099' }, { $set: { primary: null, primaryBy: 'data' } });
    const waitlist = db.collection('waitlist');
    await waitlist.deleteMany({});
    const DAY_MS = 24 * 60 * 60_000;
    const entry = (pincode: string, daysAgo: number) => ({
      accountId: new ObjectId().toHexString(),
      pincode,
      stateCode: 27,
      slot: 1,
      joinedAt: new Date(Date.now() - daysAgo * DAY_MS),
    });
    await waitlist.insertMany([
      entry('411001', 1),
      entry('411001', 2),
      entry('411001', 60),
      entry('411099', 3),
    ]);
  } finally {
    await client.close();
  }
}

/** The delivery settings as they first are (D-538 rule 4): no area has a record of its own. */
export async function clearDeliverySettings(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    await client.db(dbName).collection('area_settings').deleteMany({});
  } finally {
    await client.close();
  }
}

/** Haveli on, under a Pune that is on, with a hub that has everyone the staff list asks for. */
export async function openHaveliWithItsHub(): Promise<void> {
  await seedPuneWithoutWarehouse();
  await openPuneBelowItsState();
}

/** The half hour a place is short before anyone is told (D-549) is over, once its time runs. */
export async function endTheWaitOfHaveli(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const timers = client.db(dbName).collection('timers');
    const at = new Date();
    const its = { kind: 'logistics.staffShort.tell', ref: 'subDistrict:4185', status: 'pending' };
    const { matchedCount } = await timers.updateMany(its, { $set: { dueAt: at, runAt: at } });
    if (matchedCount === 0) throw new Error("The time of Haveli's short staff does not run.");
  } finally {
    await client.close();
  }
}

/** Pune with a warehouse, and every switch off: what there is to archive (D-548). */
export async function seedPuneWithWarehouse(): Promise<void> {
  await seedPuneWithoutWarehouse();
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const at = new Date();
    await client
      .db(dbName)
      .collection('warehouses')
      .insertOne({
        stateCode: 27,
        districtCode: 490,
        name: 'Pune warehouse',
        addressLines: ['Plot 9, Chakan'],
        pincode: '411001',
        phone: '02135250000',
        roster: [{ role: 'warehouseManager', email: 'e2e+wm@example.com' }],
        archived: false,
        createdAt: at,
        updatedAt: at,
        updatedBy: SUPER_ADMIN,
      });
  } finally {
    await client.close();
  }
}

/** Goa with a warehouse too, beside Pune's: one more state for a seller to sell from (D-553). */
export async function openWarehouseInGoa(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const db = client.db(dbName);
    await removeGoa(db);
    const at = new Date();
    const stamp = { retired: false, importId: new ObjectId(), updatedAt: at, formerNames: [] };
    const insert = (name: string, record: { _id: number }) =>
      db.collection<{ _id: number }>(name).insertOne({ ...record, ...stamp });
    await insert('states', GOA.state);
    await insert('districts', GOA.district);
    await db.collection('warehouses').insertOne({
      stateCode: GOA.state._id,
      districtCode: GOA.district._id,
      name: 'Goa warehouse',
      addressLines: ['Plot 2, Mapusa'],
      pincode: GOA_PINCODE,
      phone: '08322250000',
      roster: [{ role: 'warehouseManager', email: 'e2e+gwm@example.com' }],
      archived: false,
      createdAt: at,
      updatedAt: at,
      updatedBy: SUPER_ADMIN,
    });
  } finally {
    await client.close();
  }
}

/** Goa and its warehouse out again: Master's next import has only `LOCATION_FILE`'s. */
export async function removeWarehouseInGoa(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    await removeGoa(client.db(dbName));
  } finally {
    await client.close();
  }
}

/** Every switch off again: the next run starts as this one did. */
export async function closeAllAreas(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    await switchAllOff(client.db(dbName));
  } finally {
    await client.close();
  }
}

/** A second state, off, with a pincode of its own and one it shares with Maharashtra (D-046). */
const GOA = {
  state: { _id: 30, name: 'Goa' },
  district: { _id: 551, name: 'North Goa', stateCode: 30 },
  subDistrict: { _id: 5580, name: 'Pernem', districtCode: 551, stateCode: 30 },
};
export const GOA_PINCODE = '403512';
export const BORDER_PINCODE = '416510';

/** Goa's places out again: Master's next import has only `LOCATION_FILE`'s. */
async function removeGoa(db: Db): Promise<void> {
  const remove = (name: string, _id: number | string) =>
    db.collection<{ _id: number | string }>(name).deleteOne({ _id });
  await remove('states', GOA.state._id);
  await remove('districts', GOA.district._id);
  await remove('sub_districts', GOA.subDistrict._id);
  await db.collection('warehouses').deleteMany({ stateCode: GOA.state._id });
  await remove('pincodes', GOA_PINCODE);
  await remove('pincodes', BORDER_PINCODE);
}

/** What Customer's flows start from: Haveli live with its district and its state, and Goa not. */
export async function openTheStore(): Promise<void> {
  await seedHaveliAsImported();
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const db = client.db(dbName);
    await removeGoa(db);
    const at = new Date();
    const stamp = { retired: false, importId: new ObjectId(), updatedAt: at };
    const insert = (name: string, record: { _id: number | string }) =>
      db
        .collection<{ _id: number | string }>(name)
        .insertOne({ ...record, ...stamp, ...(name === 'pincodes' ? {} : { formerNames: [] }) });
    await insert('states', GOA.state);
    await insert('districts', GOA.district);
    await insert('sub_districts', GOA.subDistrict);
    const pernem = { dataPrimary: 5580, primary: 5580, primaryBy: 'data', review: false };
    const haveli = { dataPrimary: 4185, primary: 4185, primaryBy: 'data', review: false };
    await insert('pincodes', {
      _id: GOA_PINCODE,
      ...{ states: [30], subDistricts: [{ code: 5580, villages: 4 }], ...pernem },
    });
    await insert('pincodes', {
      _id: BORDER_PINCODE,
      ...{
        states: [27, 30],
        subDistricts: [
          { code: 4185, villages: 2 },
          { code: 5580, villages: 1 },
        ],
        ...haveli,
        others: [{ state: 30, ...pernem }],
      },
    });
    const switches = db.collection<{ _id: string }>('area_switches');
    for (const { _id, ...fields } of [
      { _id: 'state:27', level: 'state', code: 27, districtCode: null },
      { _id: 'district:490', level: 'district', code: 490, districtCode: 490 },
      { _id: 'subDistrict:4185', level: 'subDistrict', code: 4185, districtCode: 490 },
    ]) {
      await switches.updateOne(
        { _id },
        { $set: { ...fields, stateCode: 27, on: true, changedAt: at, changedBy: SUPER_ADMIN } },
        { upsert: true },
      );
    }
  } finally {
    await client.close();
  }
}

/** The places as the staff apps' flows know them, with every switch off. */
export async function closeTheStore(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    await switchAllOff(client.db(dbName));
    await removeGoa(client.db(dbName));
  } finally {
    await client.close();
  }
}
