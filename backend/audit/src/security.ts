import { networkOf } from '@beautinique/backend-server-kit';
import type { App } from '@beautinique/shared-contracts';

import type { SecurityEventInput } from './facade.ts';

/** The keys counted in a minute; past it, every new one goes in one count, so memory stays small. */
export const COUNTED_KEYS_MAX = 10_000;
/** The network of the events that came when the count was full. */
export const MANY_NETWORKS = 'many';

const MINUTE_MS = 60_000;

/** One record of `security_events` (SR-100 rule 2, D-194). */
export interface SecurityRecord {
  kind: string;
  /** Whether it is a minute's count of one kind from one network and account. */
  counted: boolean;
  count: number;
  accountId: string | null;
  personId: string | null;
  app: App | null;
  sessionId: string | null;
  /** The IP of one event; the network (an IPv6 /64) of a count, or `many`. */
  ip: string | null;
  browser: string | null;
  requestId: string | null;
  firstAt: Date;
  lastAt: Date;
}

/** The record of one security event, written as it comes. */
export function singleRecord(event: SecurityEventInput): SecurityRecord {
  const at = new Date(event.at);
  return {
    kind: event.kind,
    counted: false,
    count: 1,
    accountId: event.accountId,
    personId: event.personId,
    app: event.app,
    sessionId: event.sessionId,
    ip: event.ip,
    browser: event.browser,
    requestId: event.requestId,
    firstAt: at,
    lastAt: at,
  };
}

export interface SecurityCounter {
  /** Counts one event; gives the counts of a minute that has ended, to be written now. */
  add(event: SecurityEventInput): SecurityRecord[];
  /** The counts of a minute that has ended by `now`, to be written now. */
  due(now: Date): SecurityRecord[];
  /** Every count held, and a fresh count (at the end of the process). */
  drain(): SecurityRecord[];
  /** How many counts are held. */
  readonly size: number;
}

/**
 * The count of SR-100 rule 2 (D-486 rule 5): events of one kind from one network and account in one
 * minute are one record, with the first and the last time and how many. A browser, a session and a
 * request are of one event only, so a count has none.
 */
export function createSecurityCounter(keysMax = COUNTED_KEYS_MAX): SecurityCounter {
  let minute: number | undefined;
  const counts = new Map<string, SecurityRecord>();

  const drain = (): SecurityRecord[] => {
    const records = [...counts.values()];
    counts.clear();
    minute = undefined;
    return records;
  };

  return {
    add(event) {
      const at = new Date(event.at);
      const eventMinute = Math.floor(at.getTime() / MINUTE_MS);
      // A late event of a minute already written is counted in the one held now.
      const ended = minute !== undefined && eventMinute > minute ? drain() : [];
      minute ??= eventMinute;

      let network = event.ip === null ? null : networkOf(event.ip);
      let accountId = event.accountId;
      let key = `${event.kind} ${network ?? '-'} ${accountId ?? '-'}`;
      if (!counts.has(key) && counts.size >= keysMax) {
        network = MANY_NETWORKS;
        accountId = null;
        key = `${event.kind} ${MANY_NETWORKS} -`;
      }
      const held = counts.get(key);
      if (held === undefined) {
        const many = network === MANY_NETWORKS;
        counts.set(key, {
          kind: event.kind,
          counted: true,
          count: 1,
          accountId,
          personId: many ? null : event.personId,
          app: many ? null : event.app,
          sessionId: null,
          ip: network,
          browser: null,
          requestId: null,
          firstAt: at,
          lastAt: at,
        });
        return ended;
      }
      held.count += 1;
      if (at < held.firstAt) held.firstAt = at;
      if (at > held.lastAt) held.lastAt = at;
      return ended;
    },
    due(now) {
      return minute !== undefined && Math.floor(now.getTime() / MINUTE_MS) > minute ? drain() : [];
    },
    drain,
    get size() {
      return counts.size;
    },
  };
}
