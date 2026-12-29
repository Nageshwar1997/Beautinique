// What the TEST identity database needs of sellers (D-551): the start of a sign-up, with the email on
// the allowlist and nothing left of an earlier run's account or codes with it (Seller's flows run alone
// in CI, with no Master to put the email there); and a seller for Master's list.
import { MongoClient, ObjectId } from 'mongodb';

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

/** A seller for Master's list of them, with a name and an email long enough to break a narrow page. */
export async function haveLongNamedSeller(): Promise<void> {
  const { uri, dbName } = testDatabaseOf('identity', 'IDENTITY');
  const client = new MongoClient(uri);
  try {
    const emailNorm = `${'very-long-shop-name-'.repeat(2)}owner@example.com`;
    await client
      .db(dbName)
      .collection('accounts')
      .updateOne(
        { emailNorm, family: 'seller' },
        {
          $setOnInsert: {
            personId: new ObjectId(),
            name: 'Venkatanarasimharajuvaripeta Subrahmanyam',
            status: 'active',
            createdAt: new Date(),
          },
        },
        { upsert: true },
      );
  } finally {
    await client.close();
  }
}
