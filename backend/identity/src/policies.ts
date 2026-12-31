import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { POLICIES, type Policy, type policySchema } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';
import type { output } from 'zod';

import { SELLER_AGREEMENT_V1_0_0 } from './policies/seller-agreement-v1.0.0.ts';

export const POLICY_VERSIONS = 'policy_versions';

/** The text of one version. */
export interface PolicyText {
  version: string;
  title: string;
  /** No licensed lawyer has read it (D-026): its page says DUMMY. */
  dummy: boolean;
  sections: { title: string; paragraphs: string[] }[];
  /** What its second tick says, line by line (D-240). */
  undertaking: string[];
}

export interface PolicyRecord extends PolicyText {
  /** `<policy>@<version>`: a version is there once. */
  _id: string;
  policy: Policy;
  /** Its place among the policy's versions, from 1: the highest is the one of now. */
  order: number;
  /** When a release first had it. */
  publishedAt: Date;
}

/**
 * The versions of each policy, the oldest first (D-552 rule 6). The last is the one of now. A new
 * version joins at the end; one that was on live is never edited or removed, for people agreed to it.
 */
export const POLICY_TEXTS: Readonly<Record<Policy, readonly PolicyText[]>> = Object.freeze({
  sellerAgreement: [SELLER_AGREEMENT_V1_0_0],
});

const lines = { bsonType: 'array', items: { bsonType: 'string' } } as const;

/** Every version of every policy, as data (D-150, D-552 rule 6): only added to. */
export const policyVersionsCollection = defineCollection({
  name: POLICY_VERSIONS,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: [
      '_id',
      'policy',
      'version',
      'order',
      'publishedAt',
      'title',
      'dummy',
      'sections',
      'undertaking',
    ],
    properties: {
      _id: { bsonType: 'string' },
      policy: { enum: [...POLICIES] },
      version: { bsonType: 'string', pattern: '^v[0-9]+\\.[0-9]+\\.[0-9]+$' },
      order: { bsonType: 'int', minimum: 1 },
      publishedAt: { bsonType: 'date' },
      title: { bsonType: 'string' },
      dummy: { bsonType: 'bool' },
      sections: {
        bsonType: 'array',
        items: {
          bsonType: 'object',
          required: ['title', 'paragraphs'],
          properties: { title: { bsonType: 'string' }, paragraphs: lines },
        },
      },
      undertaking: lines,
    },
  },
  indexes: [{ name: 'policy_order', key: { policy: 1, order: -1 }, unique: true }],
  expiry: { never: 'A version stays: what a person agreed to is proved by its text.' },
  accountDelete: { none: 'The store’s own texts: nothing about a person.' },
});

/**
 * Writes the versions that the database does not have yet (the release step, at every start). One
 * that it has stays as it is, whatever the code says now: people agreed to that text.
 */
export async function seedPolicies(
  db: Db,
  clock: Clock,
  texts: Readonly<Record<Policy, readonly PolicyText[]>> = POLICY_TEXTS,
): Promise<void> {
  const publishedAt = clock.now();
  await db.collection<PolicyRecord>(POLICY_VERSIONS).bulkWrite(
    POLICIES.flatMap((policy) =>
      texts[policy].map((text, at) => ({
        updateOne: {
          filter: { _id: `${policy}@${text.version}` },
          update: { $setOnInsert: { policy, order: at + 1, publishedAt, ...text } },
          upsert: true,
        },
      })),
    ),
  );
}

export interface Policies {
  /** A policy in its version of now, as its page shows it. */
  current(policy: Policy): Promise<output<typeof policySchema>>;
  /** Only the version of now. */
  versionOf(policy: Policy): Promise<string>;
}

export function createPolicies(db: Db): Policies {
  const versions = db.collection<PolicyRecord>(POLICY_VERSIONS);
  const newest = async (policy: Policy, projection: Partial<Record<keyof PolicyRecord, 1>>) => {
    const record = await versions.findOne(
      { policy },
      { sort: { order: -1 }, projection, ...timeOf() },
    );
    if (record === null)
      throw new Error(`The policy ${policy} has no version: the release step ran?`);
    return record;
  };
  return Object.freeze({
    async current(policy: Policy) {
      const { version, title, publishedAt, dummy, sections, undertaking } = await newest(
        policy,
        {},
      );
      return {
        policy,
        version,
        title,
        publishedAt: publishedAt.toISOString(),
        dummy,
        sections,
        undertaking,
      };
    },
    versionOf: async (policy: Policy) => (await newest(policy, { version: 1 })).version,
  });
}
