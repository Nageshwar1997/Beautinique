import { defineCollection } from '@beautinique/backend-mongo';
import { APPS, type App } from '@beautinique/shared-contracts';
import type { ClientSession, Db } from 'mongodb';

export const CONSENTS = 'consents';

/**
 * What a person said yes to: that they are 18 or older (D-038, CL-102), and the Data notice of the
 * app they signed up in (D-255, CL-089).
 */
export const CONSENT_KINDS = ['adult', 'dataNotice'] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

/** Where they said it. */
export const CONSENT_WAYS = ['signUp'] as const;
export type ConsentWay = (typeof CONSENT_WAYS)[number];

export interface ConsentRecord {
  accountId: string;
  kind: ConsentKind;
  /** The version of the notice that the page showed; `null` for a declaration without one. */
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
  expiry: {
    job: 'The end of the legal hold after the account delete (TASK 08 ST-10) removes them; until then they stay.',
  },
  accountDelete: {
    none: 'Kept through the legal hold as the proof of the consent: an account’s id, no email and no name.',
  },
});

/** The two consents of a sign-up, in the transaction that makes its account. */
export async function recordSignUpConsents(
  db: Db,
  session: ClientSession,
  consent: { accountId: string; app: App; noticeVersion: string; at: Date },
): Promise<void> {
  const { accountId, app, noticeVersion, at } = consent;
  const given = { accountId, app, way: 'signUp' as const, at };
  await db.collection<ConsentRecord>(CONSENTS).insertMany(
    [
      { ...given, kind: 'adult', version: null },
      { ...given, kind: 'dataNotice', version: noticeVersion },
    ],
    { session },
  );
}
