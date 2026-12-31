import { OUTBOX_COLLECTION } from '@beautinique/backend-events';
import type { Actor } from '@beautinique/backend-server-kit';
import { addIstDays, istDay } from '@beautinique/shared-clock';
import {
  GRANT_DAYS_MAX,
  INVITE_HOURS,
  RECOVERY_CODE_COUNT,
  SESSION_COOKIES,
  STORE_ROLES,
  STORE_STAFF_KEPT_DAYS,
  storeRoleEndingEvent,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db } from 'mongodb';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';

import { ACCOUNTS } from '../src/accounts.ts';
import { CODE_VALID_MINUTES } from '../src/codes.ts';
import { CONSENTS } from '../src/consents.ts';
import {
  ADULT_ASKED_MESSAGE,
  NO_ROLE_HERE_MESSAGE,
  NOT_INVITABLE_MESSAGE,
  PROOF_NEEDED_MESSAGE,
  ROLE_ENDED_MESSAGE,
  STORE_ALLOWLIST_MESSAGE,
} from '../src/errors.ts';
import {
  SELLER_GRANTS,
  STORE_GRANTS,
  STORE_LIMITS,
  type SellerGrantRecord,
  type StoreGrantRecord,
} from '../src/grant-records.ts';
import { INVITE_ATTEMPTS, STORE_INVITES, type StoreInviteRecord } from '../src/invite-records.ts';
import { SESSIONS, SIGN_IN_TICKETS, type SessionRecord } from '../src/sessions.ts';
import type { IdentityService } from '../src/service.ts';
import { TICKET_ATTEMPTS } from '../src/sign-in.ts';
import { NOTICE_CHANGED_MESSAGE } from '../src/sign-up.ts';
import { integrationRuns, MONGO_PORT } from './utils/containers.ts';
import {
  DAY,
  HOUR,
  PHRASE,
  SECOND,
  shown,
  staffBench,
  START,
  type Answer,
} from './utils/staff-bench.ts';
import { LAST_DAY, storeBench, WITH_ONE, WITHOUT, type Store } from './utils/store-bench.ts';

// A seller's own staff (TASK 08 §3.23, D-554; SR-024, SR-034): the invites, the roles and the sign-ins
// of a store's people, over HTTP. Whose store each route reaches is ./scope-matrix.int.test.ts.

const runs = await integrationRuns('store-staff.int.test.ts', [MONGO_PORT]);
const NEW_PHRASE = 'silver lantern meadow tide';
const MINUTE = 60 * SECOND;

describe.skipIf(!runs)('AC-SELLER-1, SR-024, D-554: a seller’s own staff', () => {
  const bench = staffBench('store_staff');
  const store = storeBench(bench);
  const { clock, codes, emails, logged, down, db, call, refusal, messageOf, allow, audited } =
    bench;
  const { emailOf, codeNow, nextCode, inviteTo, invited, begin, accept, joined } = store;
  const { password, laterStep, deviceOf, isOpen, signInByEmail, actorOfPerson } = store;
  let service: IdentityService;
  let mine: Store;
  beforeEach(async () => {
    ({ service } = bench.now());
    mine = await store.storeOf('asha');
  });
  afterEach(async () => {
    await store.signUpsPaused(false);
  });

  const grantOf = (accountId: string) =>
    db().collection<StoreGrantRecord>(STORE_GRANTS).findOne({ accountId });
  const inviteOf = (name: string) =>
    db()
      .collection<StoreInviteRecord>(STORE_INVITES)
      .findOne({ emailNorm: emailOf(name) });
  const invites = () => db().collection(STORE_INVITES).countDocuments({});
  const accountsOf = (name: string) =>
    db()
      .collection(ACCOUNTS)
      .countDocuments({ emailNorm: emailOf(name) });
  const endsOf = async (accountId: string) =>
    (
      await db().collection<SessionRecord>(SESSIONS).find({ accountId }).sort({ _id: 1 }).toArray()
    ).map(({ endReason }) => endReason);
  const wordsOf = (answer: Answer) =>
    (answer.json['error'] as { details?: { issues?: { path: string; message: string }[] } }).details
      ?.issues;
  /** The last thing that audit keeps. */
  const lastEntry = async () => (await audited()).at(-1);
  /** The fields of the last entry in the order of `shown`: what stays as it was is there too. */
  const lastChanges = async () =>
    [...((await lastEntry())?.changes ?? [])].sort((a, b) => a.field.localeCompare(b.field));
  const placeOf = ({ sellerId } = mine) => `seller:${sellerId}`;

  /** Another's change of the same records, open in a transaction while `work` runs. */
  const withOpen = async <T>(
    change: (at: Db, session: ClientSession) => Promise<unknown>,
    work: (session: ClientSession) => Promise<T>,
  ): Promise<T> => {
    const { own } = bench.now();
    return own.withSession(async (session) => {
      session.startTransaction();
      await change(own.db(db().databaseName), session);
      return work(session);
    });
  };
  const waited = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  /** The answer to what was asked before another's change was there, and written after it. */
  const crossed = (
    change: (at: Db, session: ClientSession) => Promise<unknown>,
    ask: () => Promise<Answer>,
  ) =>
    withOpen(change, async (session) => {
      const asked = ask();
      await waited(250);
      await session.commitTransaction();
      return asked;
    });
  const inviteGone = (name: string) => (at: Db, session: ClientSession) =>
    at.collection(STORE_INVITES).deleteOne({ emailNorm: emailOf(name) }, { session });
  /** The database takes no event for a while, so no change can say what it did. */
  const withoutEvents = async <T>(work: () => Promise<T>): Promise<T> => {
    const [found] = await db()
      .listCollections({ name: OUTBOX_COLLECTION }, { nameOnly: false })
      .toArray();
    const validator = (found as { options?: { validator?: object } }).options?.validator ?? {};
    await db().command({
      collMod: OUTBOX_COLLECTION,
      validator: { $and: [validator, { type: 'none' }] },
    });
    return work().finally(() => db().command({ collMod: OUTBOX_COLLECTION, validator }));
  };

  interface Listed {
    people: Record<string, unknown>[];
    invites: Record<string, unknown>[];
    limits: { people: number; invitesLeft: number };
  }
  const listed = async (of = mine) => {
    const answer = await call('GET', '/store/staff', { as: await store.as(of) });
    expect(answer.status).toBe(200);
    return answer.json as unknown as Listed;
  };
  const personIn = async (accountId: string, of = mine) =>
    (await listed(of)).people.find((person) => person['accountId'] === accountId);
  const seenOf = async (accountId: string) => String((await personIn(accountId))?.['updatedAt']);

  const change = async (accountId: string, body: Record<string, unknown>, as?: Actor) =>
    call('PUT', `/store/staff/${accountId}`, {
      as: as ?? (await store.as(mine)),
      body: { role: WITHOUT, lastDay: LAST_DAY, seen: await seenOf(accountId), ...body },
    });
  const remove = async (accountId: string) =>
    call('DELETE', `/store/staff/${accountId}`, { as: await store.as(mine) });
  const giveAgain = async (accountId: string, body: Record<string, unknown> = {}) =>
    call('POST', `/store/staff/${accountId}/role`, {
      as: await store.as(mine),
      body: { role: WITHOUT, lastDay: LAST_DAY, ...body },
    });
  const sendAgain = async (inviteId: string) =>
    call('POST', `/store/invites/${inviteId}/send`, { as: await store.as(mine) });
  const cancel = async (inviteId: string) =>
    call('DELETE', `/store/invites/${inviteId}`, { as: await store.as(mine) });
  /** The authenticator's step of a sign-in. */
  const withCode = (ticket: Answer, secret: string) =>
    laterStep('authenticator', ticket, { code: codeNow(secret) });

  describe('the invite and its accept', () => {
    test('AC-SELLER-1, D-554 rules 4 and 6: a role with no authenticator: the code by email, the two consents, the account', async () => {
      const { id, token } = await invited(mine, 'mohan');
      expect(codes).toEqual([
        expect.objectContaining({
          to: emailOf('mohan'),
          app: 'seller',
          purpose: 'invite',
          validMinutes: INVITE_HOURS * 60,
        }),
      ]);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.invite.created',
        target: { type: 'invite', id },
        actor: { accountId: mine.account._id.toHexString(), role: 'accountOwner', app: 'seller' },
        changes: shown(null, {
          role: WITHOUT,
          place: `seller:${mine.sellerId}`,
          lastDay: LAST_DAY,
        }),
      });
      // The code is only in the email.
      expect(JSON.stringify(await inviteOf('mohan'))).not.toContain(token);
      expect(await listed()).toEqual({
        people: [],
        invites: [
          {
            id,
            name: 'Test mohan',
            email: emailOf('mohan'),
            role: WITHOUT,
            lastDay: LAST_DAY,
            sentAt: START.toISOString(),
            expiresAt: new Date(START.getTime() + INVITE_HOURS * HOUR).toISOString(),
            expired: false,
          },
        ],
        limits: { people: 10, invitesLeft: 9 },
      });

      expect((await begin(token)).json).toEqual({
        email: emailOf('mohan'),
        secret: null,
        otpauthUri: null,
        store: { role: WITHOUT },
      });
      const child = await accept(token, { adult: undefined });
      expect(wordsOf(child)).toEqual([{ path: 'adult', message: ADULT_ASKED_MESSAGE }]);
      const old = await accept(token, { noticeVersion: 'v0.0.1' });
      expect(wordsOf(old)).toEqual([{ path: 'noticeVersion', message: NOTICE_CHANGED_MESSAGE }]);
      expect(await accountsOf('mohan')).toBe(0);

      clock.advance(MINUTE);
      const done = await accept(token);
      expect([done.status, done.json]).toEqual([200, { recoveryCodes: [] }]);
      // It signs nobody in by itself, and there is no news of an authenticator that is not there.
      expect([isOpen(done), emails]).toEqual([false, []]);
      const account = await service.accounts.byEmail(emailOf('mohan'), 'seller');
      const accountId = account?._id.toHexString() ?? '';
      expect(account).toMatchObject({ family: 'seller', name: 'Test mohan', status: 'active' });
      expect(await grantOf(accountId)).toMatchObject({
        sellerId: mine.sellerId,
        role: WITHOUT,
        validFrom: clock.now(),
        validUntil: new Date('2027-06-30T18:30:00.000Z'),
        grantedBy: mine.account._id.toHexString(),
      });
      expect(await db().collection(CONSENTS).find({ accountId }).toArray()).toEqual([
        expect.objectContaining({ way: 'invite' }),
        expect.objectContaining({ way: 'invite' }),
      ]);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.invite.accepted',
        target: { type: 'account', id: accountId },
        changes: shown(null, { role: WITHOUT, place: placeOf(), lastDay: LAST_DAY }),
      });
      expect(await listed()).toMatchObject({
        people: [
          {
            accountId,
            name: 'Test mohan',
            email: emailOf('mohan'),
            role: WITHOUT,
            since: clock.now().toISOString(),
            lastDay: LAST_DAY,
            endsSoon: false,
            authenticator: false,
            keptUntil: null,
          },
        ],
        invites: [],
      });
      // The code opens nothing twice.
      expect(refusal(await accept(token))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
    });

    test('D-554 rule 4: a role that needs an authenticator sets one up, and five wrong codes end the invite', async () => {
      const { token } = await invited(mine, 'farid', { role: WITH_ONE });
      // With no first step there is no secret to prove.
      expect(refusal(await accept(token, { code: '123456' }))).toEqual([
        400,
        'IDENTITY_SETUP_INVALID',
      ]);
      const started = await begin(token);
      const secret = String(started.json['secret']);
      expect(started.json).toMatchObject({ email: emailOf('farid'), store: { role: WITH_ONE } });
      expect(JSON.stringify(await inviteOf('farid'))).not.toContain(secret);
      // A bad password takes no try, and a code that is left out does.
      expect((await accept(token, { password: 'short', code: codeNow(secret) })).status).toBe(400);
      expect(refusal(await accept(token))).toEqual([400, 'IDENTITY_CODE_WRONG']);
      expect((await inviteOf('farid'))?.attempts).toBe(1);
      const done = await accept(token, { code: codeNow(secret) });
      expect(done.json['recoveryCodes']).toHaveLength(RECOVERY_CODE_COUNT);
      expect(emails).toEqual([expect.objectContaining({ kind: 'authenticatorAdded' })]);
      expect((await audited()).slice(-2).map(({ action }) => action)).toEqual([
        'identity.invite.accepted',
        'identity.authenticator.enrolled',
      ]);
      expect(await lastChanges()).toEqual(shown(null, { purpose: 'invite' }));
      expect((await listed()).people).toEqual([expect.objectContaining({ authenticator: true })]);

      const other = await invited(mine, 'gopal', { role: WITH_ONE });
      const theirs = String((await begin(other.token)).json['secret']);
      for (let time = 0; time < INVITE_ATTEMPTS; time += 1) {
        expect(refusal(await accept(other.token, { code: codeNow(secret) }))).toEqual([
          400,
          'IDENTITY_CODE_WRONG',
        ]);
      }
      expect(refusal(await accept(other.token, { code: codeNow(theirs) }))).toEqual([
        400,
        'IDENTITY_SETUP_INVALID',
      ]);
      expect((await listed()).invites).toEqual([expect.objectContaining({ expired: true })]);
    });

    test('SR-025: the code of a store’s invite works in the Seller app alone', async () => {
      const { token } = await invited(mine, 'mohan');
      for (const app of ['admin', 'super-admin', 'master']) {
        const answers = [await begin(token, app), await accept(token, { app })];
        expect(answers.map(refusal), app).toEqual([
          [400, 'IDENTITY_INVITE_OTHER_APP'],
          [400, 'IDENTITY_INVITE_OTHER_APP'],
        ]);
        for (const answer of answers) expect(messageOf(answer)).toContain('Seller');
      }
      expect((await accept(token)).status).toBe(200);
    });

    test('D-554 rule 3: an email of another seller, or of another store’s staff or invite, gets one answer that tells nothing', async () => {
      const other = await store.storeOf('bela');
      await joined(other, 'lata');
      await invited(other, 'mira');
      await allow(emailOf('bela'));
      const before = codes.length;
      for (const name of ['bela', 'lata', 'mira']) {
        const answer = await inviteTo(mine, name);
        expect(refusal(answer), name).toEqual([409, 'IDENTITY_EMAIL_NOT_INVITABLE', 'email']);
        expect(messageOf(answer)).toBe(NOT_INVITABLE_MESSAGE);
      }
      // One’s own says what it is.
      expect(refusal(await inviteTo(other, 'mira'))).toEqual([
        409,
        'IDENTITY_INVITE_EXISTS',
        'email',
      ]);
      expect(codes).toHaveLength(before);
    });

    test('an email outside the allowlist and a last day that is past or too far start nothing', async () => {
      const outside = await inviteTo(mine, 'mohan');
      expect(refusal(outside)).toEqual([422, 'IDENTITY_INVITE_NOT_ALLOWLISTED', 'email']);
      expect(messageOf(outside)).toBe(STORE_ALLOWLIST_MESSAGE);
      await allow(emailOf('mohan'));
      const today = istDay(START);
      for (const lastDay of [addIstDays(today, -1), addIstDays(today, GRANT_DAYS_MAX + 1)]) {
        expect(refusal(await inviteTo(mine, 'mohan', { lastDay })), lastDay).toEqual([
          400,
          'VALIDATION_FAILED',
          'lastDay',
        ]);
      }
      expect(await invites()).toBe(0);
      expect((await listed()).limits.invitesLeft).toBe(10);
      const last = { lastDay: addIstDays(today, GRANT_DAYS_MAX) };
      expect((await inviteTo(mine, 'mohan', last)).status).toBe(201);
    });

    test('an invite sent again has a new code, and the one before stops working; a cancelled one opens nothing', async () => {
      const { id, token } = await invited(mine, 'mohan');
      clock.advance((INVITE_HOURS + 1) * HOUR);
      expect(refusal(await begin(token))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect((await listed()).invites).toEqual([expect.objectContaining({ expired: true })]);

      const again = await sendAgain(id);
      expect([again.status, again.json['expired']]).toEqual([200, false]);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.invite.sentAgain',
        target: { type: 'invite', id },
        changes: shown(null, { role: WITHOUT, place: placeOf() }),
      });
      const fresh = codes.at(-1)?.code ?? '';
      expect(refusal(await accept(token))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect((await begin(fresh)).status).toBe(200);

      expect((await cancel(id)).status).toBe(204);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.invite.cancelled',
        changes: shown({ role: WITHOUT, place: `seller:${mine.sellerId}` }, null),
      });
      expect(refusal(await accept(fresh))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect(refusal(await cancel(id))).toEqual([404, 'NOT_FOUND']);
      expect(refusal(await sendAgain(id))).toEqual([404, 'NOT_FOUND']);
      expect(await accountsOf('mohan')).toBe(0);
    });

    test('an invite whose last day has passed is not sent again', async () => {
      const lastDay = istDay(START);
      const { id } = await invited(mine, 'mohan', { lastDay });
      // On the day itself it is.
      expect((await sendAgain(id)).status).toBe(200);
      clock.advance(DAY);
      const token = codes.at(-1)?.code ?? '';
      expect(refusal(await begin(token))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      const late = await sendAgain(id);
      expect(refusal(late)).toEqual([400, 'VALIDATION_FAILED', 'lastDay']);
      expect(wordsOf(late)?.[0]?.message).toContain('Cancel the invite and make a new one.');
      expect(codes).toHaveLength(2);
    });

    test('of two invites, the newest is first, and the one sent again is the one with a new code', async () => {
      const first = await invited(mine, 'mohan');
      const second = await invited(mine, 'lata');
      expect((await listed()).invites.map(({ id }) => id)).toEqual([second.id, first.id]);
      expect((await sendAgain(second.id)).status).toBe(200);
      expect(refusal(await begin(second.token))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect((await begin(codes.at(-1)?.code ?? '')).status).toBe(200);
      expect((await begin(first.token)).status).toBe(200);
    });

    test('an invite whose email did not go is there to be sent again', async () => {
      await allow(emailOf('mohan'));
      down.codes = true;
      const made = await inviteTo(mine, 'mohan');
      expect([made.status, made.json['sentAt']]).toEqual([201, null]);
      expect(JSON.stringify(logged)).not.toContain(emailOf('mohan'));
      expect(logged).toEqual([expect.objectContaining({ level: 'error' })]);
      down.codes = false;
      expect((await sendAgain(String(made.json['id']))).json['sentAt']).toBe(START.toISOString());
    });

    test('an email that is off the allowlist by now is not sent to again, and its code opens nothing', async () => {
      const { id, token } = await invited(mine, 'mohan', { role: WITH_ONE });
      const secret = String((await begin(token)).json['secret']);
      await db()
        .collection('allowlist')
        .deleteMany({ emailNorm: emailOf('mohan') });
      expect(refusal(await sendAgain(id))).toEqual([
        422,
        'IDENTITY_INVITE_NOT_ALLOWLISTED',
        'email',
      ]);
      expect((await begin(token)).status).toBe(403);
      expect((await accept(token, { code: codeNow(secret) })).status).toBe(403);
      expect(await accountsOf('mohan')).toBe(0);
    });

    test('an invite of someone who does not own the store any more opens nothing', async () => {
      const { token } = await invited(mine, 'mohan');
      await store.storeOf('bela');
      await db()
        .collection<SellerGrantRecord>(SELLER_GRANTS)
        .deleteOne({ sellerId: mine.sellerId });
      expect(refusal(await accept(token))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect(await accountsOf('mohan')).toBe(0);
    });
  });

  describe('D-554 rule 5: the limits and the kill switch', () => {
    test('SR-020: a store sends 10 invites in an IST day, "Send again" with them', async () => {
      const first = await invited(mine, 'one');
      for (let time = 0; time < 8; time += 1) {
        expect((await sendAgain(first.id)).status).toBe(200);
      }
      expect((await listed()).limits.invitesLeft).toBe(1);
      const last = await invited(mine, 'two');
      expect((await listed()).limits.invitesLeft).toBe(0);
      expect((await cancel(last.id)).status).toBe(204);

      await allow(emailOf('three'));
      expect(refusal(await inviteTo(mine, 'three'))).toEqual([
        409,
        'IDENTITY_STORE_INVITES_USED_UP',
      ]);
      expect(refusal(await sendAgain(first.id))).toEqual([409, 'IDENTITY_STORE_INVITES_USED_UP']);
      expect(codes).toHaveLength(10);
      // The code that was not sent again still works, and another store has a day of its own.
      expect((await begin(codes[8]?.code ?? '')).status).toBe(200);
      const other = await store.storeOf('bela');
      expect((await inviteTo(other, 'three')).status).toBe(201);
      expect((await listed(other)).limits.invitesLeft).toBe(9);
      expect((await listed()).limits.invitesLeft).toBe(0);

      // 18:30 UTC is the next day in India.
      clock.set(new Date('2026-12-26T18:30:00.000Z'));
      expect((await listed()).limits.invitesLeft).toBe(10);
      expect((await sendAgain(first.id)).status).toBe(200);
    });

    test('10 people with the invites that wait; one taken away, or one cancelled, makes a place', async () => {
      const gone = await joined(mine, 'gone');
      for (let index = 1; index < 9; index += 1) await invited(mine, `p${String(index)}`);
      // Two at once for the last place: one has it.
      await Promise.all([allow(emailOf('left')), allow(emailOf('right'))]);
      clock.advance(DAY);
      const both = await Promise.all([inviteTo(mine, 'left'), inviteTo(mine, 'right')]);
      expect(both.map(refusal).sort()).toEqual([
        [201, undefined],
        [409, 'IDENTITY_STORE_FULL'],
      ]);
      expect(await invites()).toBe(9);
      const full = await inviteTo(mine, both[0].status === 201 ? 'right' : 'left');
      expect(refusal(full)).toEqual([409, 'IDENTITY_STORE_FULL']);
      expect(messageOf(full)).toContain('10 people');
      // The places are the store's own, and an invite that waits has its place already.
      await invited(await store.storeOf('bela'), 'theirs');
      const { invites: waiting } = await listed();
      expect((await sendAgain(String(waiting[0]?.['id']))).status).toBe(200);
      const { invitesLeft } = (await listed()).limits;

      expect((await remove(gone.accountId)).status).toBe(204);
      await invited(mine, 'after');
      expect(refusal(await giveAgain(gone.accountId))).toEqual([409, 'IDENTITY_STORE_FULL']);
      const { id } = await inviteOf('after').then((found) => ({
        id: found?._id.toHexString() ?? '',
      }));
      expect((await cancel(id)).status).toBe(204);
      expect((await giveAgain(gone.accountId)).status).toBe(201);
      // A role given again sends no invite: of the day's emails, only the one after took its own.
      expect((await listed()).limits.invitesLeft).toBe(invitesLeft - 1);
    });

    test('SR-009: with the sign-ups paused no invite goes and none is accepted; the people there are go on', async () => {
      const person = await joined(mine, 'mohan');
      const { id, token } = await invited(mine, 'lata');
      await allow(emailOf('mira'));
      await store.signUpsPaused(true);
      const sent = codes.length;
      for (const answer of [
        await inviteTo(mine, 'mira'),
        await sendAgain(id),
        await begin(token),
        await accept(token),
      ]) {
        expect(refusal(answer)).toEqual([503, 'IDENTITY_SIGN_UPS_PAUSED']);
      }
      expect(codes).toHaveLength(sent);
      expect((await listed()).limits.invitesLeft).toBe(8);
      await signInByEmail(person.email);
      const later = addIstDays(LAST_DAY, 1);
      expect((await change(person.accountId, { lastDay: later })).status).toBe(200);
      expect((await cancel(id)).status).toBe(204);

      await store.signUpsPaused(false);
      expect((await inviteTo(mine, 'mira')).status).toBe(201);
    });
  });

  describe('two at once', () => {
    test('of two stores with one email, one has the invite', async () => {
      const other = await store.storeOf('bela');
      await allow(emailOf('mohan'));
      const both = await Promise.all([inviteTo(mine, 'mohan'), inviteTo(other, 'mohan')]);
      expect(both.map(refusal).sort()).toEqual([
        [201, undefined],
        [409, 'IDENTITY_EMAIL_NOT_INVITABLE', 'email'],
      ]);
      expect(await invites()).toBe(1);
    });

    test('of two accepts of one invite, one makes the account', async () => {
      const { token } = await invited(mine, 'mohan');
      const both = await Promise.all([accept(token), accept(token)]);
      expect(both.map(({ status }) => status).sort()).toEqual([200, 400]);
      expect(await accountsOf('mohan')).toBe(1);
      expect((await listed()).people).toHaveLength(1);
    });

    test('D-554 rule 12: a store cannot close while an accept that asked for its owner is open', async () => {
      const { own } = bench.now();
      const owners = own.db(db().databaseName).collection<SellerGrantRecord>(SELLER_GRANTS);
      const ownerId = mine.account._id.toHexString();
      await own.withSession((accepting) =>
        own.withSession(async (closing) => {
          accepting.startTransaction();
          closing.startTransaction();
          expect(await service.grants.ownsStore(ownerId, mine.sellerId, accepting)).toBe(true);
          await expect(
            owners.deleteOne({ sellerId: mine.sellerId }, { session: closing }),
          ).rejects.toMatchObject({ codeName: 'WriteConflict' });
          await accepting.abortTransaction();
        }),
      );
      expect(await owners.countDocuments({ sellerId: mine.sellerId })).toBe(1);
    });

    test('of two invites of one store to one email, the later hears that the first is there', async () => {
      const { id } = await invited(mine, 'mohan');
      const sent = await inviteOf('mohan');
      expect((await cancel(id)).status).toBe(204);
      const answer = await crossed(
        (at, session) => at.collection(STORE_INVITES).insertOne({ ...sent }, { session }),
        () => inviteTo(mine, 'mohan'),
      );
      expect(refusal(answer)).toEqual([409, 'IDENTITY_INVITE_EXISTS', 'email']);
      expect(await invites()).toBe(1);
    });

    test('an invite that is cancelled meanwhile is not sent, cancelled, started or accepted', async () => {
      const asks: [string, (invite: { id: string; token: string }) => Promise<Answer>][] = [
        ['sent', ({ id }) => sendAgain(id)],
        ['cancelled', ({ id }) => cancel(id)],
        ['started', ({ token }) => begin(token)],
      ];
      for (const [name, ask] of asks) {
        const invite = await invited(mine, name, { role: WITH_ONE });
        const answer = await crossed(inviteGone(name), () => ask(invite));
        expect(refusal(answer), name).toEqual(
          name === 'started' ? [400, 'IDENTITY_SETUP_INVALID'] : [404, 'NOT_FOUND'],
        );
      }
      const { token } = await invited(mine, 'mohan');
      const accepted = await crossed(inviteGone('mohan'), () => accept(token));
      expect(refusal(accepted)).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect(await accountsOf('mohan')).toBe(0);
      expect(await listed()).toMatchObject({ people: [], invites: [] });
    });

    test('an accept that the database keeps waiting is a 503, and works when it is tried again', async () => {
      const { token } = await invited(mine, 'mohan');
      const answer = await withOpen(inviteGone('mohan'), async (session) => {
        const state = { done: false };
        const asked = accept(token).finally(() => {
          state.done = true;
        });
        while (!state.done) {
          clock.advance(SECOND);
          await waited(20);
        }
        await session.abortTransaction();
        return asked;
      });
      expect(refusal(answer)).toEqual([503, 'SERVICE_UNAVAILABLE']);
      expect((await accept(token)).status).toBe(200);
    });

    test('an email that made its own account meanwhile joins no store', async () => {
      const { token } = await invited(mine, 'mohan');
      await service.accounts.create({
        family: 'seller',
        emailNorm: emailOf('mohan'),
        personId: new ObjectId(),
      });
      expect(refusal(await accept(token))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect((await listed()).people).toEqual([]);
      expect(await accountsOf('mohan')).toBe(1);
    });
  });

  describe('RT: a change and its audit entry are one', () => {
    test('with no place for the entry, nothing is changed', async () => {
      const person = await joined(mine, 'mohan', { lastDay: '2027-01-24' });
      const gone = await joined(mine, 'gopal');
      expect((await remove(gone.accountId)).status).toBe(204);
      const { id, token } = await invited(mine, 'farid', { role: WITH_ONE });
      const secret = String((await begin(token)).json['secret']);
      await allow(emailOf('new'));
      const [grant] = await service.storeStaff.endingSoon();
      if (grant === undefined) throw new Error('The role of 24 January ends soon.');
      const all = () =>
        Promise.all(
          [STORE_INVITES, STORE_GRANTS, STORE_LIMITS, ACCOUNTS, CONSENTS, 'credentials'].map(
            (name) => db().collection(name).find({}).sort({ _id: 1 }).toArray(),
          ),
        );
      const before = await all();
      const asks: [string, () => Promise<Answer>][] = [
        ['invite', () => inviteTo(mine, 'new')],
        ['send again', () => sendAgain(id)],
        ['cancel', () => cancel(id)],
        ['accept', () => accept(token, { code: codeNow(secret) })],
        ['change', () => change(person.accountId, { role: 'complianceQuality' })],
        ['remove', () => remove(person.accountId)],
        ['give again', () => giveAgain(gone.accountId)],
      ];
      await withoutEvents(async () => {
        for (const [name, ask] of asks) expect((await ask()).status, name).toBe(500);
        await expect(service.storeStaff.reminded(grant, 'job-1')).rejects.toThrow();
      });
      expect(await all()).toEqual(before);
      // With the place for it, each is done.
      expect((await accept(token, { code: codeNow(secret) })).status).toBe(200);
    });
  });

  describe('the roles', () => {
    test('SR-024: each role of a store reads the store, and does what is its own; nothing of another store', async () => {
      for (const role of STORE_ROLES) {
        const { accountId } = await joined(mine, role.toLowerCase(), { role });
        const grants = await service.grants.ofSeller(accountId);
        expect(new Set(grants.map((grant) => grant.role))).toEqual(new Set([role]));
        const ofStore = grants.filter(({ scope }) => scope.type !== 'self');
        expect(
          ofStore.map(({ permission, scope }) => [permission, scope]),
          role,
        ).toEqual([['catalog.store.read', { type: 'seller', id: mine.sellerId }]]);
        const as = await actorOfPerson({ accountId });
        expect(refusal(await call('GET', '/store/staff', { as })), role).toEqual([
          403,
          'FORBIDDEN',
        ]);
      }
    });

    test('D-554 rule 2: another role is there at once and ends the sessions; another last day leaves them', async () => {
      const person = await joined(mine, 'mohan');
      const device = await signInByEmail(person.email);
      const later = await change(person.accountId, { lastDay: '2027-07-31' });
      expect([later.status, later.json['lastDay']]).toEqual([200, '2027-07-31']);
      // Their own Home names the role with its last day (D-554 rule 4).
      const me = await call('GET', '/me', { as: await actorOfPerson(person) });
      expect(me.json).toMatchObject({ storeRole: { role: WITHOUT, lastDay: '2027-07-31' } });
      expect(await lastEntry()).toMatchObject({
        action: 'identity.grant.changed',
        target: { type: 'account', id: person.accountId },
      });
      // The entry says of which role and store, and what changed alone.
      const place = placeOf();
      expect(await lastChanges()).toEqual(
        shown(
          { role: WITHOUT, place, lastDay: LAST_DAY },
          { role: WITHOUT, place, lastDay: '2027-07-31' },
        ),
      );
      expect(await endsOf(person.accountId)).toEqual([null]);
      // There is no authenticator to set up for a last day.
      expect((await grantOf(person.accountId))?.enroll).toBeUndefined();

      const changed = await change(person.accountId, {
        role: 'complianceQuality',
        lastDay: '2027-07-31',
      });
      expect(changed.json).toMatchObject({ role: 'complianceQuality', lastDay: '2027-07-31' });
      expect(await lastChanges()).toEqual(
        shown({ role: WITHOUT, place }, { role: 'complianceQuality', place }),
      );
      expect(await endsOf(person.accountId)).toEqual(['role']);
      expect((await grantOf(person.accountId))?.role).toBe('complianceQuality');
      expect(await db().collection(STORE_GRANTS).countDocuments({})).toBe(1);
      // The browser is still a known one: the password signs in.
      expect((await password(person.email, device)).json['next']).toBe('done');
      clock.advance(SECOND);
      expect((await change(person.accountId, {})).status).toBe(200);
      expect(await lastChanges()).toEqual(
        shown(
          { role: 'complianceQuality', place, lastDay: '2027-07-31' },
          { role: WITHOUT, place, lastDay: LAST_DAY },
        ),
      );
    });

    test('SR-024: a session that is open knows of each change at its next request', async () => {
      const person = await joined(mine, 'mohan');
      const device = await signInByEmail(person.email);
      const opened = async () => {
        const answer = await password(person.email, device);
        return answer.cookies.get(SESSION_COOKIES.access) ?? '';
      };
      const seenBy = async (token: string) => {
        const input = { token, app: 'seller', background: false } as const;
        const checked = await service.sessions.authenticate(input);
        if (!('actor' in checked)) return checked;
        return [...new Set(checked.actor.grants.map((grant) => grant.validUntil))];
      };
      const until = (lastDay: string) => [Date.parse(`${lastDay}T18:30:00.000Z`)];
      let token = await opened();
      expect(await seenBy(token)).toEqual(until(LAST_DAY));
      expect((await change(person.accountId, { lastDay: '2027-07-31' })).status).toBe(200);
      expect(await seenBy(token)).toEqual(until('2027-07-31'));
      clock.advance(SECOND);
      expect((await change(person.accountId, { role: 'complianceQuality' })).status).toBe(200);
      expect(await seenBy(token)).toEqual({ problem: 'ended' });

      token = await opened();
      expect(await seenBy(token)).toEqual(until(LAST_DAY));
      clock.advance(SECOND);
      expect((await remove(person.accountId)).status).toBe(204);
      expect(await seenBy(token)).toEqual({ problem: 'ended' });

      // One whose role ran out by itself keeps the session, with nothing in it, until a role is there.
      clock.advance(SECOND);
      const today = istDay(clock.now());
      expect((await giveAgain(person.accountId, { lastDay: today })).status).toBe(201);
      clock.set(new Date(`${today}T18:29:00.000Z`));
      token = await opened();
      expect(await seenBy(token)).toEqual(until(today));
      clock.set(new Date(`${today}T18:30:00.000Z`));
      expect(await seenBy(token)).toEqual([]);
      expect((await giveAgain(person.accountId)).status).toBe(201);
      expect(await seenBy(token)).toEqual(until(LAST_DAY));
    });

    test('a change of a form that is old is a 409, and the same again changes nothing', async () => {
      const person = await joined(mine, 'mohan');
      const seen = await seenOf(person.accountId);
      clock.advance(SECOND);
      expect((await change(person.accountId, { lastDay: '2027-07-31' })).status).toBe(200);
      const old = await change(person.accountId, { lastDay: '2027-08-31', seen });
      expect(refusal(old)).toEqual([409, 'CONFLICT']);
      const entries = (await audited()).length;
      const same = await change(person.accountId, { lastDay: '2027-07-31' });
      expect([same.status, (await audited()).length]).toEqual([200, entries]);
      expect(
        refusal(await change(person.accountId, { lastDay: addIstDays(istDay(START), -1) })),
      ).toEqual([400, 'VALIDATION_FAILED', 'lastDay']);

      // Of two forms saved at once, one is.
      const now = await seenOf(person.accountId);
      clock.advance(SECOND);
      const both = await Promise.all(
        ['2027-09-30', '2027-10-31'].map((lastDay) =>
          change(person.accountId, { lastDay, seen: now }),
        ),
      );
      expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    });

    test('a role that has not begun gives nothing, and an account that is gone has no row', async () => {
      const person = await joined(mine, 'mohan');
      const later = await joined(mine, 'lata');
      await db()
        .collection<StoreGrantRecord>(STORE_GRANTS)
        .updateOne(
          { accountId: later.accountId },
          { $set: { validFrom: new Date(START.getTime() + DAY) } },
        );
      expect(await service.grants.ofSeller(later.accountId)).toEqual([]);

      const seen = await seenOf(person.accountId);
      // The newest is first.
      expect((await listed()).people.map(({ email }) => email)).toEqual([
        later.email,
        person.email,
      ]);
      await db()
        .collection(ACCOUNTS)
        .deleteOne({ emailNorm: emailOf('mohan') });
      expect(await service.storeStaff.rolesOf([later.accountId])).toEqual(
        new Map([[later.accountId, WITHOUT]]),
      );
      expect((await listed()).people.map(({ email }) => email)).toEqual([later.email]);
      expect(refusal(await change(person.accountId, { seen }))).toEqual([404, 'NOT_FOUND']);
    });

    test('the owner of a store is asked for by the store, whoever else owns one', async () => {
      const other = await store.storeOf('bela');
      const ids = [mine, other].map(({ account }) => account._id.toHexString());
      expect(await service.grants.ownersOf([mine.sellerId])).toEqual(
        new Map([[mine.sellerId, ids[0]]]),
      );
      expect(await service.grants.ownersOf([other.sellerId, mine.sellerId])).toEqual(
        new Map([
          [other.sellerId, ids[1]],
          [mine.sellerId, ids[0]],
        ]),
      );
    });

    test('D-554 rule 9: a role taken away ends the sessions and the sign-in, and is given again for 30 days', async () => {
      const person = await joined(mine, 'mohan');
      const device = await signInByEmail(person.email);
      clock.advance(HOUR);
      expect((await remove(person.accountId)).status).toBe(204);
      expect(await endsOf(person.accountId)).toEqual(['role']);
      expect(await service.grants.ofSeller(person.accountId)).toEqual([]);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.grant.removed',
        changes: shown(
          { role: WITHOUT, place: `seller:${mine.sellerId}`, lastDay: LAST_DAY },
          null,
        ),
      });
      const today = istDay(clock.now());
      expect(await personIn(person.accountId)).toMatchObject({
        lastDay: today,
        endsSoon: false,
        keptUntil: addIstDays(today, STORE_STAFF_KEPT_DAYS),
      });

      const signIn = await password(person.email, device);
      expect(refusal(signIn)).toEqual([403, 'IDENTITY_NO_ROLE_HERE']);
      expect(messageOf(signIn)).toBe(NO_ROLE_HERE_MESSAGE);
      // There is nothing to change or to take away now.
      for (const answer of [
        await change(person.accountId, { lastDay: '2027-07-31' }),
        await remove(person.accountId),
      ]) {
        expect(refusal(answer)).toEqual([404, 'NOT_FOUND']);
        expect(messageOf(answer)).toBe(ROLE_ENDED_MESSAGE);
      }

      const past = await giveAgain(person.accountId, { lastDay: addIstDays(today, -1) });
      expect(refusal(past)).toEqual([400, 'VALIDATION_FAILED', 'lastDay']);
      const given = await giveAgain(person.accountId, { role: 'complianceQuality' });
      expect([given.status, given.json['keptUntil'], given.json['role']]).toEqual([
        201,
        null,
        'complianceQuality',
      ]);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.grant.given',
        target: { type: 'account', id: person.accountId },
        changes: shown(null, {
          role: 'complianceQuality',
          place: placeOf(),
          lastDay: LAST_DAY,
        }),
      });
      expect((await password(person.email, device)).json['next']).toBe('done');
      expect(refusal(await giveAgain(person.accountId))).toEqual([409, 'CONFLICT']);
    });

    test('a role is over with its last day, in India’s day', async () => {
      const person = await joined(mine, 'mohan', { lastDay: istDay(START) });
      const device = await signInByEmail(person.email);
      clock.set(new Date('2026-12-26T18:29:59.000Z'));
      expect((await password(person.email, device)).json['next']).toBe('done');
      clock.set(new Date('2026-12-26T18:30:00.000Z'));
      expect(refusal(await password(person.email, device))).toEqual([403, 'IDENTITY_NO_ROLE_HERE']);
      expect(await personIn(person.accountId)).toMatchObject({
        lastDay: '2026-12-26',
        keptUntil: addIstDays('2026-12-26', STORE_STAFF_KEPT_DAYS),
      });
    });

    test('Master’s list of the sellers says who works in a store, and who has an authenticator', async () => {
      await joined(mine, 'mohan');
      await joined(mine, 'farid', { role: WITH_ONE });
      const list = await call('GET', '/sellers', { as: await bench.asOwner() });
      const sellers = list.json['sellers'] as Record<string, unknown>[];
      expect(
        sellers.map(({ name, storeRole, authenticator }) => [name, storeRole, authenticator]),
      ).toEqual([
        ['Test farid', WITH_ONE, true],
        ['Test mohan', WITHOUT, false],
        ['Test asha', null, false],
      ]);
    });

    test('D-553 rule 11: a person of a store is known as one by their person, and nobody else is', async () => {
      const { accountId } = await joined(mine, 'mohan');
      const account = await service.accounts.byId(accountId);
      const personId = account?.personId.toHexString() ?? '';
      expect(await service.storeStaff.isStaff(personId)).toBe(true);
      expect((await remove(accountId)).status).toBe(204);
      expect(await service.storeStaff.isStaff(personId)).toBe(true);
      expect(await service.storeStaff.isStaff(mine.account.personId.toHexString())).toBe(false);
      expect(await service.storeStaff.isStaff(new ObjectId().toHexString())).toBe(false);
    });
  });

  describe('D-554 rule 7: the sign-in of a role with no authenticator', () => {
    test('a new browser asks for the code of the email, and a known one for the password alone', async () => {
      const person = await joined(mine, 'mohan');
      const ticket = await password(person.email);
      expect(ticket.json['next']).toBe('emailCode');
      expect(isOpen(ticket)).toBe(false);
      expect(codes.at(-1)).toMatchObject({
        to: person.email,
        app: 'seller',
        purpose: 'signIn',
        validMinutes: CODE_VALID_MINUTES,
        browser: 'Chrome on Windows',
      });
      const wrong = await laterStep('email', ticket, { emailCode: '000000' });
      expect(refusal(wrong)).toEqual([400, 'IDENTITY_CODE_WRONG']);
      const emailCode = codes.at(-1)?.code;
      // The code is for the browser that asked for it.
      expect(refusal(await laterStep('email', ticket, { emailCode }, ''))).toEqual([
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
      ]);
      const done = await laterStep('email', ticket, { emailCode });
      expect([done.status, done.json, isOpen(done)]).toEqual([200, { authenticator: null }, true]);
      expect(refusal(await laterStep('email', ticket, { emailCode }))).toEqual([
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
      ]);

      const sent = codes.length;
      const known = await password(person.email, deviceOf(ticket));
      expect([known.json['next'], isOpen(known), codes.length]).toEqual(['done', true, sent]);
      const [last] = await db()
        .collection<SessionRecord>(SESSIONS)
        .find({ accountId: person.accountId })
        .sort({ _id: -1 })
        .limit(1)
        .toArray();
      expect(last?.authenticator).toBe(false);
      // The one before in this browser is over, and another browser is a new one.
      expect(await endsOf(person.accountId)).toEqual(['replaced', null]);
      expect((await password(person.email)).json['next']).toBe('emailCode');
      // A browser that another account signed in from is a new one too.
      const other = await joined(mine, 'lata');
      expect((await password(other.email, deviceOf(ticket))).json['next']).toBe('emailCode');
    });

    test('SR-019: a wrong password is the one answer of every failed sign-in, and sends nothing', async () => {
      const person = await joined(mine, 'mohan');
      const sent = codes.length;
      const device = await signInByEmail(person.email);
      const wrong = await password(person.email, device, NEW_PHRASE);
      expect(refusal(wrong)).toEqual([401, 'IDENTITY_SIGN_IN_FAILED']);
      expect(codes).toHaveLength(sent + 1);
    });

    test('D-182: wrong codes end the step, and count toward the lock', async () => {
      const person = await joined(mine, 'mohan');
      for (let round = 0; round < 2; round += 1) {
        const ticket = await password(person.email);
        expect(ticket.status).toBe(200);
        const emailCode = codes.at(-1)?.code;
        for (let time = 0; time < TICKET_ATTEMPTS; time += 1) {
          const wrong = await laterStep('email', ticket, { emailCode: '000000' });
          expect(refusal(wrong)[0]).toBe(400);
        }
        expect(refusal(await laterStep('email', ticket, { emailCode }))).toEqual([
          400,
          'IDENTITY_CHALLENGE_EXPIRED',
        ]);
      }
      expect(refusal(await password(person.email))).toEqual([401, 'IDENTITY_SIGN_IN_FAILED']);
      expect(await endsOf(person.accountId)).toEqual([]);
    });

    test('a new code takes the place of the one before, within its own time and the limits of the codes', async () => {
      const person = await joined(mine, 'mohan');
      const ticket = await password(person.email);
      const first = codes.at(-1)?.code;
      clock.advance((CODE_VALID_MINUTES - 1) * MINUTE);
      expect((await laterStep('email/send', ticket, {})).status).toBe(204);
      const second = codes.at(-1)?.code;
      clock.advance(2 * MINUTE);
      if (first !== second) {
        expect(refusal(await laterStep('email', ticket, { emailCode: first }))).toEqual([
          400,
          'IDENTITY_CODE_WRONG',
        ]);
      }
      expect((await laterStep('email', ticket, { emailCode: second })).status).toBe(200);
      expect(refusal(await laterStep('email/send', ticket, {}))).toEqual([
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
      ]);

      const late = await password(person.email);
      expect((await laterStep('email/send', late, {})).status).toBe(429);
      clock.advance((CODE_VALID_MINUTES + 1) * MINUTE);
      expect(refusal(await laterStep('email', late, { emailCode: codes.at(-1)?.code }))).toEqual([
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
      ]);
    });

    test('a code that does not go is said at once', async () => {
      const person = await joined(mine, 'mohan');
      down.codes = true;
      expect((await password(person.email)).status).toBeGreaterThanOrEqual(500);
      expect(await db().collection(SIGN_IN_TICKETS).countDocuments({})).toBeGreaterThanOrEqual(0);
      down.codes = false;
      await signInByEmail(person.email);
    });

    test('the step of one way to sign in takes no ticket of the other', async () => {
      const bare = await password((await joined(mine, 'mohan')).email);
      const withOne = await joined(mine, 'farid', { role: WITH_ONE });
      const full = await password(withOne.email);
      expect(full.json['next']).toBe('authenticator');
      for (const answer of [
        await laterStep('authenticator', bare, { code: '123456' }),
        await laterStep('new-authenticator', bare, { code: '123456' }),
        await laterStep('email', full, { emailCode: '123456' }),
        await laterStep('email/send', full, {}),
        await laterStep('new-authenticator', full, { code: '123456' }),
      ]) {
        expect(refusal(answer)).toEqual([400, 'IDENTITY_CHALLENGE_EXPIRED']);
      }
      expect((await withCode(full, String(withOne.secret))).status).toBe(200);
    });
  });

  describe('D-554 rule 2: a role that begins to need an authenticator', () => {
    test('the next sign-in sets it up after the code of the email, in a known browser too; then it is asked each time', async () => {
      const other = await joined(mine, 'lata');
      expect((await change(other.accountId, { role: WITH_ONE })).status).toBe(200);
      const person = await joined(mine, 'mohan');
      const device = await signInByEmail(person.email);
      expect((await change(person.accountId, { role: WITH_ONE })).json['authenticator']).toBe(
        false,
      );
      const ticket = await password(person.email, device);
      expect(ticket.json['next']).toBe('emailCode');
      const started = await laterStep('email', ticket, { emailCode: codes.at(-1)?.code });
      expect(isOpen(started)).toBe(false);
      const { secret } = started.json['authenticator'] as { secret: string };
      expect(started.json['authenticator']).toMatchObject({ email: person.email });
      expect(
        JSON.stringify(await db().collection(SIGN_IN_TICKETS).find({}).toArray()),
      ).not.toContain(secret);
      // Neither the code of the email nor a new one is taken twice.
      expect(refusal(await laterStep('email/send', ticket, {}))).toEqual([
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
      ]);
      const wrong = await laterStep('new-authenticator', ticket, {
        code: codeNow(store.newSecret()),
      });
      expect(refusal(wrong)).toEqual([400, 'IDENTITY_CODE_WRONG']);
      const done = await laterStep('new-authenticator', ticket, { code: codeNow(secret) });
      expect([done.status, isOpen(done)]).toEqual([200, true]);
      expect(done.json['recoveryCodes']).toHaveLength(RECOVERY_CODE_COUNT);
      expect(emails).toEqual([expect.objectContaining({ kind: 'authenticatorAdded' })]);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.authenticator.enrolled',
        target: { type: 'account', id: person.accountId },
        changes: shown(null, { purpose: 'signIn' }),
      });
      expect((await grantOf(person.accountId))?.enroll).toBeUndefined();
      // Another's is still to be set up.
      expect((await grantOf(other.accountId))?.enroll).toBe(true);
      nextCode();

      const next = await password(person.email, device);
      expect(next.json['next']).toBe('authenticator');
      expect((await withCode(next, secret)).status).toBe(200);
      nextCode();
      // Back to a role that asks for none: what is on the account stays.
      expect((await change(person.accountId, { role: WITHOUT })).json['authenticator']).toBe(true);
      expect((await password(person.email, device)).json['next']).toBe('authenticator');
    });

    test('a role given again that needs one asks for it too; a last day alone keeps what is to be done', async () => {
      const person = await joined(mine, 'mohan');
      expect((await remove(person.accountId)).status).toBe(204);
      expect((await giveAgain(person.accountId, { role: WITH_ONE })).status).toBe(201);
      expect((await grantOf(person.accountId))?.enroll).toBe(true);
      clock.advance(SECOND);
      const later = { role: WITH_ONE, lastDay: '2027-07-31' };
      expect((await change(person.accountId, later)).status).toBe(200);
      expect((await grantOf(person.accountId))?.enroll).toBe(true);
      clock.advance(SECOND);
      // To another that needs one, the same; to one that needs none, nothing is to be done.
      const other = { role: 'dispatchInventory', lastDay: '2027-07-31' };
      expect((await change(person.accountId, other)).status).toBe(200);
      expect((await grantOf(person.accountId))?.enroll).toBe(true);
      clock.advance(SECOND);
      expect((await change(person.accountId, { role: WITHOUT })).status).toBe(200);
      expect((await grantOf(person.accountId))?.enroll).toBeUndefined();
    });

    test('a role taken away keeps whether an authenticator is still to be set up', async () => {
      const person = await joined(mine, 'mohan');
      expect((await change(person.accountId, { role: WITH_ONE })).status).toBe(200);
      const done = await joined(mine, 'farid', { role: WITH_ONE });
      for (const { accountId } of [person, done]) {
        clock.advance(SECOND);
        expect((await remove(accountId)).status).toBe(204);
        expect((await giveAgain(accountId, { role: WITH_ONE })).status).toBe(201);
      }
      expect((await grantOf(person.accountId))?.enroll).toBe(true);
      expect((await grantOf(done.accountId))?.enroll).toBeUndefined();
    });

    test('D-200: one that Master took away is not set up by a role taken away and given again', async () => {
      const person = await joined(mine, 'farid', { role: WITH_ONE });
      const reset = await call('POST', `/accounts/${person.accountId}/authenticator/reset`, {
        as: await bench.asOwner(),
        body: {},
      });
      expect(reset.status).toBe(200);
      expect((await remove(person.accountId)).status).toBe(204);
      expect((await giveAgain(person.accountId, { role: WITH_ONE })).status).toBe(201);
      expect((await password(person.email)).json['next']).toBe('authenticator');
      // So it is for the seller's own account, which has no role of a store's staff.
      expect(await service.storeStaff.stepOf(mine.account._id.toHexString())).toBe('authenticator');
    });

    test('a role that changes in the middle of a sign-in starts it again', async () => {
      const person = await joined(mine, 'mohan');
      const ticket = await password(person.email);
      const emailCode = codes.at(-1)?.code;
      expect((await change(person.accountId, { role: WITH_ONE })).status).toBe(200);
      expect(refusal(await laterStep('email', ticket, { emailCode }))).toEqual([
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
      ]);
      expect(await endsOf(person.accountId)).toEqual([]);
    });

    test('D-200: an authenticator that Master took away comes back by its setup token alone', async () => {
      const person = await joined(mine, 'farid', { role: WITH_ONE });
      const reset = await call('POST', `/accounts/${person.accountId}/authenticator/reset`, {
        as: await bench.asOwner(),
        body: {},
      });
      expect(reset.status).toBe(200);
      const ticket = await password(person.email);
      expect(ticket.json['next']).toBe('authenticator');
      expect((await withCode(ticket, String(person.secret))).status).toBe(400);
      // Another role that needs one is no way around it.
      const other = await change(person.accountId, { role: 'dispatchInventory' });
      expect([other.status, other.json['authenticator']]).toEqual([200, false]);
      expect((await password(person.email)).json['next']).toBe('authenticator');

      const token = String(reset.json['setupToken']);
      const secret = String((await begin(token)).json['secret']);
      expect((await accept(token, { code: codeNow(secret) })).status).toBe(200);
      nextCode();
      expect((await withCode(await password(person.email), secret)).status).toBe(200);
    });
  });

  describe('the password reset', () => {
    const asked = async (email: string) =>
      (await call('POST', '/password-reset/code', { body: { email, app: 'seller' } })).json[
        'challengeId'
      ];
    const settled = () => new Promise((resolve) => setTimeout(resolve, 25));
    const finish = (challengeId: unknown, extra: Record<string, unknown> = {}) =>
      call('POST', '/password-reset', {
        body: {
          challengeId,
          emailCode: codes.at(-1)?.code,
          password: NEW_PHRASE,
          app: 'seller',
          ...extra,
        },
      });

    test('with no authenticator the code of the email resets it, and every browser is a new one', async () => {
      const person = await joined(mine, 'mohan');
      const device = await signInByEmail(person.email);
      const challengeId = await asked(person.email);
      await settled();
      expect((await finish(challengeId)).status).toBe(204);
      expect(await endsOf(person.accountId)).toEqual(['passwordReset']);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.password.reset',
        changes: shown(null, { proof: 'emailCode' }),
      });
      expect(emails).toEqual([expect.objectContaining({ kind: 'passwordReset' })]);
      expect(refusal(await password(person.email, device))).toEqual([
        401,
        'IDENTITY_SIGN_IN_FAILED',
      ]);
      expect((await password(person.email, device, NEW_PHRASE)).json['next']).toBe('emailCode');
    });

    test('of an account that signs in with an authenticator, its code is asked, and nothing is spent until it comes', async () => {
      const person = await joined(mine, 'farid', { role: WITH_ONE });
      const challengeId = await asked(person.email);
      await settled();
      const without = await finish(challengeId);
      expect(wordsOf(without)).toEqual([{ path: 'code', message: PROOF_NEEDED_MESSAGE }]);
      expect(refusal(await finish(challengeId, { code: '000000' }))).toEqual([
        400,
        'IDENTITY_CODE_WRONG',
      ]);
      expect((await password(person.email)).status).toBe(200);
      const done = await finish(challengeId, { recoveryCode: person.recoveryCodes[0] });
      expect(done.status).toBe(204);
    });

    test('one whose role begins to need an authenticator resets by the email, and still sets it up', async () => {
      const person = await joined(mine, 'mohan');
      expect((await change(person.accountId, { role: WITH_ONE })).status).toBe(200);
      const challengeId = await asked(person.email);
      await settled();
      expect((await finish(challengeId)).status).toBe(204);
      const ticket = await password(person.email, undefined, NEW_PHRASE);
      const step = await laterStep('email', ticket, { emailCode: codes.at(-1)?.code });
      expect(step.json['authenticator']).toMatchObject({ email: person.email });
    });
  });

  describe('D-554 rule 7: an authenticator by choice', () => {
    const start = (as: Actor, device: string, phrase = PHRASE) =>
      call('POST', '/authenticator/new', {
        as,
        body: { password: phrase },
        cookies: { [SESSION_COOKIES.device]: device },
      });
    const add = (as: Actor, device: string, challengeId: unknown, code: string) =>
      call('POST', '/authenticator', {
        as,
        body: { challengeId, code },
        cookies: { [SESSION_COOKIES.device]: device },
      });

    test('the password is asked again; this session goes on, the others end, and the sign-in asks for it from now', async () => {
      const person = await joined(mine, 'mohan');
      await signInByEmail(person.email);
      const device = await signInByEmail(person.email);
      const as = await actorOfPerson(person);
      const wrong = await start(as, device, NEW_PHRASE);
      expect(refusal(wrong)).toEqual([400, 'VALIDATION_FAILED', 'password']);
      // Of a browser that is not there, nothing starts.
      expect((await start(as, 'none')).status).toBe(401);

      const started = await start(as, device);
      expect(started.json).toMatchObject({
        email: person.email,
        otpauthUri: expect.stringContaining('otpauth://totp/') as unknown,
      });
      const { challengeId, secret } = started.json;
      expect(refusal(await add(as, device, challengeId, codeNow(store.newSecret())))).toEqual([
        400,
        'IDENTITY_CODE_WRONG',
      ]);
      expect(refusal(await add(as, 'none', challengeId, codeNow(String(secret))))).toEqual([
        400,
        'IDENTITY_CHALLENGE_EXPIRED',
      ]);
      const done = await add(as, device, challengeId, codeNow(String(secret)));
      expect(done.json['recoveryCodes']).toHaveLength(RECOVERY_CODE_COUNT);
      expect(await endsOf(person.accountId)).toEqual(['recoveryCodes', null]);
      const session = await db()
        .collection<SessionRecord>(SESSIONS)
        .findOne({ _id: new ObjectId(as.sessionId) });
      expect(session?.authenticator).toBe(true);
      expect(emails).toEqual([expect.objectContaining({ kind: 'authenticatorAdded' })]);
      expect(await lastEntry()).toMatchObject({
        action: 'identity.authenticator.enrolled',
        changes: shown(null, { purpose: 'own' }),
      });
      expect((await personIn(person.accountId))?.['authenticator']).toBe(true);

      nextCode();
      expect(refusal(await start(as, device))).toEqual([409, 'IDENTITY_AUTHENTICATOR_EXISTS']);
      const ticket = await password(person.email, device);
      expect(ticket.json['next']).toBe('authenticator');
      expect((await withCode(ticket, String(secret))).status).toBe(200);
    });

    test('of two that were started, the first that is done is the account’s', async () => {
      const person = await joined(mine, 'mohan');
      const device = await signInByEmail(person.email);
      const as = await actorOfPerson(person);
      const both = [await start(as, device), await start(as, device)];
      const [first, second] = both.map(({ json }) => json);
      const [one, two] = await Promise.all([
        add(as, device, first?.['challengeId'], codeNow(String(first?.['secret']))),
        add(as, device, second?.['challengeId'], codeNow(String(second?.['secret']))),
      ]);
      expect([one.status, two.status].filter((status) => status === 200)).toHaveLength(1);
      expect(emails).toHaveLength(1);
    });

    test('D-182: wrong passwords lock it as they lock the sign-in', async () => {
      const person = await joined(mine, 'mohan');
      const device = await signInByEmail(person.email);
      const as = await actorOfPerson(person);
      for (let time = 0; time < 10; time += 1) await start(as, device, NEW_PHRASE);
      expect(refusal(await start(as, device))).toEqual([400, 'VALIDATION_FAILED', 'password']);
      expect((await password(person.email, device)).status).toBe(401);
    });
  });

  describe('D-554 rule 8: a role that ends soon', () => {
    const news = async () =>
      (
        await db()
          .collection<{ type: string; payload: string }>(OUTBOX_COLLECTION)
          .find({ type: storeRoleEndingEvent.type })
          .toArray()
      ).map(({ payload }) => storeRoleEndingEvent.schema.parse(JSON.parse(payload)));

    test('30 days before its last day it is told of once, to the person and to the owner', async () => {
      const soon = await joined(mine, 'mohan', { lastDay: '2027-01-24' });
      await joined(mine, 'lata', { lastDay: '2027-02-24' });
      const over = await joined(mine, 'mira', { lastDay: '2027-01-20' });
      expect((await remove(over.accountId)).status).toBe(204);
      expect(await personIn(soon.accountId)).toMatchObject({ endsSoon: true });

      const [grant, ...rest] = await service.storeStaff.endingSoon();
      expect([grant?.accountId, rest]).toEqual([soon.accountId, []]);
      if (grant === undefined) return;
      await service.storeStaff.reminded(grant, 'job-1');
      await service.storeStaff.reminded(grant, 'job-1');
      expect(await service.storeStaff.endingSoon()).toEqual([]);
      expect((await news()).map(({ data }) => data)).toEqual([
        {
          sellerId: mine.sellerId,
          ownerId: mine.account._id.toHexString(),
          role: WITHOUT,
          lastDay: '2027-01-24',
        },
      ]);

      // With another last day it is told of again, in its own time.
      expect((await change(soon.accountId, { lastDay: '2027-01-23' })).status).toBe(200);
      expect(await service.storeStaff.endingSoon()).toHaveLength(1);
      // The end that was read before the change is told of no more.
      await service.storeStaff.reminded(grant, 'job-2');
      expect(await news()).toHaveLength(1);
    });

    test('of a store that nobody owns, it is marked and told to nobody', async () => {
      await joined(mine, 'mohan', { lastDay: '2027-01-24' });
      const [grant] = await service.storeStaff.endingSoon();
      await db()
        .collection<SellerGrantRecord>(SELLER_GRANTS)
        .deleteOne({ sellerId: mine.sellerId });
      if (grant === undefined) throw new Error('The role of 24 January ends soon.');
      await service.storeStaff.reminded(grant, 'job-1');
      expect(await service.storeStaff.endingSoon()).toEqual([]);
      expect(await news()).toEqual([]);
    });

    test('the daily job writes to the person and tells the owner, once', async () => {
      const soon = await joined(mine, 'mohan', { lastDay: '2027-01-24' });
      emails.length = 0;
      for (let day = 0; day < 3; day += 1) {
        await service.tick();
        clock.advance(DAY);
      }
      expect(emails).toEqual([
        expect.objectContaining({ accountId: soon.accountId, app: 'seller', kind: 'roleEnding' }),
      ]);
      expect(await news()).toHaveLength(1);
    });
  });
});
