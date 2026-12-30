// The application to sell of the run's seller in the TEST catalog database (D-552): each flow starts
// from its own. What Seller Ops answers has no screen yet, so its answer is written here as their
// own act leaves it; the act itself is tested on the real database in `backend/catalog`.
import { MongoClient, type Db } from 'mongodb';

import { testDatabaseOf } from './setup.ts';

async function inDatabase<T>(
  service: 'identity' | 'catalog',
  work: (db: Db) => Promise<T>,
): Promise<T> {
  const { uri, dbName } = testDatabaseOf(service, service.toUpperCase());
  const client = new MongoClient(uri);
  try {
    return await work(client.db(dbName));
  } finally {
    await client.close();
  }
}

/** The account of the seller with this email. */
const accountIdOf = (email: string) =>
  inDatabase('identity', async (db) => {
    const account = await db.collection('accounts').findOne({ emailNorm: email, family: 'seller' });
    if (account === null) throw new Error(`There is no seller ${email}: its setup did not run.`);
    return account._id.toHexString();
  });

/** As on the seller's first day: no notice agreed to, no agreement, no application. */
export async function clearApplicationOf(email: string): Promise<void> {
  const accountId = await accountIdOf(email);
  await inDatabase('identity', (db) =>
    db.collection('consents').deleteMany({
      accountId,
      kind: { $in: ['sellerNotice', 'sellerAgreement', 'sellerUndertaking'] },
    }),
  );
  await inDatabase('catalog', async (db) => {
    for (const name of ['applications', 'seller_documents']) {
      await db.collection(name).deleteMany({ accountId });
    }
  });
}

/** The answer of Seller Ops, on an application that is sent. */
export async function answerApplicationOf(
  email: string,
  decision:
    | { result: 'approved' }
    | { result: 'rejected'; problems: { section: string; reason: string; note: string | null }[] },
): Promise<void> {
  const accountId = await accountIdOf(email);
  const problems = decision.result === 'rejected' ? decision.problems : [];
  await inDatabase('catalog', async (db) => {
    const { matchedCount } = await db.collection('applications').updateOne(
      { accountId, status: 'submitted' },
      {
        $set: {
          status: decision.result,
          toFix: problems.map(({ section }) => section),
          // The account that answers is never shown to the seller (D-552 rule 11).
          decision: { result: decision.result, at: new Date(), by: 'f'.repeat(24), problems },
        },
        $inc: { version: 1 },
      },
    );
    if (matchedCount !== 1) throw new Error(`${email} has no application that is sent.`);
  });
}
