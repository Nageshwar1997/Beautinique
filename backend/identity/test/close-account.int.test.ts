import { randomUUID } from 'node:crypto';

import { openSealed } from '@beautinique/backend-crypto/break-glass';
import { SEALED_RECORDS_COLLECTION, type SealedRecord } from '@beautinique/backend-crypto/mongo';
import { createOutbox, OUTBOX_COLLECTION, type Outbox } from '@beautinique/backend-events';
import { createFacadeClient, inProcessTransport } from '@beautinique/backend-server-kit';
import {
  accountErasedEvent,
  LEGAL_HOLD_DAYS,
  sellerStatusChangedEvent,
  STORE_STAFF_KEPT_DAYS,
} from '@beautinique/shared-contracts';
import { ObjectId, type Db, type Document, type MongoClient } from 'mongodb';
import { beforeEach, describe, expect, test } from 'vitest';

import { AUTHENTICATORS } from '../src/authenticators.ts';
import { closeAccount, closeAccountOn, type CloseRun } from '../src/close-account.ts';
import { CLOSED_ACCOUNTS, CLOSED_EMAIL_DAYS, CLOSED_EMAILS } from '../src/closed-accounts.ts';
import { createClosing } from '../src/closing.ts';
import { CREDENTIALS } from '../src/credentials.ts';
import { identityFacade } from '../src/facade.ts';
import {
  SELLER_GRANTS,
  STORE_GRANTS,
  STORE_LIMITS,
  type StoreGrantRecord,
} from '../src/grant-records.ts';
import { STORE_INVITES } from '../src/invite-records.ts';
import { IDENTITY_SUBSCRIPTIONS, type IdentityService } from '../src/service.ts';
import { SESSIONS } from '../src/sessions.ts';
import { integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { TEST_HOLD_KEY, TEST_OPENING_KEY } from './utils/service-options.ts';
import { DAY, HOUR, PHRASE, staffBench } from './utils/staff-bench.ts';
import { storeBench, WITH_ONE, WITHOUT, type Store } from './utils/store-bench.ts';

// Closing an account for good (TASK 08 §3.7 rule 10, D-554 rules 9 and 12 to 15; AC-PLATFORM-11): the
// laptop's command and the daily job, on a real MongoDB, and what is left of the account after it.

const runs = await integrationRuns('close-account.int.test.ts', [MONGO_PORT]);

describe.skipIf(!runs)('D-554 rules 12 to 15: closing a seller’s account', () => {
  const bench = staffBench('close_account');
  const store = storeBench(bench);
  const { clock, db, call, allow } = bench;
  const { emailOf, joined, invited, accept, password, signInByEmail } = store;
  let service: IdentityService;
  let mine: Store;
  let said: string[] = [];

  beforeEach(async () => {
    ({ service } = bench.now());
    for (const each of [CLOSED_ACCOUNTS, CLOSED_EMAILS, SEALED_RECORDS_COLLECTION]) {
      await db().collection(each).deleteMany({});
    }
    said = [];
    mine = await store.storeOf('asha');
  });

  const idOf = ({ account }: Store) => account._id.toHexString();
  const run = (typed: string | (() => Promise<string>)): CloseRun => ({
    clock,
    owner: 'close-test',
    holdKey: TEST_HOLD_KEY,
    say: (line) => {
      said.push(line);
    },
    ask: () => (typeof typed === 'string' ? Promise.resolve(typed) : typed()),
  });
  /** A session and its database are of one client: the service's own. */
  const where = (): [MongoClient, Db] => {
    const { own } = bench.now();
    return [own, own.db(bench.dbName)];
  };
  const close = (email: string, typed: Parameters<typeof run>[0] = email) =>
    closeAccountOn(...where(), { email, apply: true }, run(typed));
  const show = (email: string) =>
    closeAccountOn(...where(), { email, apply: false }, run('never asked'));
  const closingOf = (outbox?: Outbox) =>
    createClosing({
      client: where()[0],
      db: where()[1],
      clock,
      holdKey: TEST_HOLD_KEY,
      outbox:
        outbox ??
        createOutbox({ service: 'identity', subscriptions: IDENTITY_SUBSCRIPTIONS, clock }),
    });

  const count = (name: string, filter: Document = {}) =>
    db().collection(name).countDocuments(filter);
  /** Every record of the whole database that has one of these texts anywhere, by collection. */
  async function whereFound(...texts: string[]): Promise<string[]> {
    const found = new Set<string>();
    for (const { name } of await db().listCollections({}, { nameOnly: true }).toArray()) {
      for await (const record of db().collection(name).find({})) {
        const text = JSON.stringify(record);
        if (texts.some((one) => text.includes(one))) found.add(name);
      }
    }
    return [...found].toSorted();
  }
  const copies = () =>
    db().collection<SealedRecord>(SEALED_RECORDS_COLLECTION).find({}).sort({ _id: 1 }).toArray();
  const opened = ({ sealed, collection, recordId }: SealedRecord) =>
    openSealed(sealed, TEST_OPENING_KEY, { service: 'identity', collection, recordId });
  const erased = async () =>
    (
      await db()
        .collection<{ type: string; payload: string }>(OUTBOX_COLLECTION)
        .find({ type: accountErasedEvent.type })
        .sort({ _id: 1 })
        .toArray()
    ).map(({ payload }) => accountErasedEvent.schema.parse(JSON.parse(payload)));
  const emailOfAccount = (accountId: string) => {
    const bound = service.facades.find((one) => one.facade === identityFacade);
    return createFacadeClient(
      identityFacade,
      inProcessTransport(identityFacade, bound?.implementation as never),
    ).emailOf({ accountId }, { actor: undefined, requestId: 'email-1' });
  };
  const inbox = () => {
    const [events] = service.inboxes ?? [];
    if (events === undefined) throw new Error('identity has no inbox');
    return events;
  };
  const deliver = (event: unknown) =>
    inbox().receive({
      subscriber: 'identity',
      payload: JSON.stringify(event),
      attempt: 1,
      maxAttempts: 10,
    });

  describe('what it shows first', () => {
    test('the store with its people and its invites, and nothing is changed', async () => {
      await joined(mine, 'meena', { role: WITH_ONE });
      await joined(mine, 'ravi');
      await invited(mine, 'lata');
      const before = await count(OUTBOX_COLLECTION);
      await show(' Asha@Example.com ');
      expect(said.join('\n')).toContain('Seller account: asha@example.com (Test asha), since ');
      expect(said).toContainEqual(expect.stringContaining(`It owns the store ${mine.sellerId}`));
      expect(said).toContainEqual(expect.stringContaining('accounts close too: 2 people.'));
      expect(said).toContainEqual(expect.stringContaining('wait for an answer: 1;'));
      expect(said).toContain('      meena@example.com: Finance, until 2027-06-30');
      expect(said).toContain('      ravi@example.com: Catalog Manager, until 2027-06-30');
      expect(said.at(-1)).toBe(
        'Nothing was changed. To close it for good, run the same command with --apply.',
      );
      expect(await count(OUTBOX_COLLECTION)).toBe(before);
      expect(await count(STORE_GRANTS)).toBe(2);
      expect(await copies()).toEqual([]);
    });

    test('an account with no store yet, and one of a store’s people', async () => {
      await service.accounts.create({
        family: 'seller',
        emailNorm: emailOf('nita'),
        personId: new ObjectId(),
      });
      await show(emailOf('nita'));
      expect(said[0]).toMatch(/^Seller account: nita@example\.com, since \d{4}-\d{2}-\d{2}\.$/);
      expect(said[1]).toContain('It has no approved store.');
      said = [];
      await joined(mine, 'meena', { role: WITH_ONE });
      await show(emailOf('meena'));
      expect(said[1]).toBe("It is one of a store's people: Finance. The store stays as it is.");
    });
  });

  describe('D-554 rule 14: when it says no', () => {
    test('an email that is none, that nobody has, or of the staff apps alone', async () => {
      await expect(close('not an email')).rejects.toThrow();
      await expect(close(emailOf('nobody'))).rejects.toThrow(
        'No Seller account has the email nobody@example.com. Nothing was changed.',
      );
      const { emailNorm } = bench.now().owner;
      await expect(close(emailNorm)).rejects.toThrow(
        'is an account of the staff apps, which this command never closes',
      );
      expect(said).toEqual([]);
      expect(await erased()).toEqual([]);
    });

    test.each(['', 'asha', 'meena@example.com'])(
      'the email typed once more as %j: nothing is changed',
      async (typed) => {
        await joined(mine, 'meena');
        await expect(close(emailOf('asha'), typed)).rejects.toThrow(
          'That is not the same email. Nothing was changed.',
        );
        expect(await count(STORE_GRANTS)).toBe(1);
        expect(await service.accounts.byEmail(emailOf('asha'), 'seller')).toBeDefined();
        expect(await erased()).toEqual([]);
        expect(await copies()).toEqual([]);
      },
    );
  });

  describe('D-554 rule 13: a store closes with its owner', () => {
    test('AC-PLATFORM-11: nothing of its people is left but the sealed copies, and other stores stay', async () => {
      const other = await store.storeOf('zoya');
      const hers = await joined(other, 'tara', { role: WITH_ONE });
      const finance = await joined(mine, 'meena', { role: WITH_ONE });
      const catalog = await joined(mine, 'ravi');
      await signInByEmail(catalog.email);
      const { token } = await invited(mine, 'lata');
      const removed = await joined(mine, 'mohan');
      await call('DELETE', `/store/staff/${removed.accountId}`, { as: await store.as(mine) });
      await db().collection(OUTBOX_COLLECTION).deleteMany({});

      await close(emailOf('asha'));
      expect(said.at(-2)).toBe('Closed, with its store and the accounts of 3 people.');

      const gone = [finance.accountId, catalog.accountId, removed.accountId, idOf(mine)];
      // Only the ids: on the list of the closed, on the copies, and in the events that tell of them.
      expect(await whereFound(...gone)).toEqual([
        CLOSED_ACCOUNTS,
        CLOSED_EMAILS,
        OUTBOX_COLLECTION,
        SEALED_RECORDS_COLLECTION,
      ]);
      // Where the last email goes, and nowhere else but the owner's list of who may sign up.
      const emails = ['meena', 'ravi', 'mohan', 'asha'].map(emailOf);
      expect(await whereFound(...emails, 'Test meena', 'Test asha')).toEqual([
        'allowlist',
        CLOSED_EMAILS,
      ]);
      expect(await count(STORE_INVITES)).toBe(0);
      expect(await count(STORE_LIMITS, { _id: mine.sellerId })).toBe(0);
      expect((await accept(token)).status).toBe(400);

      // The people first, and the owner last: a run that stops half-way is done by the next one.
      expect((await erased()).map(({ data }) => data)).toEqual([
        ...gone.slice(0, 3).map((accountId) => ({ accountId, app: 'seller', why: 'storeClosed' })),
        { accountId: idOf(mine), app: 'seller', why: 'asked' },
      ]);
      expect(await bench.audited()).toEqual(
        gone.map((id, at): unknown =>
          expect.objectContaining({
            action: 'identity.account.closed',
            target: { type: 'account', id },
            actor: null,
            changes: [
              {
                field: 'why',
                shown: true,
                before: null,
                after: at === 3 ? 'asked' : 'storeClosed',
              },
            ],
          }),
        ),
      );

      // The other store has everything it had.
      expect(await count(STORE_GRANTS)).toBe(1);
      expect(await count(SELLER_GRANTS)).toBe(1);
      expect(await service.accounts.byEmail(hers.email, 'seller')).toBeDefined();
      expect(await service.accounts.byEmail(emailOf('zoya'), 'seller')).toBeDefined();
    });

    test('SR-097: the copies open with the private key alone, and hold no secret', async () => {
      const finance = await joined(mine, 'meena', { role: WITH_ONE });
      const [credential, authenticator] = await Promise.all(
        [CREDENTIALS, AUTHENTICATORS].map((name) =>
          db().collection<{ _id: string }>(name).findOne({ _id: finance.accountId }),
        ),
      );
      const now = clock.now();
      await close(emailOf('asha'));

      const all = await copies();
      const of = (accountId: string) =>
        all.filter((copy) => copy.accountId?.toHexString() === accountId);
      expect(of(finance.accountId).map(({ collection }) => collection)).toEqual([
        'accounts',
        'consents',
        'consents',
        STORE_GRANTS,
      ]);
      expect(of(idOf(mine)).map(({ collection }) => collection)).toEqual([
        'accounts',
        SELLER_GRANTS,
      ]);
      const [person, adult, notice, role] = of(finance.accountId).map(opened);
      expect(person).toMatchObject({ emailNorm: finance.email, name: 'Test meena' });
      expect(adult).toMatchObject({ kind: 'adult', way: 'invite' });
      expect(notice).toMatchObject({ kind: 'dataNotice', way: 'invite' });
      expect(role).toMatchObject({ role: WITH_ONE, sellerId: mine.sellerId });

      const text = JSON.stringify(all.map(opened));
      expect(credential).not.toBeNull();
      expect(authenticator).not.toBeNull();
      expect(text).not.toContain('argon2');
      expect(text).not.toContain('secret');
      for (const { sealed, keyId, eraseAt } of all) {
        expect(keyId).toBe(TEST_HOLD_KEY.id);
        expect(sealed).not.toContain('meena');
        expect(eraseAt).toEqual(new Date(now.getTime() + LEGAL_HOLD_DAYS * DAY));
      }
    });

    test('one who joins while the others are being closed is closed with them', async () => {
      const first = await joined(mine, 'meena');
      const { token } = await invited(mine, 'ravi');
      const real = createOutbox({
        service: 'identity',
        subscriptions: IDENTITY_SUBSCRIPTIONS,
        clock,
      });
      let joins: (() => Promise<unknown>) | undefined = () => accept(token);
      const outbox: Outbox = {
        ...real,
        append: async (...event) => {
          const happens = joins;
          joins = undefined;
          // Meena's account is being closed: the list of the store's people was read already.
          expect(await happens?.()).toMatchObject(happens === undefined ? {} : { status: 200 });
          return real.append(...event);
        },
      };
      const done = await closingOf(outbox).closeWithStore(mine.account, {
        system: 'laptop',
        requestId: 'close-1',
      });
      expect(done).toEqual({ closed: true, staff: 2 });
      expect(await count(STORE_GRANTS)).toBe(0);
      const whose = (await erased()).map(({ data }) => data.accountId);
      expect([whose[0], whose.length, whose[2]]).toEqual([first.accountId, 3, idOf(mine)]);
    });

    test('its email is free: the same person signs up, or is invited, as if they were new', async () => {
      const { email } = await joined(mine, 'meena');
      await close(emailOf('asha'));
      expect((await password(email)).status).toBe(401);
      const other = await store.storeOf('zoya');
      const again = await store.inviteTo(other, 'meena');
      expect(again.status, JSON.stringify(again.json)).toBe(201);
      expect(again.json['email']).toBe(email);
    });
  });

  test('one of a store’s people closes alone: the store and the others stay', async () => {
    const one = await joined(mine, 'meena');
    const two = await joined(mine, 'ravi');
    await close(one.email);
    expect(said).toContain('Closed.');
    expect(await service.accounts.byId(one.accountId)).toBeUndefined();
    expect(await service.accounts.byId(two.accountId)).toBeDefined();
    expect(await count(SELLER_GRANTS)).toBe(1);
    expect((await erased()).map(({ data }) => data.why)).toEqual(['asked']);
  });

  test('closed by another run while the email was typed: it says so, and nothing is done twice', async () => {
    await expect(
      close(emailOf('asha'), async () => {
        await close(emailOf('asha'));
        return emailOf('asha');
      }),
    ).rejects.toThrow('The account was closed by another run meanwhile.');
    expect(await erased()).toHaveLength(1);
    expect(await count(CLOSED_ACCOUNTS)).toBe(1);
  });

  test('the command makes and closes its own client', async () => {
    await closeAccount(
      { email: emailOf('asha'), apply: true },
      { where: 'development', uri: MONGO_URI, dbName: bench.dbName, holdKey: TEST_HOLD_KEY },
      run(emailOf('asha')),
    );
    expect(await service.accounts.byEmail(emailOf('asha'), 'seller')).toBeUndefined();
  });

  test('the last email still finds its way for 7 days, and no longer', async () => {
    expect(await emailOfAccount(idOf(mine))).toBe(emailOf('asha'));
    await close(emailOf('asha'));
    expect(await emailOfAccount(idOf(mine))).toBe(emailOf('asha'));
    clock.advance(CLOSED_EMAIL_DAYS * DAY);
    expect(await emailOfAccount(idOf(mine))).toBeNull();
  });

  describe('D-554 rule 9: 30 days after a role ended', () => {
    const endOf = async (accountId: string) =>
      (await db().collection<StoreGrantRecord>(STORE_GRANTS).findOne({ accountId }))?.validUntil;

    test('the account closes by itself; a role given again keeps it', async () => {
      const over = await joined(mine, 'meena');
      const back = await joined(mine, 'ravi');
      const here = await joined(mine, 'lata');
      for (const { accountId } of [over, back]) {
        await call('DELETE', `/store/staff/${accountId}`, { as: await store.as(mine) });
      }
      const closing = closingOf();
      clock.advance(STORE_STAFF_KEPT_DAYS * DAY - 1);
      expect(await closing.closeEnded('job-1')).toBe(0);
      const given = await call('POST', `/store/staff/${back.accountId}/role`, {
        as: await store.as(mine),
        body: { role: WITHOUT, lastDay: '2027-06-30' },
      });
      expect(given.status, JSON.stringify(given.json)).toBeLessThan(300);
      clock.advance(1);
      expect(await closing.closeEnded('job-2')).toBe(1);
      expect(await service.accounts.byId(over.accountId)).toBeUndefined();
      expect(await service.accounts.byId(back.accountId)).toBeDefined();
      expect(await service.accounts.byId(here.accountId)).toBeDefined();
      expect((await erased()).map(({ data, actor }) => [data, actor])).toEqual([
        [
          { accountId: over.accountId, app: 'seller', why: 'roleEnded' },
          { type: 'system', id: 'identity' },
        ],
      ]);
      expect(await closing.closeEnded('job-3')).toBe(0);
    });

    test('a role given again after the job read its list: the account stays', async () => {
      const { accountId } = await joined(mine, 'meena');
      const closed = await closingOf().close(
        new ObjectId(accountId),
        { why: 'roleEnded', system: 'identity', requestId: 'job-1' },
        () => Promise.resolve(false),
      );
      expect(closed).toBe(false);
      expect(await service.accounts.byId(accountId)).toBeDefined();
      expect(await copies()).toEqual([]);
    });

    test('the daily job of the service does it', async () => {
      const { accountId } = await joined(mine, 'meena');
      await call('DELETE', `/store/staff/${accountId}`, { as: await store.as(mine) });
      expect(await endOf(accountId)).toEqual(clock.now());
      await service.tick();
      clock.advance((STORE_STAFF_KEPT_DAYS + 1) * DAY);
      for (let hours = 0; hours < 40 && (await count(STORE_GRANTS)) > 0; hours += 1) {
        await service.tick();
        clock.advance(HOUR);
      }
      expect(await service.accounts.byId(accountId)).toBeUndefined();
    });
  });

  describe('its own news on the server', () => {
    test('a session opened at that moment goes too, and the cache forgets the account', async () => {
      const { accountId } = await joined(mine, 'meena');
      const account = await service.accounts.byId(accountId);
      if (account === undefined) throw new Error('no account');
      const session = await bench.openSession(account, 'seller');
      const [kept] = await db().collection(SESSIONS).find({ accountId }).toArray();
      const asked = { token: session.access.token, app: 'seller' as const, background: false };
      expect(await service.sessions.authenticate(asked)).toHaveProperty('actor');
      await close(emailOf('meena'));
      // As a sign-in would leave it that wrote its session at the moment of the closing.
      if (kept !== undefined) await db().collection(SESSIONS).insertOne(kept);
      const [event] = await erased();
      expect(await deliver(event)).toBe('delivered');
      expect(await count(SESSIONS, { accountId })).toBe(0);
      expect(await service.sessions.authenticate(asked)).toHaveProperty('problem');
    });

    test('an approval that comes after the closing gives nobody a store', async () => {
      const applicant = await service.accounts.create({
        family: 'seller',
        emailNorm: emailOf('nita'),
        personId: new ObjectId(),
      });
      const accountId = applicant._id.toHexString();
      const approved = () =>
        sellerStatusChangedEvent.schema.parse({
          eventId: `018f3b1c-0000-7000-8000-${randomUUID().slice(-12)}`,
          type: sellerStatusChangedEvent.type,
          version: sellerStatusChangedEvent.version,
          occurredAt: clock.now().toISOString(),
          producer: 'catalog',
          correlationId: 'req-approve',
          causationId: 'req-approve',
          actor: { type: 'account', id: 'c'.repeat(24) },
          aggregate: { type: 'seller', id: 'f'.repeat(24), version: 3 },
          data: {
            applicationId: 'f'.repeat(24),
            accountId,
            status: 'approved',
            sellerId: 'd'.repeat(24),
            sections: [],
            byAppeal: false,
          },
        });
      await allow(emailOf('nita'));
      await close(emailOf('nita'));
      expect(await deliver(approved())).toBe('delivered');
      expect(await count(SELLER_GRANTS, { accountId })).toBe(0);
    });
  });

  test('the password of nobody opens a closed account', async () => {
    const { email } = await joined(mine, 'meena');
    await close(emailOf('asha'));
    const refused = await password(email, undefined, PHRASE);
    expect(bench.refusal(refused)).toEqual([401, 'IDENTITY_SIGN_IN_FAILED']);
  });
});
