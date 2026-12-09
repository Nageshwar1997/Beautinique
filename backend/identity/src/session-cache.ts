import { createHash, randomBytes } from 'node:crypto';

import { actorSchema, type Actor } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { number, strictObject, string, union, null as nullOf } from 'zod';

import { unverifiedSubjectOf } from './tokens.ts';

/** An actor stays in the cache at most this long (D-492, Q-420). */
export const SESSION_CACHE_TTL_MS = 60_000;
/**
 * A mark (a session or an account changed) lives twice as long as an entry, so no entry that was
 * written before the change can outlive it.
 */
export const SESSION_MARK_TTL_MS = 2 * SESSION_CACHE_TTL_MS;
/** Identity's keys in Valkey (SR-070: each service has its own prefix). */
export const SESSION_CACHE_PREFIX = 'bq:identity:';

/** What the cache needs of a Valkey client: `ioredis` has it. */
export interface CacheClient {
  mget(...keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string, mode: 'PX', milliseconds: number): Promise<unknown>;
}

const entrySchema = strictObject({
  /**
   * The process that wrote it: its token keys live in its memory alone (D-477), so after a restart
   * no token of the keys before is taken from the cache either.
   */
  generation: string(),
  /** The SHA-256 of the access token that identity checked. */
  token: string(),
  actor: actorSchema,
  /**
   * UTC ms: the session's last act, as the database had it. The entry's own end is Valkey's: it is
   * written to expire with the first of its 60 s, the token's end and the session's.
   */
  lastActiveAt: number(),
  /** The session's and the account's marks when the entry was written: a change makes new ones. */
  sessionMark: union([string(), nullOf()]),
  accountMark: union([string(), nullOf()]),
});

/** A checked session, as the cache gives it back. */
export interface CachedSession {
  actor: Actor;
  lastActiveAt: number;
}

/** What the cache has for one token, and how to keep the database's answer for the next request. */
export interface SessionLookup {
  hit: CachedSession | undefined;
  /** Keeps an actor that the database gave for this token, until `until` (60 s at most). */
  keep(session: CachedSession, until: number): Promise<void>;
}

export interface SessionCache {
  lookup(token: string): Promise<SessionLookup>;
  /** These sessions changed (ended, a step-up): their entries are no longer good. */
  forgetSessions(sessionIds: readonly string[]): Promise<void>;
  /** Every session of these accounts changed (all ended, their grants): no entry of theirs is good. */
  forgetAccounts(accountIds: readonly string[]): Promise<void>;
}

const hashOf = (token: string): string => createHash('sha256').update(token).digest('base64url');

const NOTHING: SessionLookup = Object.freeze({ hit: undefined, keep: () => Promise.resolve() });

/** No cache: every check goes to the database (a test, or no Valkey). */
export const noSessionCache: SessionCache = Object.freeze({
  lookup: () => Promise.resolve(NOTHING),
  forgetSessions: () => Promise.resolve(),
  forgetAccounts: () => Promise.resolve(),
});

export interface SessionCacheOptions {
  client: CacheClient;
  clock: Clock;
  prefix?: string;
  /** Told when Valkey did not take a mark: the cache is then left alone for a while. */
  onFailure: (error: unknown) => void;
}

/**
 * The fast cache of the sessions (D-492, Q-420; docs/tasks/08-identity/TASK.md §3.12), behind the
 * gateway's facade: an actor that the database gave, for 60 s, keyed by its session and good only
 * for the hash of the same token. A change writes a new mark of the session or of the account, after
 * its commit; an entry written under another mark is not good. Every read takes the entry and both
 * marks at once, so the marks are the ones the entry is written with: a change that commits while
 * the database is read leaves a mark that the next read does not match (SR-029: the next request
 * sees it).
 *
 * When Valkey does not take a mark, this process neither reads nor writes the cache for the life
 * of an entry, so no entry that the mark should have ended is ever read. When Valkey cannot be
 * read, or is empty, the check goes to the database.
 */
export function createSessionCache({
  client,
  clock,
  prefix = SESSION_CACHE_PREFIX,
  onFailure,
}: SessionCacheOptions): SessionCache {
  const generation = randomBytes(12).toString('base64url');
  let leftAloneUntil = 0;
  const keyOf = (sessionId: string) => `${prefix}session:${sessionId}`;
  const sessionMarkOf = (sessionId: string) => `${prefix}session-mark:${sessionId}`;
  const accountMarkOf = (accountId: string) => `${prefix}account-mark:${accountId}`;
  const usable = () => clock.now().getTime() >= leftAloneUntil;

  async function mark(keys: readonly string[]): Promise<void> {
    // A new mark, never the one before it, so an entry never matches a mark of a later change.
    const value = randomBytes(12).toString('base64url');
    try {
      await Promise.all(keys.map((key) => client.set(key, value, 'PX', SESSION_MARK_TTL_MS)));
    } catch (error) {
      leftAloneUntil = clock.now().getTime() + SESSION_CACHE_TTL_MS;
      onFailure(error);
    }
  }

  return {
    async lookup(token) {
      const subject = unverifiedSubjectOf(token);
      if (subject === undefined || !usable()) return NOTHING;
      const key = keyOf(subject.sessionId);
      let found: (string | null)[];
      let stored: unknown;
      try {
        found = await client.mget(
          key,
          sessionMarkOf(subject.sessionId),
          accountMarkOf(subject.accountId),
        );
        // No entry is `null`, which no entry matches. A value that is not JSON is never ours: it
        // is left to its end, as when Valkey cannot be read.
        stored = JSON.parse(String(found[0]));
      } catch {
        return NOTHING;
      }
      const readAt = clock.now().getTime();
      const [, sessionMark = null, accountMark = null] = found;
      const tokenHash = hashOf(token);
      const keep = async (session: CachedSession, until: number): Promise<void> => {
        const now = clock.now().getTime();
        const ttl = Math.min(until, now + SESSION_CACHE_TTL_MS) - now;
        // A check that took a minute or more is not kept: a mark it read before then may be gone.
        if (ttl <= 0 || now - readAt >= SESSION_MARK_TTL_MS - SESSION_CACHE_TTL_MS || !usable()) {
          return;
        }
        const entry = {
          generation,
          token: tokenHash,
          ...session,
          sessionMark,
          accountMark,
        };
        await client.set(key, JSON.stringify(entry), 'PX', ttl).catch(() => undefined);
      };
      const entry = entrySchema.safeParse(stored);
      const good =
        entry.success &&
        entry.data.generation === generation &&
        entry.data.token === tokenHash &&
        entry.data.sessionMark === sessionMark &&
        entry.data.accountMark === accountMark;
      if (!good || !usable()) return { hit: undefined, keep };
      return { hit: { actor: entry.data.actor, lastActiveAt: entry.data.lastActiveAt }, keep };
    },
    forgetSessions: (sessionIds) => mark(sessionIds.map(sessionMarkOf)),
    forgetAccounts: (accountIds) => mark(accountIds.map(accountMarkOf)),
  };
}
