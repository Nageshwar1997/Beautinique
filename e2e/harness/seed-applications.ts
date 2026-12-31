// The application to sell of the run's seller in the TEST databases (D-552): each flow starts from its
// own. Everything after that goes by the pages, the answers of Seller Ops too (D-553). Only the flow of
// a store's staff (D-554) starts from a store that is open: how one opens is the approval's own flow.
import { MongoClient, ObjectId, type Db } from 'mongodb';

import { brandNameKey } from '../../backend/catalog/src/brand-name.ts';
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
    for (const name of ['seller_grants', 'store_grants', 'store_invites', 'store_limits']) {
      await db.collection(name).deleteMany({});
    }
  });
  await inDatabase('catalog', async (db) => {
    for (const name of ['applications', 'seller_documents', 'sellers', 'brands', 'store_states']) {
      await db.collection(name).deleteMany({});
    }
  });
  await inDatabase('notify', (db) => db.collection('inbox').deleteMany({ accountId }));
}

/** The store that `openStoreOf` opens. */
export const STORE = {
  business: 'Asha Beauty Private Limited',
  brand: 'Lotus E2E',
  gstin: '27DUMMY1234A1Z0',
};

/** The seller with this email is approved, and owns a store in Maharashtra: nothing of it is there yet. */
export async function openStoreOf(email: string): Promise<void> {
  await clearApplicationOf(email);
  const accountId = await accountIdOf(email);
  const at = new Date();
  const [applicationId, sellerId, staff] = [new ObjectId(), new ObjectId(), new ObjectId()];
  const agreement = { version: 'v1.0.0', at };
  const business = {
    name: STORE.business,
    addressLines: ['12 Lotus Lane'],
    city: 'Pune',
    stateCode: 27,
    pincode: '411001',
    website: null,
    msmeNumber: null,
    epr: { kind: 'smallEnterprise' },
    relatedParty: false,
    platformEquityPercent: 0,
  };
  const contacts = {
    customerCare: { email: 'care@example.com', phone: '9000000001' },
    grievanceOfficer: { name: 'Ravi Kumar', email: 'ravi@example.com', phone: '9000000002' },
  };
  const gstins = [{ stateCode: 27, gstin: STORE.gstin }];
  const brand = { name: STORE.brand, relation: 'owner' };
  await inDatabase('catalog', async (db) => {
    await db.collection('applications').insertOne({
      _id: applicationId,
      accountId,
      personId: new ObjectId().toHexString(),
      status: 'approved',
      version: 7,
      business: { version: 1, value: business },
      brand: { version: 1, value: brand },
      gst: { version: 1, value: { registrations: gstins } },
      contacts: { version: 1, value: contacts },
      toFix: [],
      agreement,
      sentAt: at,
      firstSentAt: at,
      brandKey: brandNameKey(STORE.brand),
      decision: {
        result: 'approved',
        at,
        by: staff.toHexString(),
        byPerson: staff.toHexString(),
        problems: [],
        version: 7,
        sections: { business: 1, brand: 1, gst: 1, contacts: 1 },
      },
      createdAt: at,
      touchedAt: at,
      erasedAt: null,
    });
    await db.collection('sellers').insertOne({
      _id: sellerId,
      accountId,
      applicationId: applicationId.toHexString(),
      status: 'active',
      version: 1,
      business,
      contacts,
      gstins,
      agreement,
      approvedAt: at,
      statesTold: [27],
    });
    await db.collection('brands').insertOne({
      _id: new ObjectId(),
      ...brand,
      nameKey: brandNameKey(STORE.brand),
      sellerId: sellerId.toHexString(),
      createdAt: at,
    });
  });
  await inDatabase('identity', (db) =>
    db.collection('seller_grants').insertOne({
      accountId,
      role: 'accountOwner',
      sellerId: sellerId.toHexString(),
      validFrom: at,
      createdAt: at,
    }),
  );
}
