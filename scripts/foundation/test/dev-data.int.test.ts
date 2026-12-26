import assert from 'node:assert/strict';

import { afterAll, test } from 'vitest';

import { mongoDumpArgs, mongoEmptyArgs, mongoRestoreArgs, mongoUpArgs } from '../src/dev-data.ts';
import { compose } from '../src/infra.ts';
import { cleanEnv } from './utils/env.ts';

// A MongoDB of the test's own beside the laptop's: its own project name and port, its data in memory
// (see infra.int.test.ts). The development project's MongoDB is never touched.
const PORT = 27030;
const ENV = {
  ...cleanEnv(),
  COMPOSE_PROJECT_NAME: 'bq-dev-data-test',
  BQ_DATA_IN_MEMORY: 'true',
  BQ_MONGO_PORT: String(PORT),
  BQ_VALKEY_PORT: '6392',
};

function run(args: string[], input?: Buffer): Buffer {
  const result = compose(args, {
    env: ENV,
    encoding: 'buffer',
    maxBuffer: 1 << 26,
    ...(input === undefined ? {} : { input }),
  });
  assert.equal(result.status, 0, String(result.stderr));
  return result.stdout as Buffer;
}

const mongosh = (script: string): string =>
  run([
    'exec',
    '-T',
    'mongo',
    'mongosh',
    '--quiet',
    '--port',
    String(PORT),
    '--eval',
    script,
  ]).toString('utf8');

/** What is in this MongoDB: each collection's documents and indexes, by `database.collection`. */
const CONTENTS = `
  const contents = {};
  for (const name of db.getMongo().getDBNames()) {
    if (['admin', 'config', 'local'].includes(name)) continue;
    const one = db.getSiblingDB(name);
    for (const collection of one.getCollectionNames().sort()) {
      contents[name + '.' + collection] = {
        documents: one[collection].find().toArray(),
        indexes: one[collection].getIndexes().map((index) => index.name),
      };
    }
  }
  print(JSON.stringify(contents));`;

afterAll(() => {
  compose(['--profile', '*', 'down', '--volumes'], { env: ENV });
});

test("AC-FOUNDATION-13: after a broken copy only this laptop's own data is there, with its indexes", () => {
  run(mongoUpArgs());
  mongosh(`
    const mine = db.getSiblingDB('bq_mine').kept;
    mine.insertOne({ _id: 1, from: 'laptop' });
    mine.createIndex({ from: 1 }, { name: 'from_unique', unique: true });`);
  const before: unknown = JSON.parse(mongosh(CONTENTS));
  const saved = run(mongoDumpArgs(PORT));

  // The copy broke off: one collection replaced, a new one and a new database half filled.
  mongosh(`
    const mine = db.getSiblingDB('bq_mine');
    mine.kept.drop();
    mine.kept.insertOne({ _id: 1, from: 'secondary' });
    mine.added.insertOne({ _id: 1 });
    db.getSiblingDB('bq_new_service').half.insertOne({ _id: 1 });`);
  run(mongoEmptyArgs(PORT));
  assert.deepEqual(JSON.parse(mongosh(CONTENTS)), {});

  run(mongoRestoreArgs(PORT), saved);
  assert.deepEqual(JSON.parse(mongosh(CONTENTS)), before);
}, 300_000);
