import { hashToken, newTotpSecret, randomToken, verifyTotp } from '@beautinique/backend-crypto';
import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import { unauthenticated, validationFailed } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { Db, MongoClient } from 'mongodb';

import type { Accounts } from './accounts.ts';
import { appendAudit } from './audit-trail.ts';
import type { OwnStep } from './authenticator-flows.ts';
import type { Authenticators } from './authenticators.ts';
import { CHALLENGE_BYTES } from './codes.ts';
import type { Credentials } from './credentials.ts';
import {
  authenticatorExists,
  challengeExpired,
  codeWrong,
  PASSWORD_WRONG_MESSAGE,
} from './errors.ts';
import type { Lockout } from './lockout.ts';
import { endSessionsOf, SIGN_IN_TICKETS, type Sessions } from './sessions.ts';
import {
  CHALLENGE,
  ENROLL_TICKET_VALID_MS,
  TICKET_ATTEMPTS,
  type SignInTicketRecord,
} from './sign-in.ts';
import type { StoreStaff } from './store-staff.ts';

export interface OwnAuthenticator {
  /**
   * A new secret for the signed-in account, which has none, once its password is typed again. A wrong
   * password counts toward the sign-in lock, and while that lock is on none is taken (D-182).
   */
  start(
    step: OwnStep,
    request: { password: string; deviceId: string | undefined },
  ): Promise<{ challengeId: string; email: string; secret: string; otpauthUri: string }>;
  /**
   * Sets it up with its first code: this session goes on, as one with an authenticator, and every
   * other session of the account ends.
   */
  add(
    step: OwnStep,
    request: { challengeId: string; code: string; deviceId: string | undefined },
  ): Promise<string[]>;
}

export interface OwnAuthenticatorDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Accounts;
  credentials: Credentials;
  authenticators: Authenticators;
  lockout: Lockout;
  sessions: Pick<Sessions, 'forgetAccounts' | 'proved'>;
  storeStaff: Pick<StoreStaff, 'enrolled'>;
  outbox: Outbox;
}

/**
 * An authenticator by one's own choice (D-554 rule 7): of an account of a store's staff whose role asks
 * for none, from its Security page. Its pending secret waits on a ticket, as a sign-in's does.
 */
export function createOwnAuthenticator(deps: OwnAuthenticatorDeps): OwnAuthenticator {
  const { client, db, clock, authenticators, lockout } = deps;
  const tickets = db.collection<SignInTicketRecord>(SIGN_IN_TICKETS);
  const passwordWrong = () =>
    validationFailed([{ path: 'password', message: PASSWORD_WRONG_MESSAGE }]);

  return Object.freeze({
    async start(
      { accountId, app, context }: OwnStep,
      { password, deviceId }: { password: string; deviceId: string | undefined },
    ) {
      if (deviceId === undefined) throw unauthenticated();
      const ip = context.ip ?? '';
      if ((await lockout.lockOf(accountId, ip)) !== undefined) throw passwordWrong();
      const changedAt = await deps.credentials.check(accountId, password);
      if (changedAt === undefined) {
        await lockout.recordFailure(accountId, ip);
        throw passwordWrong();
      }
      // Again after the password: of many sent at once, those before this one may have placed the lock.
      if ((await lockout.lockOf(accountId, ip)) !== undefined) throw passwordWrong();
      if (await authenticators.has(accountId)) throw authenticatorExists();
      const email = await deps.accounts.emailOf(accountId);
      if (email === undefined) throw unauthenticated();
      const challengeId = randomToken(CHALLENGE_BYTES);
      const _id = hashToken(challengeId);
      const secret = newTotpSecret();
      await tickets.insertOne({
        _id,
        accountId,
        app,
        deviceId,
        passwordChangedAt: changedAt,
        attempts: 0,
        expiresAt: new Date(clock.now().getTime() + ENROLL_TICKET_VALID_MS),
        usedAt: null,
        step: 'add',
        pendingSecret: authenticators.sealPending(secret, {
          collection: SIGN_IN_TICKETS,
          recordId: _id,
        }),
      });
      return { challengeId, email, secret, otpauthUri: authenticators.uriOf(secret, email) };
    },

    async add(
      { accountId, sessionId, app, context }: OwnStep,
      {
        challengeId,
        code,
        deviceId,
      }: { challengeId: string; code: string; deviceId: string | undefined },
    ) {
      if (!CHALLENGE.test(challengeId) || deviceId === undefined) throw challengeExpired();
      const _id = hashToken(challengeId);
      const waiting = { _id, accountId, app, deviceId, step: 'add' as const, usedAt: null };
      const ticket = await tickets.findOneAndUpdate(
        { ...waiting, expiresAt: { $gt: clock.now() }, attempts: { $lt: TICKET_ATTEMPTS } },
        { $inc: { attempts: 1 } },
        timeOf(),
      );
      if (ticket?.pendingSecret === undefined) throw challengeExpired();
      const secret = authenticators.openPending(ticket.pendingSecret, {
        collection: SIGN_IN_TICKETS,
        recordId: _id,
      });
      // A new secret has used no code yet.
      const step = verifyTotp(secret, code, { now: clock.now().getTime(), after: 0 });
      if (step === undefined) throw codeWrong();
      const recoveryCodes = await withTransaction(
        client,
        async (session) => {
          const spent = await tickets.updateOne(
            waiting,
            { $set: { usedAt: clock.now() } },
            { session },
          );
          // Another password since it was typed: the reset took this ticket with the sessions.
          if (spent.modifiedCount !== 1) throw challengeExpired();
          const codes = await authenticators.add({ accountId, secret, step }, session);
          if (codes === undefined) throw authenticatorExists();
          await deps.storeStaff.enrolled(accountId, session);
          await endSessionsOf(db, clock, [accountId], 'recoveryCodes', session, sessionId);
          await deps.sessions.proved(sessionId, session);
          await appendAudit(deps.outbox, db, session, {
            name: 'authenticator.enrolled',
            target: { type: 'account', id: accountId },
            version: 0,
            before: null,
            after: { purpose: 'own' },
            context,
          });
          return codes;
        },
        { clock },
      );
      // The cache hears of the ended sessions, and of this one's authenticator, after the commit.
      await deps.sessions.forgetAccounts([accountId]);
      return recoveryCodes;
    },
  });
}
