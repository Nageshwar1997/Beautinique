// `node e2e/harness/seed-master.ts <email>`: the TEST identity database empty (its indexes and
// validators kept), then the first Master by the owner's own command, as on a new laptop (D-488).
// It prints the command's lines; the setup code is the line the spec reads.
import { hostname } from 'node:os';

import { systemClock } from '@beautinique/shared-clock';
import { MongoClient } from 'mongodb';

import { runMaster } from '../../backend/identity/src/master.ts';
import { testDatabaseOf } from './setup.ts';

const email = process.argv[2];
if (email === undefined) throw new Error('Usage: node e2e/harness/seed-master.ts <email>');

const { uri, dbName } = testDatabaseOf('identity', 'IDENTITY');

const client = new MongoClient(uri);
try {
  const db = client.db(dbName);
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    await db.collection(name).deleteMany({});
  }
} finally {
  await client.close();
}
const lines = await runMaster(
  { kind: 'setup', email },
  { where: 'development', uri, dbName },
  { clock: systemClock, owner: `e2e-${hostname()}` },
);
for (const line of lines) console.log(line);
