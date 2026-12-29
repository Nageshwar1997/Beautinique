// The start of a seller's sign-up in the TEST identity database (D-551): their email on the allowlist,
// and nothing left of an earlier run's account or codes with it. Seller's flows run alone in CI, with
// no Master to put the email there.
import { MongoClient } from 'mongodb';

import { testDatabaseOf } from './setup.ts';

/** The email may sign up, as if for the first time. Only that email's account goes, never another's. */
export async function allowSignUpOf(email: string): Promise<void> {
  const { uri, dbName } = testDatabaseOf('identity', 'IDENTITY');
  const client = new MongoClient(uri);
  try {
    const db = client.db(dbName);
    await db.collection('accounts').deleteMany({ emailNorm: email, family: 'seller' });
    // The day's counts of the codes, so that a third run of a day is not one code too many.
    for (const name of ['codes', 'code_counts', 'sign_ups']) {
      await db.collection(name).deleteMany({});
    }
    const entry = { kind: 'exact', note: 'E2E', addedBy: null, addedAt: new Date() };
    await db
      .collection('allowlist')
      .updateOne({ emailNorm: email }, { $setOnInsert: entry }, { upsert: true });
  } finally {
    await client.close();
  }
}
