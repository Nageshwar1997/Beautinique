import {
  createRateLimiter,
  networkOf,
  rateLimited,
  serviceUnavailable,
  type AppError,
  type RateLimit,
  type RateLimitCounter,
  type RateLimitResult,
} from '@beautinique/backend-server-kit';
import {
  defineSetting,
  RATE_LIMIT_CLASSES,
  type ManifestEntry,
  type RateLimitClass,
} from '@beautinique/shared-contracts';
import { enum as enumOf, int, record, strictObject } from 'zod';

const MINUTE = 60_000;
const TEN_MINUTES = 10 * MINUTE;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The gateway's keys of the counts in Valkey (SR-070: each service has its own prefix). */
export const RATE_LIMIT_PREFIX = 'bq:gateway:rl:';

const CLASSES = Object.keys(RATE_LIMIT_CLASSES) as [RateLimitClass, ...RateLimitClass[]];

const limitSchema = strictObject(
  {
    limit: int('limit must be a whole number.').min(1, 'limit must be at least 1.'),
    windowMs: int('windowMs must be a whole number.').min(1, 'windowMs must be at least 1.'),
  },
  'A limit is { limit, windowMs }.',
);

const classesSchema = record(
  enumOf(CLASSES),
  limitSchema,
  'The limits are one for each class of route, and no other key.',
);

const per = (limit: number, windowMs: number): RateLimit => ({ limit, windowMs });

// SR-008's examples. A class has a limit for a caller with no session (by its network) and one for
// a signed-in caller (by its account); most are the same.
const BOTH = {
  read: per(300, MINUTE),
  'sign-in': per(20, TEN_MINUTES),
  code: per(5, TEN_MINUTES),
  'payment-start': per(10, HOUR),
  'place-order': per(5, HOUR),
  review: per(5, DAY),
  report: per(10, DAY),
  claim: per(3, DAY),
  upload: per(30, DAY),
  'search-public': per(60, MINUTE),
  'delivery-code': per(60, MINUTE),
  export: per(5, HOUR),
  // An app's errors (SR-099, D-493): a page load sends 10 at most, so a few loads a minute.
  'client-error': per(30, MINUTE),
  // "Send test push" on a device of the owner's (D-508): enough to try, too few to be a flood.
  'push-test': per(6, HOUR),
} as const;

/**
 * The rate limits (SR-008, D-492, docs/tasks/09-gateway/TASK.md §3.6 rule 6): settings that change
 * only with a release, read once at the start (D-522): the gateway has no database. Master's
 * Settings page shows them.
 */
export const rateLimitSettings = Object.freeze({
  network: defineSetting({
    key: 'gateway.rateLimit.network',
    title: 'Limits without a session, by network',
    group: 'Request limits',
    unit: 'other',
    schema: classesSchema,
    defaultValue: { ...BOTH, write: per(120, MINUTE) },
    description: "Each class's limit for a route with no session, counted by the IP network.",
  }),
  account: defineSetting({
    key: 'gateway.rateLimit.account',
    title: 'Limits when signed in, by account',
    group: 'Request limits',
    unit: 'other',
    schema: classesSchema,
    defaultValue: { ...BOTH, write: per(60, MINUTE) },
    description: "Each class's limit for a signed-in route, counted by the account.",
  }),
  total: defineSetting({
    key: 'gateway.rateLimit.total',
    title: 'All requests from one network',
    group: 'Request limits',
    unit: 'other',
    schema: limitSchema,
    defaultValue: per(600, MINUTE),
    description: 'All of /api from one IP network, whatever the route.',
  }),
  fallback: defineSetting({
    key: 'gateway.rateLimit.fallback',
    title: 'Limits while Valkey is out of reach',
    group: 'Request limits',
    unit: 'other',
    schema: limitSchema,
    defaultValue: per(60, MINUTE),
    description:
      "The process's own limit of each key while Valkey is out of reach, for a class that goes on.",
  }),
});

export type RateLimitValues = {
  [K in keyof typeof rateLimitSettings]: (typeof rateLimitSettings)[K]['defaultValue'];
};

/** The limits the gateway runs: the settings' defaults, which change with a release (D-522). */
export const DEFAULT_RATE_LIMITS: RateLimitValues = Object.freeze({
  network: rateLimitSettings.network.defaultValue,
  account: rateLimitSettings.account.defaultValue,
  total: rateLimitSettings.total.defaultValue,
  fallback: rateLimitSettings.fallback.defaultValue,
});

/** The gate's counts: each says no with the answer to give (429, or 503 for a class that stops), or yes. */
export interface RequestLimits {
  /** Before the session: all of /api from the network, then a route with no session by the network. */
  byNetwork(entry: ManifestEntry | undefined, ip: string): Promise<AppError | undefined>;
  /** After the session: a signed-in route by the account. */
  byAccount(entry: ManifestEntry, accountId: string): Promise<AppError | undefined>;
}

export interface RequestLimitsOptions {
  /** The shared counts (Valkey, under `RATE_LIMIT_PREFIX`). */
  counter: RateLimitCounter;
  /** The process's own counts, while Valkey is out of reach. */
  local: RateLimitCounter;
  limits?: RateLimitValues;
}

const answerOf = (result: RateLimitResult): AppError | undefined => {
  if (result.ok) return undefined;
  return result.reason === 'limited'
    ? rateLimited(result.retryAfterSeconds)
    : serviceUnavailable(result.retryAfterSeconds);
};

/**
 * The gateway's rate limits (SR-008, D-492). A route with no session is counted by the caller's IP
 * network (an IPv6 /64), a signed-in one by its account; above them all, every /api request of a
 * network counts in one total. The total is counted as a `read`: it goes on when Valkey is out of
 * reach, as reading does, with its own limit counted by the process (the owner, D-492): the small
 * limit of a class would hold every user behind one network (an office, a college) to 60 a minute.
 */
export function createRequestLimits({
  counter,
  local,
  limits = DEFAULT_RATE_LIMITS,
}: RequestLimitsOptions): RequestLimits {
  const limiter = createRateLimiter({ counter, local, fallback: limits.fallback });
  const totals = createRateLimiter({ counter, local, fallback: limits.total });
  return {
    async byNetwork(entry, ip) {
      const network = networkOf(ip);
      const total = answerOf(await totals.check('read', `api:${network}`, limits.total));
      if (total !== undefined || entry?.permission !== null) return total;
      const rateClass = entry.rateLimit;
      return answerOf(await limiter.check(rateClass, `ip:${network}`, limits.network[rateClass]));
    },
    async byAccount(entry, accountId) {
      const rateClass = entry.rateLimit;
      return answerOf(
        await limiter.check(rateClass, `account:${accountId}`, limits.account[rateClass]),
      );
    },
  };
}
