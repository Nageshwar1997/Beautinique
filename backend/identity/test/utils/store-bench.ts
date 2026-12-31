import { newTotpSecret, totpCode, totpStep } from '@beautinique/backend-crypto';
import { killSwitchesFacadeOf } from '@beautinique/backend-events';
import {
  createFacadeClient,
  inProcessTransport,
  type Actor,
} from '@beautinique/backend-server-kit';
import {
  DATA_NOTICE_VERSIONS,
  identityKillSwitches,
  SESSION_COOKIES,
  type StoreRole,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { expect } from 'vitest';

import type { AccountRecord } from '../../src/accounts.ts';
import {
  ACCOUNT_OWNER_ROLE,
  SELLER_GRANTS,
  type SellerGrantRecord,
} from '../../src/grant-records.ts';
import { PHRASE, SECOND, type Answer, type staffBench } from './staff-bench.ts';

type Bench = ReturnType<typeof staffBench>;

/** An approved seller with a store: who asks about its staff. */
export interface Store {
  sellerId: string;
  account: AccountRecord;
}
/** A person of a store as their own browser knows them. */
export interface StorePerson {
  accountId: string;
  email: string;
  /** The authenticator's secret, of one who has it. */
  secret: string | null;
  recoveryCodes: string[];
}
/** What an invite says, but its email, which is made from the name. */
export interface Asked {
  role?: StoreRole;
  lastDay?: string;
}

/** A role that asks for an authenticator, and one that does not (D-554 rule 4). */
export const WITH_ONE = 'sellerFinance';
export const WITHOUT = 'catalogManager';
export const LAST_DAY = '2027-06-30';

/** The stores of a test, over the bench of the staff: their owners, their people and their sign-ins. */
export function storeBench(bench: Bench) {
  const { clock, codes, db, call, allow, actorOf } = bench;
  const emailOf = (name: string) => `${name}@example.com`;
  const codeNow = (secret: string) => totpCode(secret, totpStep(clock.now().getTime()));
  /** On to the next code of every authenticator: each works once. */
  const nextCode = () => {
    clock.advance(30 * SECOND);
  };

  async function storeOf(name: string): Promise<Store> {
    const { service } = bench.now();
    const sellerId = new ObjectId().toHexString();
    const account = await service.accounts.create({
      family: 'seller',
      emailNorm: emailOf(name),
      personId: new ObjectId(),
      name: `Test ${name}`,
    });
    const now = clock.now();
    await db().collection<SellerGrantRecord>(SELLER_GRANTS).insertOne({
      _id: new ObjectId(),
      accountId: account._id.toHexString(),
      role: ACCOUNT_OWNER_ROLE,
      sellerId,
      validFrom: now,
      createdAt: now,
    });
    return { sellerId, account };
  }

  /** The owner as they ask from their Seller app, their last code still fresh. */
  const as = async ({ account }: Pick<Store, 'account'>, extra: Partial<Actor> = {}) =>
    actorOf(account, {
      app: 'seller',
      grants: await bench.now().service.grants.ofSeller(account._id.toHexString()),
      ...extra,
    });

  const inviteTo = async (store: Store, name: string, { role, lastDay }: Asked = {}) =>
    call('POST', '/store/invites', {
      as: await as(store),
      body: {
        name: `Test ${name}`,
        email: emailOf(name),
        role: role ?? WITHOUT,
        lastDay: lastDay ?? LAST_DAY,
      },
    });
  /** An invite that is sent: its id, and the code of its email. */
  async function invited(store: Store, name: string, asked: Asked = {}) {
    await allow(emailOf(name));
    const made = await inviteTo(store, name, asked);
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    return { id: String(made.json['id']), token: codes.at(-1)?.code ?? '' };
  }

  const begin = (token: string, app = 'seller') =>
    call('POST', '/setup/authenticator', { body: { token, app } });
  const accept = (token: string, extra: Record<string, unknown> = {}) =>
    call('POST', '/setup/finish', {
      body: {
        token,
        password: PHRASE,
        app: 'seller',
        adult: true,
        noticeVersion: DATA_NOTICE_VERSIONS.seller,
        ...extra,
      },
    });

  /** A person who accepted their invite: the account, with its authenticator if the role asks for one. */
  async function joined(store: Store, name: string, asked: Asked = {}): Promise<StorePerson> {
    const { token } = await invited(store, name, asked);
    const started = await begin(token);
    expect(started.status, JSON.stringify(started.json)).toBe(200);
    const secret = started.json['secret'] as string | null;
    const done = await accept(token, secret === null ? {} : { code: codeNow(secret) });
    expect(done.status, JSON.stringify(done.json)).toBe(200);
    if (secret !== null) nextCode();
    const account = await bench.now().service.accounts.byEmail(emailOf(name), 'seller');
    return {
      accountId: account?._id.toHexString() ?? '',
      email: emailOf(name),
      secret,
      recoveryCodes: done.json['recoveryCodes'] as string[],
    };
  }

  /** The cookies of a browser that signed in before, or the device's alone. */
  const cookiesOf = (device: string | undefined) =>
    device === undefined ? {} : { cookies: { [SESSION_COOKIES.device]: device } };
  const deviceOf = (answer: Answer) => answer.cookies.get(SESSION_COOKIES.device) ?? '';
  const isOpen = (answer: Answer) => answer.cookies.has(SESSION_COOKIES.access);

  /** The password's step in a browser: a new one without its device. */
  const password = (email: string, device?: string, phrase = PHRASE) =>
    call('POST', '/sign-in', {
      body: { email, password: phrase, app: 'seller' },
      ...cookiesOf(device),
    });
  const laterStep = (path: string, ticket: Answer, body: object, device = deviceOf(ticket)) =>
    call('POST', `/sign-in/${path}`, {
      body: { challengeId: ticket.json['challengeId'], app: 'seller', ...body },
      ...cookiesOf(device),
    });

  /** A whole sign-in with no authenticator, in a new browser: its device, which is known from now. */
  async function signInByEmail(email: string, phrase = PHRASE): Promise<string> {
    const ticket = await password(email, undefined, phrase);
    expect(ticket.json['next']).toBe('emailCode');
    const done = await laterStep('email', ticket, { emailCode: codes.at(-1)?.code });
    expect(done.status, JSON.stringify(done.json)).toBe(200);
    expect(isOpen(done)).toBe(true);
    return deviceOf(ticket);
  }

  /** A signed-in person of a store, with the session that the sign-in made last. */
  async function actorOfPerson({ accountId }: Pick<StorePerson, 'accountId'>): Promise<Actor> {
    const { service } = bench.now();
    const account = await service.accounts.byId(accountId);
    if (account === undefined) throw new Error(`There is no account ${accountId}.`);
    const [last] = await db()
      .collection('sessions')
      .find({ accountId, endedAt: null })
      .sort({ _id: -1 })
      .limit(1)
      .toArray();
    return as(
      { account },
      {
        sessionId: String(last?._id ?? new ObjectId()),
        authenticator: false,
        stepUpUntil: 0,
      },
    );
  }

  const signUpsPaused = (on: boolean) => {
    const facade = killSwitchesFacadeOf('identity');
    const bound = bench.now().service.facades.find((one) => one.facade === facade);
    return createFacadeClient(
      facade,
      inProcessTransport(facade, bound?.implementation as never),
    ).setKillSwitch(
      {
        key: identityKillSwitches.signUps.key,
        on,
        actor: {
          accountId: 'a'.repeat(24),
          personId: 'b'.repeat(24),
          role: 'master',
          app: 'master',
          sessionId: 'c'.repeat(24),
        },
        requestId: 'switch-1',
        ip: null,
        browser: null,
      },
      { actor: undefined, requestId: 'switch-1' },
    );
  };

  return {
    emailOf,
    codeNow,
    nextCode,
    newSecret: newTotpSecret,
    storeOf,
    as,
    inviteTo,
    invited,
    begin,
    accept,
    joined,
    password,
    laterStep,
    deviceOf,
    isOpen,
    signInByEmail,
    actorOfPerson,
    signUpsPaused,
  };
}
