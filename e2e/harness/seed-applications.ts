// The application to sell of the run's seller in the TEST databases (D-552): each flow starts from its
// own. Everything after that goes by the pages, the answers of Seller Ops too (D-553).
import { MongoClient, type Db } from 'mongodb';

import { testDatabaseOf } from './setup.ts';

async function inDatabase<T>(
  service: 'identity' | 'catalog' | 'notify',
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

/**
 * As on the seller's first day: no notice agreed to, no agreement, no application, no store and no
 * news. No store of an earlier run's account is left either: a brand has one seller (D-552 rule 5).
 */
export async function clearApplicationOf(email: string): Promise<void> {
  const accountId = await accountIdOf(email);
  await inDatabase('identity', async (db) => {
    await db.collection('consents').deleteMany({
      accountId,
      kind: { $in: ['sellerNotice', 'sellerAgreement', 'sellerUndertaking'] },
    });
    await db.collection('seller_grants').deleteMany({});
  });
  await inDatabase('catalog', async (db) => {
    for (const name of ['applications', 'seller_documents', 'sellers', 'brands', 'store_states']) {
      await db.collection(name).deleteMany({});
    }
  });
  await inDatabase('notify', (db) => db.collection('inbox').deleteMany({ accountId }));
}
