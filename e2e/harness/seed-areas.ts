// The areas below a state in the TEST logistics database (D-529): what an Admin and a Super Admin
// turn on in their own apps (`18` and `19` ST-2), which the E2E does not have yet. So Master's
// Areas page finds Pune on, with Haveli under it, and its state's switch for Master alone.
import { MongoClient } from 'mongodb';

import { testDatabaseOf } from './setup.ts';

/** The account that turned them on: a Super Admin's, of no account in the TEST identity. */
const SUPER_ADMIN = '6750a1b2c3d4e5f6a7b8c9d1';

/** Every switch off, then Pune and its Haveli on: the start of each run, whatever the last one left. */
export async function openPuneBelowItsState(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    const switches = client.db(dbName).collection<{ _id: string }>('area_switches');
    await switches.updateMany({}, { $set: { on: false } });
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

/** Every switch off again: the next run starts as this one did. */
export async function closeAllAreas(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('logistics', 'LOGISTICS');
  const client = new MongoClient(uri);
  try {
    await client
      .db(dbName)
      .collection('area_switches')
      .updateMany({}, { $set: { on: false } });
  } finally {
    await client.close();
  }
}
