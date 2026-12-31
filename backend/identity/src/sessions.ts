import { hashToken, randomToken } from '@beautinique/backend-crypto';
import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import type { Actor, Grant } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { APPS, type App } from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db } from 'mongodb';

import { ACCOUNT_FAMILIES, type AccountFamily } from './accounts.ts';
import { noSessionCache, type SessionCache } from './session-cache.ts';
import type { SignedToken, TokenSigner } from './tokens.ts';

export const SESSIONS = 'sessions';
/** The sign-ins that wait for the authenticator (`sign-in.ts`): they go when the sessions end. */
export const SIGN_IN_TICKETS = 'sign_in_tickets';

/**
 * A refresh token's secret: 32 random bytes; the token is `<sessionId>.<secret>.<seal>` (§10.7
 * rule 1).
 */
export const REFRESH_SECRET_BYTES = 32;
/**
 * The token just turned, sent again this soon from the same device and network, gets the same next
 * token again (SR-028): longer than an app waits for any answer (15 s), so once a new token is
 * given instead, no late answer that carries the old next one can still land and undo it.
 */
export const REFRESH_GRACE_MS = 60_000;
/** The salt of a next token: a new one at every turn. */
export const REFRESH_SALT_BYTES = 16;
/** How often a refresh reads the session again when another one changed it at the same moment. */
export const REFRESH_ROUNDS = 3;
/** "The last act" is written at most once a minute (D-489 rule 2). */
export const ACTIVITY_WRITE_MS = 60_000;
/**
 * Ends the sign-ins of these accounts, or of `all`, that are between their two steps, in the
 * transaction of a change that ends sessions: the password was right before the change, and the
 * second step would open a session after it. The second step takes its ticket and opens its session
 * in one transaction too (`sign-in.ts`), and both write the ticket: so of the two, one waits for
 * the other, and either the ticket is gone or the change finds the new session.
 */
export async function endSignInsOf(
  db: Db,
  accountIds: readonly string[] | 'all',
  session: ClientSession,
): Promise<void> {
  const whose = accountIds === 'all' ? {} : { accountId: { $in: [...accountIds] } };
  await db.collection(SIGN_IN_TICKETS).deleteMany(whose, { session });
}

/**
 * Ends every live session of the accounts, for a reason, in the transaction of the change that ends
 * them (a reset's, D-491; a removal's from the allowlist), and their sign-ins under way: the cache
 * hears of it after the commit (`Sessions.forgetAccounts`). `keepSessionId` is the one session that
 * stays: the one that asked for the change.
 */
export async function endSessionsOf(
  db: Db,
  clock: Clock,
  accountIds: readonly string[],
  reason: EndReason,
  session: ClientSession,
  keepSessionId?: string,
): Promise<void> {
  if (accountIds.length === 0) return;
  const accountId = { $in: [...accountIds] };
  const kept =
    keepSessionId === undefined
      ? {}
      : { _id: { $ne: ObjectId.createFromHexString(keepSessionId) } };
  await endSignInsOf(db, accountIds, session);
  await db
    .collection<SessionRecord>(SESSIONS)
    .updateMany(
      { accountId, endedAt: null, ...kept },
      { $set: { endedAt: clock.now(), endReason: reason } },
      { session },
    );
}

/** A fresh authenticator code counts for 5 minutes (D-185, D-491). */
export const STEP_UP_MS = 5 * 60_000;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** How long a session lasts with no act of its user, and at most. */
export interface Lifetime {
  idleMs: number;
  maxMs: number;
}

/** The lives of the sessions, by the family of the account (D-180, D-181, D-183; D-489 rule 4). */
export const SESSION_LIFETIMES: Readonly<Record<AccountFamily, Lifetime>> = Object.freeze({
  customer: { idleMs: 30 * DAY_MS, maxMs: 90 * DAY_MS },
  seller: { idleMs: 7 * DAY_MS, maxMs: 30 * DAY_MS },
  partner: { idleMs: 14 * DAY_MS, maxMs: 14 * DAY_MS },
  creator: { idleMs: 30 * DAY_MS, maxMs: 90 * DAY_MS },
  staff: { idleMs: 30 * MINUTE_MS, maxMs: 12 * HOUR_MS },
});

export const END_REASONS = [
  'signOut',
  'expired',
  'idle',
  'reused',
  'allowlist',
  'passwordReset',
  'authenticatorReset',
  // Its account has new recovery codes, made in another of its sessions (SR-022).
  'recoveryCodes',
  'endAll',
  // Signed out from another device's "My devices" (D-535 rule 3).
  'otherDevice',
  // The same browser signed in again: its cookies are the new session's (D-535 rule 2).
  'replaced',
  // The account's last role was taken away (D-545): no app is open to it.
  'role',
] as const;
export type EndReason = (typeof END_REASONS)[number];

export interface RefreshState {
  /** SHA-256 of the refresh token's secret now. */
  current: string;
  /** SHA-256 of the one before: a late or lost answer's (SR-028). */
  previous: string | null;
  /** With the one before, makes the one now again (`null` while the first is the one now). */
  salt: string | null;
  /** SHA-256 of the last next token whose answer was lost: a copy, if it ever comes back. */
  orphan: string | null;
  /** The last turn, or the last time the one now went out again: the window counts from here. */
  rotatedAt: Date;
  /** The device and the network that the last turn came from. */
  rotatedDevice: string;
  rotatedNetwork: string;
}

export interface SessionRecord {
  _id: ObjectId;
  accountId: string;
  personId: string;
  family: AccountFamily;
  app: App;
  deviceId: string;
  /** The browser and system in a few words, never the User-Agent (D-535); none on an older record. */
  browser?: string;
  /** The account signed in with its authenticator (ST-4). */
  authenticator: boolean;
  /** Until when the last authenticator code counts as fresh (D-185, ST-4). */
  stepUpUntil: Date | null;
  createdAt: Date;
  lastActiveAt: Date;
  /** The end with no more acts, or the session's last moment, whichever is first. */
  expiresAt: Date;
  /** The session's last moment: the record goes with it. */
  maxUntil: Date;
  refresh: RefreshState;
  endedAt: Date | null;
  endReason: EndReason | null;
}

/** The sessions (SR-028, SR-029): the truth of which is alive; the record goes at its last moment. */
export const sessionsCollection = defineCollection({
  name: SESSIONS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: [
      'accountId',
      'personId',
      'family',
      'app',
      'deviceId',
      'authenticator',
      'stepUpUntil',
      'createdAt',
      'lastActiveAt',
      'expiresAt',
      'maxUntil',
      'refresh',
      'endedAt',
      'endReason',
    ],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      personId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      family: { enum: [...ACCOUNT_FAMILIES] },
      app: { enum: [...APPS] },
      deviceId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      browser: { bsonType: 'string', maxLength: 64 },
      authenticator: { bsonType: 'bool' },
      stepUpUntil: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
      lastActiveAt: { bsonType: 'date' },
      expiresAt: { bsonType: 'date' },
      maxUntil: { bsonType: 'date' },
      refresh: {
        bsonType: 'object',
        required: [
          'current',
          'previous',
          'salt',
          'orphan',
          'rotatedAt',
          'rotatedDevice',
          'rotatedNetwork',
        ],
        properties: {
          current: { bsonType: 'string' },
          previous: { bsonType: ['string', 'null'] },
          salt: { bsonType: ['string', 'null'] },
          orphan: { bsonType: ['string', 'null'] },
          rotatedAt: { bsonType: 'date' },
          rotatedDevice: { bsonType: 'string' },
          rotatedNetwork: { bsonType: 'string' },
        },
      },
      endedAt: { bsonType: ['date', 'null'] },
      endReason: { enum: [...END_REASONS, null] },
    },
  },
  indexes: [
    { name: 'accountId_1', key: { accountId: 1 } },
    // The older sessions of a browser that signs in again (D-535 rule 2).
    { name: 'deviceId_1', key: { deviceId: 1 } },
    { name: 'maxUntil_ttl', key: { maxUntil: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'maxUntil_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db.collection(SESSIONS).deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** Who a session is opened for. */
export interface SessionOwner {
  accountId: string;
  personId: string;
  family: AccountFamily;
}

export interface OpenSession {
  owner: SessionOwner;
  app: App;
  deviceId: string;
  /** The browser in a few words, for "My devices" (`browserOf`). */
  browser: string;
  /** The IP's network (an IPv4 address or an IPv6 /64): the lost answer's. */
  network: string;
  authenticator: boolean;
}

/** A session's tokens, for its cookies. */
export interface SessionTokens {
  sessionId: string;
  access: SignedToken;
  refresh: SignedToken;
}

export type RefreshResult =
  | ({ kind: 'renewed' } & SessionTokens)
  | { kind: 'refused' }
  /** Its own browser's session, signed out from another device's "My devices" (D-535 rule 3). */
  | { kind: 'endedElsewhere' }
  | { kind: 'reused'; session: SessionRecord };

export type AuthResult = { actor: Actor } | { problem: 'invalid' | 'ended' };

/** A live session's times, as the signed-in account's own session route gives them (D-498). */
export interface SessionTimes {
  stepUpUntil: Date | null;
  /** The end with no more acts, or the session's last moment, whichever is first. */
  expiresAt: Date;
  /** The session's last moment. */
  maxUntil: Date;
}

export interface AuthRequest {
  token: string;
  app: App;
  /** A call that is not the user's own act (SR-094): it does not count as an act. */
  background: boolean;
}

/** The grants of an account now: roles join in ST-4 (Master's) and ST-5; some come with its family. */
export type GrantSource = (accountId: string, family: AccountFamily) => Promise<readonly Grant[]>;

/**
 * The secret that follows a refresh token's secret, with a salt: a keyed hash (the `blind`
 * keyring), so the same next token can go out again with none of it stored, and no one without
 * the key can make it.
 */
export type NextSecret = (sessionId: string, secret: string, salt: string) => string;

/**
 * The last part of a refresh token: a keyed hash of its secret and its session, which only this
 * service can make. So a token that is no longer in turn is still known as one that was given for
 * this session, with none of them stored; a session's id is no secret, and alone ends nothing.
 */
export interface RefreshSeal {
  of(sessionId: string, secret: string): string;
  isGood(sessionId: string, secret: string, seal: string): boolean;
}

export interface Sessions {
  /** A new session; an older live one of the same browser ends, for its cookies are gone (D-535). */
  open(request: OpenSession): Promise<SessionTokens>;
  /**
   * The new session alone, in a transaction the caller runs (the sign-in's second step). Once it
   * has committed, the caller ends the older ones of the browser (`endReplaced`).
   */
  openWithin(session: ClientSession, request: OpenSession): Promise<SessionTokens>;
  /** Ends the live sessions of a browser that are older than the one just opened there (D-535). */
  endReplaced(deviceId: string, sessionId: string): Promise<void>;
  /**
   * The next tokens of a session (SR-028). Its own browser's token now turns into the next one; the
   * one before it is a second tab or a lost answer. Any other token that was given for the session,
   * or one of these two from another device, is a copy: the session ends, and one request alone is
   * told `reused`. A token that was never given changes nothing.
   */
  refresh(token: string, deviceId: string | undefined, network: string): Promise<RefreshResult>;
  /**
   * Ends the session of a refresh token that is its own (the current or the last): its id, or
   * `undefined` if none.
   */
  signOut(token: string): Promise<string | undefined>;
  /** Which of these sessions have not ended and are not past their end (SR-074). */
  liveOf(sessionIds: readonly string[]): Promise<string[]>;
  end(sessionId: string, reason: EndReason): Promise<void>;
  /**
   * Every session of these accounts changed in a transaction that has committed (a reset ends them
   * all, D-491): the cache no longer gives their actors (D-492).
   */
  forgetAccounts(accountIds: readonly string[]): Promise<void>;
  /** The same for these sessions only: one signed out from "My devices" (D-535). */
  forgetSessions(sessionIds: readonly string[]): Promise<void>;
  authenticate(request: AuthRequest): Promise<AuthResult>;
  /**
   * A fresh authenticator code for a live session: its step-up lasts `STEP_UP_MS` from now. The
   * end of it, or `undefined` when the session has ended.
   */
  stepUp(sessionId: string): Promise<Date | undefined>;
  /**
   * The session's account has an authenticator from now, which its person just proved, in the
   * transaction that adds it (D-554 rule 7).
   */
  proved(sessionId: string, session: ClientSession): Promise<void>;
  /** The times of a session that has not ended and is not past its end; `undefined` otherwise. */
  timesOf(sessionId: string): Promise<SessionTimes | undefined>;
}

export interface SessionsOptions {
  db: Db;
  clock: Clock;
  signer: TokenSigner;
  grants: GrantSource;
  nextSecret: NextSecret;
  seal: RefreshSeal;
  /** The fast cache of the checked sessions (D-492); none when not given. */
  cache?: SessionCache;
}

// A token from before the seals has none: in turn it works as any, and the next one has its seal.
const REFRESH_TOKEN = /^([a-f0-9]{24})\.([A-Za-z0-9_-]{43})(?:\.([A-Za-z0-9._-]{1,128}))?$/;

interface RefreshParts {
  sessionId: ObjectId;
  secret: string;
  hash: string;
  seal: string | undefined;
}

// A refresh token's parts, or undefined for anything that is not one.
function partsOf(token: string): RefreshParts | undefined {
  const match = REFRESH_TOKEN.exec(token);
  if (match === null) return undefined;
  const [, id, secret, seal] = match as unknown as [string, string, string, string | undefined];
  return { sessionId: new ObjectId(id), secret, hash: hashToken(secret), seal };
}

const secondsUntil = (end: Date, now: Date) =>
  Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 1_000));

/**
 * The sessions (TASK 08 §3.10, D-489): opened by the sign-in's last step (ST-4), kept by a refresh
 * token that turns at every use, and checked on every signed-in request (Q-414): from the cache when
 * it has the same token's actor, written in the last minute and under the same marks, and from this
 * database otherwise (D-492). Every change of a session writes its mark after the change.
 */
export function createSessions({
  db,
  clock,
  signer,
  grants,
  nextSecret,
  seal,
  cache = noSessionCache,
}: SessionsOptions): Sessions {
  const sessions = db.collection<SessionRecord>(SESSIONS);

  const refreshTokenOf = (
    sessionId: string,
    secret: string,
    maxUntil: Date,
    now: Date,
  ): SignedToken => ({
    token: `${sessionId}.${secret}.${seal.of(sessionId, secret)}`,
    maxAgeSeconds: secondsUntil(maxUntil, now),
  });

  const newRefresh = (sessionId: string, maxUntil: Date, now: Date) => {
    const secret = randomToken(REFRESH_SECRET_BYTES);
    return { hash: hashToken(secret), token: refreshTokenOf(sessionId, secret, maxUntil, now) };
  };

  const tokensOf = (session: SessionRecord, refresh: SignedToken): SessionTokens => {
    const sessionId = session._id.toHexString();
    return {
      sessionId,
      access: signer.sign({ accountId: session.accountId, sessionId, app: session.app }),
      refresh,
    };
  };

  // Whether this call ended it: `false` when it had ended already.
  const end = async (_id: ObjectId, reason: EndReason): Promise<boolean> => {
    const ended = await sessions.updateOne(
      { _id, endedAt: null },
      { $set: { endedAt: clock.now(), endReason: reason } },
    );
    await cache.forgetSessions([_id.toHexString()]);
    return ended.modifiedCount === 1;
  };

  // A session past its time ends now; this says why, or undefined while it lives.
  const overOf = (session: SessionRecord, now: Date): EndReason | undefined => {
    if (now < session.expiresAt) return undefined;
    return now < session.maxUntil ? 'idle' : 'expired';
  };

  // The token that follows the one sent, the session's now or the one before it: the same again for
  // a late answer, else a new one. A turn holds only while the session is as it was read: of two at
  // once, one wins.
  async function step(
    session: SessionRecord,
    sent: { secret: string; hash: string },
    deviceId: string,
    network: string,
  ): Promise<SignedToken | undefined> {
    const now = clock.now();
    const { refresh } = session;
    const sessionId = session._id.toHexString();
    const tokenOf = (secret: string) => refreshTokenOf(sessionId, secret, session.maxUntil, now);
    const same = { _id: session._id, endedAt: null, 'refresh.current': refresh.current };
    const turn = async (set: Record<string, unknown>, secret: string) => {
      const done = await sessions.updateOne(
        { ...same, 'refresh.rotatedAt': refresh.rotatedAt },
        { $set: set },
      );
      return done.matchedCount === 1 ? tokenOf(secret) : undefined;
    };
    // The last turn was made a moment ago for this very browser, where it is now.
    const justTurned =
      now.getTime() - refresh.rotatedAt.getTime() <= REFRESH_GRACE_MS &&
      refresh.rotatedDevice === deviceId &&
      refresh.rotatedNetwork === network;
    const turnedHere = {
      'refresh.rotatedAt': now,
      'refresh.rotatedDevice': deviceId,
      'refresh.rotatedNetwork': network,
    };

    if (sent.hash === refresh.current) {
      // Another tab has turned it already, and this one has the new token: it stays for the whole
      // window. So no request of a tab, however late, is ever two turns behind, as a copy is.
      if (refresh.previous !== null && justTurned) return tokenOf(sent.secret);
      // The token now turns; the one it turns into can go out again, made from it.
      const salt = randomToken(REFRESH_SALT_BYTES);
      const secret = nextSecret(sessionId, sent.secret, salt);
      return turn(
        {
          'refresh.current': hashToken(secret),
          'refresh.previous': sent.hash,
          'refresh.salt': salt,
          ...turnedHere,
        },
        secret,
      );
    }
    // The token just turned, sent again. Soon, from the same device and network: a second tab, or
    // an answer that never came or comes late. The same next token goes again, so every tab and
    // every late answer end with one token; the window counts from this answer too.
    if (refresh.salt !== null && justTurned) {
      const secret = nextSecret(sessionId, sent.secret, refresh.salt);
      if (hashToken(secret) === refresh.current) {
        // Held only by the token, not by the time: many tabs at once all move it, and none loses.
        const done = await sessions.updateOne(same, { $max: { 'refresh.rotatedAt': now } });
        return done.matchedCount === 1 ? tokenOf(secret) : undefined;
      }
    }
    // Later, or from another network: the answer that carried the next token never came or never
    // stayed (a phone froze, the network fell), so that token was never used. A new one follows,
    // and the one never used is a copy if it ever comes back.
    const salt = randomToken(REFRESH_SALT_BYTES);
    const secret = nextSecret(sessionId, sent.secret, salt);
    return turn(
      {
        'refresh.current': hashToken(secret),
        'refresh.salt': salt,
        'refresh.orphan': refresh.current,
        ...turnedHere,
      },
      secret,
    );
  }

  // A browser's cookies hold one session, so a new one there leaves the older with no way in: it
  // ends, and "My devices" shows a browser once. Only the older ones: of two sign-ins at the same
  // moment, neither ends the other's newer session.
  const endReplaced = async (deviceId: string, sessionId: string): Promise<void> => {
    const older = { deviceId, endedAt: null, _id: { $lt: new ObjectId(sessionId) } };
    const replaced = await sessions.find(older, { projection: { _id: 1 }, ...timeOf() }).toArray();
    if (replaced.length === 0) return;
    const ids = replaced.map((session) => session._id);
    await sessions.updateMany(
      { _id: { $in: ids }, endedAt: null },
      { $set: { endedAt: clock.now(), endReason: 'replaced' } },
    );
    await cache.forgetSessions(ids.map((id) => id.toHexString()));
  };

  const insert = async (
    { owner, app, deviceId, browser, network, authenticator }: OpenSession,
    session?: ClientSession,
  ): Promise<SessionTokens> => {
    const now = clock.now();
    const life = SESSION_LIFETIMES[owner.family];
    const _id = new ObjectId();
    const maxUntil = new Date(now.getTime() + life.maxMs);
    const refresh = newRefresh(_id.toHexString(), maxUntil, now);
    const record: SessionRecord = {
      _id,
      accountId: owner.accountId,
      personId: owner.personId,
      family: owner.family,
      app,
      deviceId,
      browser,
      authenticator,
      stepUpUntil: null,
      createdAt: now,
      lastActiveAt: now,
      expiresAt: new Date(Math.min(now.getTime() + life.idleMs, maxUntil.getTime())),
      maxUntil,
      refresh: {
        current: refresh.hash,
        previous: null,
        salt: null,
        orphan: null,
        rotatedAt: now,
        rotatedDevice: deviceId,
        rotatedNetwork: network,
      },
      endedAt: null,
      endReason: null,
    };
    await sessions.insertOne(record, session === undefined ? {} : { session });
    return tokensOf(record, refresh.token);
  };

  const api: Sessions = {
    async open(request) {
      const tokens = await insert(request);
      await endReplaced(request.deviceId, tokens.sessionId);
      return tokens;
    },

    openWithin: (session, request) => insert(request, session),

    endReplaced,

    async refresh(token, deviceId, network) {
      const parts = partsOf(token);
      if (parts === undefined) return { kind: 'refused' };
      const sessionId = parts.sessionId.toHexString();
      // Again only when a refresh that ran at the same moment changed the session first.
      for (let round = 0; round < REFRESH_ROUNDS; round += 1) {
        const session = await sessions.findOne({ _id: parts.sessionId }, timeOf());
        if (session === null) return { kind: 'refused' };
        const { current, previous, orphan } = session.refresh;
        const own = parts.hash === current || parts.hash === previous;
        const here = deviceId === session.deviceId;
        if (session.endedAt !== null) {
          // Only the browser that held the session is told that another device ended it.
          return own && here && session.endReason === 'otherDevice'
            ? { kind: 'endedElsewhere' }
            : { kind: 'refused' };
        }
        // Never given for this session: nothing changes, or anyone who knows its id could end it.
        const given =
          own ||
          parts.hash === orphan ||
          (parts.seal !== undefined && seal.isGood(sessionId, parts.secret, parts.seal));
        if (!given) return { kind: 'refused' };
        const over = overOf(session, clock.now());
        if (over !== undefined) {
          await end(session._id, over);
          return { kind: 'refused' };
        }
        // Given once and no longer in turn, or in turn but from another device: someone has a copy
        // (SR-028). Of many such at once, only the one that ended the session tells of it.
        if (!own || !here) {
          return (await end(session._id, 'reused'))
            ? { kind: 'reused', session }
            : { kind: 'refused' };
        }
        const refresh = await step(session, parts, deviceId, network);
        if (refresh !== undefined) return { kind: 'renewed', ...tokensOf(session, refresh) };
      }
      return { kind: 'refused' };
    },

    async signOut(token) {
      const parts = partsOf(token);
      if (parts === undefined) return undefined;
      const ended = await sessions.updateOne(
        {
          _id: parts.sessionId,
          endedAt: null,
          $or: [{ 'refresh.current': parts.hash }, { 'refresh.previous': parts.hash }],
        },
        { $set: { endedAt: clock.now(), endReason: 'signOut' } },
      );
      if (ended.modifiedCount !== 1) return undefined;
      const sessionId = parts.sessionId.toHexString();
      await cache.forgetSessions([sessionId]);
      return sessionId;
    },

    async liveOf(sessionIds) {
      if (sessionIds.length === 0) return [];
      const live = await sessions
        .find(
          {
            _id: { $in: sessionIds.map((id) => new ObjectId(id)) },
            endedAt: null,
            expiresAt: { $gt: clock.now() },
          },
          { projection: { _id: 1 }, ...timeOf() },
        )
        .toArray();
      return live.map((session) => session._id.toHexString());
    },

    async end(sessionId, reason) {
      if (!ObjectId.isValid(sessionId) || sessionId.length !== 24) return;
      await end(new ObjectId(sessionId), reason);
    },

    forgetAccounts: (accountIds) => cache.forgetAccounts(accountIds),

    forgetSessions: (sessionIds) => cache.forgetSessions(sessionIds),

    async stepUp(sessionId) {
      if (!ObjectId.isValid(sessionId) || sessionId.length !== 24) return undefined;
      const until = new Date(clock.now().getTime() + STEP_UP_MS);
      const stepped = await sessions.updateOne(
        { _id: new ObjectId(sessionId), endedAt: null },
        { $set: { stepUpUntil: until } },
      );
      if (stepped.modifiedCount !== 1) return undefined;
      await cache.forgetSessions([sessionId]);
      return until;
    },

    async proved(sessionId, session) {
      await sessions.updateOne(
        { _id: ObjectId.createFromHexString(sessionId), endedAt: null },
        { $set: { authenticator: true } },
        { session },
      );
    },

    async timesOf(sessionId) {
      if (!ObjectId.isValid(sessionId) || sessionId.length !== 24) return undefined;
      const session = await sessions.findOne(
        { _id: new ObjectId(sessionId), endedAt: null, expiresAt: { $gt: clock.now() } },
        { projection: { stepUpUntil: 1, expiresAt: 1, maxUntil: 1 }, ...timeOf() },
      );
      if (session === null) return undefined;
      return {
        stepUpUntil: session.stepUpUntil,
        expiresAt: session.expiresAt,
        maxUntil: session.maxUntil,
      };
    },

    async authenticate({ token, app, background }) {
      const lookup = await cache.lookup(token);
      const { hit } = lookup;
      // The cache answers for its own token's app, until the user's next act is due to be written.
      if (
        hit !== undefined &&
        hit.actor.app === app &&
        (background || clock.now().getTime() - hit.lastActiveAt < ACTIVITY_WRITE_MS)
      ) {
        return { actor: hit.actor };
      }
      const claims = signer.verify(token, app);
      if (claims === undefined) return { problem: 'invalid' };
      const session = await sessions.findOne({ _id: new ObjectId(claims.sid) }, timeOf());
      if (session?.accountId !== claims.sub || session.app !== app) return { problem: 'invalid' };
      if (session.endedAt !== null) return { problem: 'ended' };
      const now = clock.now();
      const over = overOf(session, now);
      if (over !== undefined) {
        await end(session._id, over);
        return { problem: 'ended' };
      }
      let lastActiveAt = session.lastActiveAt;
      if (!background && now.getTime() - session.lastActiveAt.getTime() >= ACTIVITY_WRITE_MS) {
        const life = SESSION_LIFETIMES[session.family];
        const wrote = await sessions.updateOne(
          { _id: session._id, endedAt: null, lastActiveAt: session.lastActiveAt },
          {
            $set: {
              lastActiveAt: now,
              expiresAt: new Date(
                Math.min(now.getTime() + life.idleMs, session.maxUntil.getTime()),
              ),
            },
          },
        );
        if (wrote.modifiedCount === 1) lastActiveAt = now;
      }
      const actor: Actor = {
        accountId: session.accountId,
        personId: session.personId,
        app,
        sessionId: session._id.toHexString(),
        deviceId: session.deviceId,
        authenticator: session.authenticator,
        ...(session.stepUpUntil === null ? {} : { stepUpUntil: session.stepUpUntil.getTime() }),
        grants: [...(await grants(session.accountId, session.family))],
      };
      // Good until the token ends or the session would end with no act, whichever is first.
      await lookup.keep(
        { actor, lastActiveAt: lastActiveAt.getTime() },
        Math.min(claims.exp * 1_000, session.expiresAt.getTime()),
      );
      return { actor };
    },
  };
  return Object.freeze(api);
}
