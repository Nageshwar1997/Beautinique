import { hashToken, newTotpSecret, verifyTotp, type BlindIndex } from '@beautinique/backend-crypto';
import type { Outbox } from '@beautinique/backend-events';
import { defineCollection, timeOf, withTransaction } from '@beautinique/backend-mongo';
import { AppError, browserOf, validationFailed } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  DATA_NOTICE_VERSIONS,
  PERSON_NAME,
  SIGN_UP_APPS,
  SIGN_UP_FINISH_MINUTES,
} from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';

import { familyOf, type Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { appendAudit, contextOf, type RequestPlace } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import type { Authenticators } from './authenticators.ts';
import {
  CHALLENGE_BYTES,
  CODE_VALID_MINUTES,
  CODES,
  type CodeLimiter,
  type Codes,
} from './codes.ts';
import { recordNewAccountConsents } from './consents.ts';
import type { Credentials } from './credentials.ts';
import { challengeExpired, codeWrong } from './errors.ts';
import type { IdentityLogger } from './logger.ts';
import { paced, sendAfterAnswer, type Sleep } from './pace.ts';
import { emailOrRefuse, notAllowlisted } from './reset.ts';

export const SIGN_UPS = 'sign_ups';

/** Wrong codes of the new authenticator that a sign-up takes before it starts again. */
export const SIGN_UP_ATTEMPTS = 5;
/** What the page shows when the notice changed after it was opened (D-255). */
export const NOTICE_CHANGED_MESSAGE =
  'The Data notice has changed. Reload this page and read it again.';

const MINUTE_MS = 60_000;
// A challenge's id, which `Codes` makes: CHALLENGE_BYTES random bytes in base64url.
const CHALLENGE = new RegExp(`^[A-Za-z0-9_-]{${String(Math.ceil((CHALLENGE_BYTES * 4) / 3))}}$`);

export type SignUpApp = (typeof SIGN_UP_APPS)[number];

export interface SignUpRecord {
  /** SHA-256 of the challenge's id: the id itself is only in the page. */
  _id: string;
  app: SignUpApp;
  /** The browser that asked: the steps after it are good there only. */
  deviceId: string;
  emailNorm: string;
  name: string;
  /** The version of the Data notice that the page showed, and when the person agreed to it. */
  noticeVersion: string;
  agreedAt: Date;
  /** The email has an account of the app already: this sign-up never goes on. */
  taken: boolean;
  /** The new authenticator's secret, encrypted; `null` until the email's code was right. */
  pendingSecret: string | null;
  attempts: number;
  expiresAt: Date;
}

/** The sign-ups that are under way (D-551 rule 2): no account is there before the last step. */
export const signUpsCollection = defineCollection({
  name: SIGN_UPS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: [
      'app',
      'deviceId',
      'emailNorm',
      'name',
      'noticeVersion',
      'agreedAt',
      'taken',
      'pendingSecret',
      'attempts',
      'expiresAt',
    ],
    properties: {
      _id: { bsonType: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
      app: { enum: [...SIGN_UP_APPS] },
      deviceId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      emailNorm: { bsonType: 'string', minLength: 3, maxLength: 254 },
      name: { bsonType: 'string', minLength: PERSON_NAME.min, maxLength: PERSON_NAME.max },
      noticeVersion: { bsonType: 'string', maxLength: 20 },
      agreedAt: { bsonType: 'date' },
      taken: { bsonType: 'bool' },
      pendingSecret: { bsonType: ['string', 'null'] },
      attempts: { bsonType: 'int', minimum: 0, maximum: SIGN_UP_ATTEMPTS },
      expiresAt: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'expiresAt_ttl', key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  expiry: { ttlIndex: 'expiresAt_ttl' },
  accountDelete: {
    none: 'A sign-up is of an email with no account yet: it goes when it is done, or within the hour.',
  },
});

export interface SignUpCodeRequest extends RequestPlace {
  name: string;
  email: string;
  app: SignUpApp;
  noticeVersion: string;
  /** The device the request came from, made if it is new. */
  device: () => Promise<string>;
}

export interface SignUpEmailRequest {
  challengeId: string;
  emailCode: string;
  app: SignUpApp;
  /** The device of the request's cookie. */
  deviceId: string | undefined;
}

export interface SignUpFinishRequest extends RequestPlace {
  challengeId: string;
  password: string;
  code: string;
  app: SignUpApp;
  deviceId: string | undefined;
}

export interface SignUpDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  allowlist: Allowlist;
  accounts: Accounts;
  codes: Codes;
  /** The `blind` index: a sign-up's code is kept under a keyed hash, never the email. */
  blind: BlindIndex;
  limiter: Pick<CodeLimiter, 'hitSignUp'>;
  credentials: Credentials;
  authenticators: Authenticators;
  outbox: Outbox;
  notify: Pick<NotifyClient, 'sendCode' | 'sendSecurity'>;
  /** Throws the kill switch's 503 while sign-ups are paused (SR-009, D-521). */
  refuseIfPaused: () => Promise<void>;
  sleep: Sleep;
  logger: IdentityLogger;
}

export interface SignUp {
  /**
   * The first step: an email of the allowlist within the day's limits gets a code; one that has an
   * account of the app gets the news of it in place of a code. The answer and its time are the same
   * (SR-019), and the email goes after the answer.
   */
  requestCode(request: SignUpCodeRequest): Promise<{ challengeId: string }>;
  /**
   * The email's code, in the browser that asked for it: a new authenticator secret, kept for the
   * last step. The same code works again while it is good, so a lost answer is asked for again;
   * each time takes one of its tries, and gives a new secret.
   */
  confirmEmail(
    request: SignUpEmailRequest,
  ): Promise<{ email: string; secret: string; otpauthUri: string }>;
  /**
   * The last step: the account with its name, the password, the authenticator with ten recovery
   * codes, the two consents and the audit event, all in one transaction that takes the sign-up away.
   */
  finish(request: SignUpFinishRequest): Promise<{ accountId: string; recoveryCodes: string[] }>;
}

/** Where a sign-up's code has its owner in `codes`: the email and the browser, as one keyed hash. */
const CODE_OWNER = { collection: CODES, field: 'accountId' };

/** The sign-up of the apps whose people make their own account (TASK 08 §3.7, D-551). */
export function createSignUp(deps: SignUpDeps): SignUp {
  const { db, clock, accounts, allowlist, codes, credentials, authenticators } = deps;
  const signUps = db.collection<SignUpRecord>(SIGN_UPS);

  // The sign-up of a challenge, still good, in its own browser and app.
  const live = (challengeId: string, deviceId: string | undefined, app: SignUpApp) => {
    if (!CHALLENGE.test(challengeId) || deviceId === undefined) throw challengeExpired();
    return {
      _id: hashToken(challengeId),
      deviceId,
      app,
      expiresAt: { $gt: clock.now() },
      attempts: { $lt: SIGN_UP_ATTEMPTS },
    };
  };

  return Object.freeze<SignUp>({
    async requestCode(request) {
      const { name, app, noticeVersion, userAgent, requestId } = request;
      await deps.refuseIfPaused();
      const { emailNorm, mailboxKey } = emailOrRefuse(request.email);
      if (noticeVersion !== DATA_NOTICE_VERSIONS[app]) {
        throw validationFailed([{ path: 'noticeVersion', message: NOTICE_CHANGED_MESSAGE }]);
      }
      if (!(await allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      await deps.limiter.hitSignUp({ mailboxKey });
      const { answer, send } = await paced(deps, async () => {
        const account = await accounts.byEmail(emailNorm, familyOf(app));
        const deviceId = await request.device();
        const { challengeId, code } = await codes.issue({
          purpose: 'signUp',
          // Of this browser: another one that asks for the same email never stops this one's code.
          accountId: `signUp:${deps.blind.indexOf(`${emailNorm} ${deviceId}`, CODE_OWNER)}`,
        });
        const now = clock.now();
        await signUps.insertOne({
          _id: hashToken(challengeId),
          app,
          deviceId,
          emailNorm,
          name,
          noticeVersion,
          agreedAt: now,
          taken: account !== undefined,
          pendingSecret: null,
          attempts: 0,
          expiresAt: new Date(now.getTime() + CODE_VALID_MINUTES * MINUTE_MS),
        });
        const browser = browserOf(userAgent);
        const at = now.toISOString();
        const call = { actor: undefined, requestId };
        return {
          answer: { challengeId },
          send: () =>
            account === undefined
              ? deps.notify.sendCode(
                  {
                    to: emailNorm,
                    app,
                    purpose: 'signUp',
                    code,
                    validMinutes: CODE_VALID_MINUTES,
                    requestedAt: at,
                    browser,
                  },
                  call,
                )
              : deps.notify.sendSecurity(
                  { accountId: account._id.toHexString(), app, kind: 'accountExists', at, browser },
                  call,
                ),
        };
      });
      sendAfterAnswer(deps.logger, requestId, 'The email of a sign-up did not go.', send);
      return answer;
    },

    async confirmEmail({ challengeId, emailCode, app, deviceId }) {
      await deps.refuseIfPaused();
      const its = live(challengeId, deviceId, app);
      const record = await signUps.findOne(its, timeOf());
      if (record === null) throw challengeExpired();
      const checked = await codes.check({
        purpose: 'signUp',
        challengeId,
        code: emailCode,
        spend: false,
      });
      if (checked.result === 'gone') throw challengeExpired();
      // The code of an email that has an account went to nobody: no guess of it goes on (SR-019).
      if (checked.result === 'wrong' || record.taken) throw codeWrong();
      const secret = newTotpSecret();
      const pendingSecret = authenticators.sealPending(secret, {
        collection: SIGN_UPS,
        recordId: record._id,
      });
      const kept = await signUps.updateOne(its, {
        $set: {
          pendingSecret,
          expiresAt: new Date(clock.now().getTime() + SIGN_UP_FINISH_MINUTES * MINUTE_MS),
        },
      });
      if (kept.matchedCount !== 1) throw challengeExpired();
      const email = record.emailNorm;
      return { email, secret, otpauthUri: authenticators.uriOf(secret, email) };
    },

    async finish({ challengeId, password, code, app, deviceId, ip, userAgent, requestId }) {
      await deps.refuseIfPaused();
      const record = await signUps.findOne(live(challengeId, deviceId, app), timeOf());
      if (record === null || record.pendingSecret === null) throw challengeExpired();
      const { _id, emailNorm, name, noticeVersion, agreedAt, pendingSecret } = record;
      if (!(await allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      // The password's own checks first (SR-013): a 400 that says why, with no try taken.
      const prepared = await credentials.prepare(password);
      const secret = authenticators.openPending(pendingSecret, {
        collection: SIGN_UPS,
        recordId: _id,
      });
      // A new secret has used no code yet.
      const step = verifyTotp(secret, code, { now: clock.now().getTime(), after: 0 });
      if (step === undefined) {
        await signUps.updateOne(live(challengeId, deviceId, app), { $inc: { attempts: 1 } });
        throw codeWrong();
      }
      try {
        return await withTransaction(
          deps.client,
          async (session) => {
            const spent = await signUps.deleteOne(
              { ...live(challengeId, deviceId, app), pendingSecret },
              { session },
            );
            if (spent.deletedCount !== 1) throw challengeExpired();
            // Taken off the allowlist at this moment: the one or the other (D-133).
            if (!(await allowlist.isAllowed(emailNorm, session))) throw notAllowlisted();
            const account = await accounts.create(
              {
                family: familyOf(app),
                emailNorm,
                personId: await accounts.personOf(emailNorm, session),
                name,
              },
              session,
            );
            const accountId = account._id.toHexString();
            await credentials.save(accountId, prepared, session);
            const recoveryCodes = await authenticators.enroll({ accountId, secret, step }, session);
            await recordNewAccountConsents(db, session, {
              accountId,
              app,
              way: 'signUp',
              noticeVersion,
              at: agreedAt,
            });
            await appendAudit(deps.outbox, db, session, {
              name: 'signUp.finished',
              target: { type: 'account', id: accountId },
              version: 0,
              before: null,
              after: { app, notice: noticeVersion },
              context: contextOf({ ip, userAgent, requestId }, null),
              accountId,
            });
            return { accountId, recoveryCodes };
          },
          { clock },
        );
      } catch (error) {
        // The email got its account meanwhile, in another browser: from the start, the page's email
        // says so.
        if (error instanceof AppError && error.code === 'CONFLICT') throw challengeExpired();
        throw error;
      }
    },
  });
}
