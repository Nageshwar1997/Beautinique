import { networkOf } from '@beautinique/backend-server-kit';

import type { LineKind, RequestLine } from './line.ts';

/** The lines a network may write in a minute before they are only counted (SR-105, D-406). */
export const LINES_PER_MINUTE = 100;
/** The networks counted in a minute; past it, every new one goes in one count, so memory stays small. */
export const NETWORKS_MAX = 10_000;
/** The network of the lines that came when the count was full. */
export const MANY_NETWORKS = 'many';

const MINUTE_MS = 60_000;

/** In place of the lines over the limit: how many, from where, to which route, first and last. */
export interface SummaryLine {
  kind: 'summary';
  of: Exclude<LineKind, 'request'>;
  network: string;
  route: string;
  count: number;
  firstAt: string;
  lastAt: string;
}

export interface RejectedCounter {
  /**
   * Whether a rejected, `/wake` or `/ping` line is written (`write`), or only counted; and the summaries of
   * a minute that has ended, to be written now.
   */
  admit(line: RequestLine): { write: boolean; summaries: SummaryLine[] };
  /** The summaries counted so far, and a fresh count (at the end of the process). */
  drain(): SummaryLine[];
}

export interface RejectedCounterOptions {
  limit?: number;
  networksMax?: number;
}

/**
 * The count of SR-105: on a normal day every line is written; a network over the limit in a minute
 * writes only a count, with its first and last time and the route.
 */
export function createRejectedCounter({
  limit = LINES_PER_MINUTE,
  networksMax = NETWORKS_MAX,
}: RejectedCounterOptions = {}): RejectedCounter {
  let minute: number | undefined;
  const lines = new Map<string, number>();
  const over = new Map<string, SummaryLine>();

  const drain = (): SummaryLine[] => {
    const summaries = [...over.values()];
    lines.clear();
    over.clear();
    return summaries;
  };

  const tally = (line: RequestLine & { kind: SummaryLine['of'] }, network: string): void => {
    const key = `${line.kind} ${network} ${line.route}`;
    const summary = over.get(key);
    if (summary === undefined) {
      over.set(key, {
        kind: 'summary',
        of: line.kind,
        network,
        route: line.route,
        count: 1,
        firstAt: line.at,
        lastAt: line.at,
      });
      return;
    }
    summary.count += 1;
    summary.lastAt = line.at;
  };

  return {
    admit(line) {
      if (line.kind === 'request') return { write: true, summaries: [] };
      const lineMinute = Math.floor(Date.parse(line.at) / MINUTE_MS);
      const summaries = minute === undefined || lineMinute === minute ? [] : drain();
      minute = lineMinute;

      const counted = { ...line, kind: line.kind };
      let network = networkOf(line.ip);
      if (!lines.has(network) && lines.size >= networksMax) network = MANY_NETWORKS;
      if (network === MANY_NETWORKS) {
        tally(counted, network);
        return { write: false, summaries };
      }
      const seen = (lines.get(network) ?? 0) + 1;
      lines.set(network, seen);
      if (seen <= limit) return { write: true, summaries };
      tally(counted, network);
      return { write: false, summaries };
    },
    drain,
  };
}
