import { defineCollection, timeOf, withTransaction } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { APPS, SELLER_NOTICE_VERSION, type App } from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import { policyChanged } from './errors.ts';
import type { Policies } from './policies.ts';

export const CONSENTS = 'consents';

/**
 * What a person said yes to: that they are 18 or older (D-038, CL-102), the Data notice of the app
 * they signed up in (D-255, CL-089), and of a seller, the notice about their business's details, the
 * seller agreement and its undertaking (D-552 rules 6 and 7).
 */
export const CONSENT_KINDS = [
  'adult',
  'dataNotice',
  'sellerNotice',
  'sellerAgreement',
  'sellerUndertaking',
] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

/** Where they said it: a store's staff as they accept their invite (D-554 rule 6). */
export const CONSENT_WAYS = ['signUp', 'onboarding', 'invite'] as const;
export type ConsentWay = (typeof CONSENT_WAYS)[number];

export interface ConsentRecord {
  accountId: string;
  kind: ConsentKind;
  /** The version of the text that the page showed; `null` for a declaration without one. */
  version: string | null;
  app: App;
  way: ConsentWay;
  /** When the person ticked it and sent the form. */
  at: Date;
}

/** The consents (D-551 rule 4): only added to; a new version of a notice is a new record. */
export const consentsCollection = defineCollection({
  name: CONSENTS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'kind', 'version', 'app', 'way', 'at'],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      kind: { enum: [...CONSENT_KINDS] },
      version: { bsonType: ['string', 'null'], maxLength: 20 },
      app: { enum: [...APPS] },
      way: { enum: [...CONSENT_WAYS] },
      at: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'accountId_at', key: { accountId: 1, at: 1 } }],
  expiry: { job: 'The account’s closing removes them; they never expire before it.' },
  accountDelete: {
    // Their sealed copy is the proof of the consent, through the legal hold (./closing.ts).
    run: async ({ db, session, accountId }) => {
      await db
        .collection<ConsentRecord>(CONSENTS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** The two consents of a new account, in the transaction that makes it. */
export async function recordNewAccountConsents(
  db: Db,
  session: ClientSession,
  consent: {
    accountId: string;
    app: App;
    way: Extract<ConsentWay, 'signUp' | 'invite'>;
    noticeVersion: string;
    at: Date;
  },
): Promise<void> {
  const { noticeVersion, ...given } = consent;
  await db.collection<ConsentRecord>(CONSENTS).insertMany(
    [
      { ...given, kind: 'adult', version: null },
      { ...given, kind: 'dataNotice', version: noticeVersion },
    ],
    { session },
  );
}

/** What a seller agreed to, for catalog (D-552 rules 6 and 7). */
export interface SellerConsents {
  agreement: {
    /** The version of now. */
    current: string;
    /** The newest version they agreed to, which can be an older one. */
    agreed: { version: string; at: string } | null;
  };
  /** Whether to the notice of now. */
  noticeAgreed: boolean;
}

export interface Consents {
  /** A seller agrees to a policy, and gives its undertaking, in the version of now. */
  agree(accountId: string, policy: 'sellerAgreement', version: string): Promise<void>;
  /** A seller agrees to the notice about their business's details, in the version of now. */
  agreeToSellerNotice(accountId: string, version: string): Promise<void>;
  ofSeller(accountId: string): Promise<SellerConsents>;
}

export interface ConsentsOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  policies: Policies;
}

export function createConsents({ client, db, clock, policies }: ConsentsOptions): Consents {
  const consents = db.collection<ConsentRecord>(CONSENTS);

  // Once a version: agreeing again changes nothing. The kinds of one tick of the page go together,
  // so one is never there without the other. Two calls at one moment can each write; both are true.
  async function give(
    accountId: string,
    version: string,
    kinds: [ConsentKind, ...ConsentKind[]],
  ): Promise<void> {
    const at = clock.now();
    await withTransaction(
      client,
      async (session) => {
        const given = await consents.findOne(
          { accountId, kind: kinds[0], version },
          { projection: { _id: 1 }, ...timeOf(session) },
        );
        if (given !== null) return;
        await consents.insertMany(
          kinds.map((kind) => ({
            accountId,
            kind,
            version,
            app: 'seller' as const,
            way: 'onboarding' as const,
            at,
          })),
          { session },
        );
      },
      { clock },
    );
  }

  return Object.freeze({
    async agree(accountId: string, policy: 'sellerAgreement', version: string) {
      if (version !== (await policies.versionOf(policy))) throw policyChanged();
      await give(accountId, version, ['sellerAgreement', 'sellerUndertaking']);
    },
    async agreeToSellerNotice(accountId: string, version: string) {
      if (version !== SELLER_NOTICE_VERSION) throw policyChanged();
      await give(accountId, version, ['sellerNotice']);
    },
    async ofSeller(accountId: string) {
      const newest = (kind: ConsentKind, version?: string) =>
        consents.findOne(
          { accountId, kind, ...(version === undefined ? {} : { version }) },
          { sort: { at: -1 }, ...timeOf() },
        );
      const [current, agreed, notice] = await Promise.all([
        policies.versionOf('sellerAgreement'),
        newest('sellerAgreement'),
        newest('sellerNotice', SELLER_NOTICE_VERSION),
      ]);
      return {
        agreement: {
          current,
          agreed:
            agreed?.version == null
              ? null
              : { version: agreed.version, at: agreed.at.toISOString() },
        },
        noticeAgreed: notice !== null,
      };
    },
  });
}
