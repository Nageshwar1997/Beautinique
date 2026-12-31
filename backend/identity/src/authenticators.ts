import { randomBytes } from 'node:crypto';

import {
  encodeBase32,
  totpUri,
  verifyTotp,
  type CodeHasher,
  type FieldCipher,
} from '@beautinique/backend-crypto';
import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { RECOVERY_CODE_COUNT } from '@beautinique/shared-contracts';
import type { ClientSession, Db } from 'mongodb';

export const AUTHENTICATORS = 'authenticators';

/** The name the authenticator app shows above the account's codes. */
export const TOTP_ISSUER = 'Beautinique';

// A recovery code: 10 base32 characters (50 random bits), shown as XXXXX-XXXXX.
const RECOVERY_CODE = /^[A-Z2-7]{10}$/;
const RECOVERY_HASH = 'recovery_code';
// The step before the first: no code is used yet.
const NO_STEP = -1;

export interface RecoveryCodeRecord {
  /** `createCodeHasher`'s hash, never the code (SR-022). */
  hash: string;
  usedAt: Date | null;
}

export interface AuthenticatorRecord {
  /** The account's id. */
  _id: string;
  /** The TOTP secret, encrypted with the `field` keyring for this account (D-491). */
  secret: string;
  /** The last step whose code worked: a code works once (SR-011). */
  lastStep: number;
  recoveryCodes: RecoveryCodeRecord[];
  enrolledAt: Date;
}

/** The staff's authenticators (D-199, SR-011, SR-022): the secret encrypted, the codes hashed. */
export const authenticatorsCollection = defineCollection({
  name: AUTHENTICATORS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['secret', 'lastStep', 'recoveryCodes', 'enrolledAt'],
    properties: {
      _id: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      secret: { bsonType: 'string', pattern: '^v1\\.' },
      lastStep: { bsonType: 'int', minimum: NO_STEP },
      recoveryCodes: {
        bsonType: 'array',
        maxItems: RECOVERY_CODE_COUNT,
        items: {
          bsonType: 'object',
          required: ['hash', 'usedAt'],
          properties: {
            hash: { bsonType: 'string', pattern: '^c1\\.' },
            usedAt: { bsonType: ['date', 'null'] },
          },
        },
      },
      enrolledAt: { bsonType: 'date' },
    },
  },
  indexes: [],
  expiry: { job: 'The account delete removes it with its account; a reset removes it at once.' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection<AuthenticatorRecord>(AUTHENTICATORS)
        .deleteOne({ _id: accountId.toHexString() }, { session });
    },
  },
});

/** Takes an account's authenticator away (a reset, D-200): `false` when it had none. */
export async function removeAuthenticator(
  db: Db,
  accountId: string,
  session?: ClientSession,
): Promise<boolean> {
  const removed = await db
    .collection<AuthenticatorRecord>(AUTHENTICATORS)
    .deleteOne({ _id: accountId }, session === undefined ? {} : { session });
  return removed.deletedCount === 1;
}

/** Ten new recovery codes, as the person sees them once: XXXXX-XXXXX. */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const code = encodeBase32(randomBytes(7)).slice(0, 10);
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  });
}

/** A typed recovery code in its one form (any case, spaces and dashes left out), or `undefined`. */
export function recoveryCodeOf(typed: string): string | undefined {
  const code = typed.toUpperCase().replace(/[\s-]/g, '');
  return RECOVERY_CODE.test(code) ? code : undefined;
}

/** What proves the person has their authenticator: its code, or one recovery code (D-200). */
export type Proof = { kind: 'code'; code: string } | { kind: 'recoveryCode'; code: string };

/** A proof that worked, with the recovery codes still unused; or one that did not. */
export type ProofResult = { ok: true; recoveryCodesLeft: number } | { ok: false };

export interface Authenticators {
  has(accountId: string): Promise<boolean>;
  /** Those of these accounts that have one. */
  among(accountIds: readonly string[]): Promise<ReadonlySet<string>>;
  /**
   * Checks a proof: a code of a step after the last used one, kept by a conditional write (SR-011);
   * or an unused recovery code, spent by a conditional write (SR-022). Two requests with one proof
   * never both pass. An account with no authenticator never passes.
   */
  prove(accountId: string, proof: Proof): Promise<ProofResult>;
  /** The same for an account that has none: `undefined`, and nothing written, when it has one by now. */
  add(
    enrolled: { accountId: string; secret: string; step: number },
    session: ClientSession,
  ): Promise<string[] | undefined>;
  /** Saves a new authenticator, whose first code was of `step`: its recovery codes, shown once. */
  enroll(
    input: { accountId: string; secret: string; step: number },
    session?: ClientSession,
  ): Promise<string[]>;
  /** New recovery codes in place of the old: `undefined` with no authenticator. */
  renewRecoveryCodes(accountId: string, session?: ClientSession): Promise<string[] | undefined>;
  /** The secret of a new authenticator, encrypted for where it waits for its first code. */
  sealPending(secret: string, place: PendingPlace): string;
  openPending(sealed: string, place: PendingPlace): string;
  /** The link of a QR code for a secret and the account's email. */
  uriOf(secret: string, email: string): string;
}

/** Where a new secret waits: a setup token's record. */
export interface PendingPlace {
  collection: string;
  recordId: string;
}

export interface AuthenticatorsOptions {
  db: Db;
  clock: Clock;
  /** The `field` keyring's cipher: the secrets (Q-416). */
  fields: FieldCipher;
  /** The `blind` keyring's code hasher: the recovery codes. */
  hasher: CodeHasher;
}

const unused = (codes: readonly RecoveryCodeRecord[]) =>
  codes.filter((code) => code.usedAt === null).length;

export function createAuthenticators({
  db,
  clock,
  fields,
  hasher,
}: AuthenticatorsOptions): Authenticators {
  const authenticators = db.collection<AuthenticatorRecord>(AUTHENTICATORS);
  const secretPlace = (accountId: string) => ({
    collection: AUTHENTICATORS,
    field: 'secret',
    recordId: accountId,
  });
  const hashed = (accountId: string, codes: readonly string[]): RecoveryCodeRecord[] =>
    codes.map((code) => ({
      hash: hasher.hash(recoveryCodeOf(code) as string, { purpose: RECOVERY_HASH, ref: accountId }),
      usedAt: null,
    }));

  async function proveCode(record: AuthenticatorRecord, code: string): Promise<ProofResult> {
    const secret = fields.decrypt(record.secret, secretPlace(record._id));
    const step = verifyTotp(secret, code, { now: clock.now().getTime(), after: record.lastStep });
    if (step === undefined) return { ok: false };
    const kept = await authenticators.updateOne(
      { _id: record._id, lastStep: { $lt: step } },
      { $set: { lastStep: step } },
    );
    return kept.modifiedCount === 1
      ? { ok: true, recoveryCodesLeft: unused(record.recoveryCodes) }
      : { ok: false };
  }

  async function proveRecoveryCode(
    record: AuthenticatorRecord,
    typed: string,
  ): Promise<ProofResult> {
    const code = recoveryCodeOf(typed);
    if (code === undefined) return { ok: false };
    const place = { purpose: RECOVERY_HASH, ref: record._id };
    const at = record.recoveryCodes.findIndex(
      (one) => one.usedAt === null && hasher.verify(code, one.hash, place),
    );
    if (at === -1) return { ok: false };
    const field = `recoveryCodes.${String(at)}`;
    const spent = await authenticators.updateOne(
      {
        _id: record._id,
        [`${field}.hash`]: (record.recoveryCodes[at] as RecoveryCodeRecord).hash,
        [`${field}.usedAt`]: null,
      },
      { $set: { [`${field}.usedAt`]: clock.now() } },
    );
    return spent.modifiedCount === 1
      ? { ok: true, recoveryCodesLeft: unused(record.recoveryCodes) - 1 }
      : { ok: false };
  }

  const recordOf = (accountId: string, secret: string, step: number, codes: readonly string[]) => ({
    secret: fields.encrypt(secret, secretPlace(accountId)),
    lastStep: step,
    recoveryCodes: hashed(accountId, codes),
    enrolledAt: clock.now(),
  });
  return Object.freeze({
    async has(accountId: string) {
      return (
        (await authenticators.countDocuments({ _id: accountId }, { limit: 1, ...timeOf() })) === 1
      );
    },
    async among(accountIds: readonly string[]) {
      const found = await authenticators
        .find({ _id: { $in: [...accountIds] } }, { projection: { _id: 1 }, ...timeOf() })
        .toArray();
      return new Set(found.map(({ _id }) => _id));
    },
    async prove(accountId: string, proof: Proof) {
      const record = await authenticators.findOne({ _id: accountId }, timeOf());
      if (record === null) return { ok: false } as const;
      return proof.kind === 'code'
        ? proveCode(record, proof.code)
        : proveRecoveryCode(record, proof.code);
    },
    async add(
      { accountId, secret, step }: { accountId: string; secret: string; step: number },
      session: ClientSession,
    ) {
      const codes = newRecoveryCodes();
      const added = await authenticators.updateOne(
        { _id: accountId },
        { $setOnInsert: recordOf(accountId, secret, step, codes) },
        { upsert: true, session },
      );
      return added.upsertedCount === 1 ? codes : undefined;
    },
    async enroll(
      { accountId, secret, step }: { accountId: string; secret: string; step: number },
      session?: ClientSession,
    ) {
      const codes = newRecoveryCodes();
      await authenticators.replaceOne(
        { _id: accountId },
        recordOf(accountId, secret, step, codes),
        { upsert: true, ...(session === undefined ? {} : { session }) },
      );
      return codes;
    },
    async renewRecoveryCodes(accountId: string, session?: ClientSession) {
      const codes = newRecoveryCodes();
      const renewed = await authenticators.updateOne(
        { _id: accountId },
        { $set: { recoveryCodes: hashed(accountId, codes) } },
        session === undefined ? {} : { session },
      );
      return renewed.matchedCount === 1 ? codes : undefined;
    },
    sealPending: (secret: string, place: PendingPlace) =>
      fields.encrypt(secret, { ...place, field: 'pendingSecret' }),
    openPending: (sealed: string, place: PendingPlace) =>
      fields.decrypt(sealed, { ...place, field: 'pendingSecret' }),
    uriOf: (secret: string, email: string) =>
      totpUri({ secret, issuer: TOTP_ISSUER, account: email }),
  });
}
