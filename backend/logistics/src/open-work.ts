// What is still open in the areas (D-300, D-541 rule 6): the orders to deliver and the returns to pick
// up. Logistics counts them itself, in this one place, so an area is never closed over a call to
// another service. Each kind of work is a source of the same shape, joined in the PR that makes its
// first record: the orders with checkout, the parcels with the trips, the returns with their
// pickups. None is there yet, so every count is 0 and a closing area goes off as its time is up.
import type { AreaLevel, OpenWork } from '@beautinique/shared-contracts';
import type { ClientSession } from 'mongodb';

/** One kind of open work, counted from logistics' own records. */
export interface OpenWorkSource {
  /** What it counts, like `orders`. */
  readonly name: string;
  /**
   * The open work of these places of one level, by code; a place with none may be left out. With a
   * session it reads in that transaction: an area goes off on what is true as it is written.
   */
  count(
    level: AreaLevel,
    codes: readonly number[],
    session?: ClientSession,
  ): Promise<ReadonlyMap<number, OpenWork>>;
}

export interface OpenWorkReads {
  /** The open work of these places, every source added up: each code has its own, 0 with none. */
  of(
    level: AreaLevel,
    codes: readonly number[],
    session?: ClientSession,
  ): Promise<ReadonlyMap<number, OpenWork>>;
}

export function createOpenWork(sources: readonly OpenWorkSource[]): OpenWorkReads {
  return {
    async of(level, codes, session) {
      const total = new Map(codes.map((code) => [code, { orders: 0, returns: 0 }]));
      if (total.size === 0) return total;
      // One after the other: a transaction's reads may not run at once.
      for (const source of sources) {
        for (const [code, open] of await source.count(level, codes, session)) {
          const sum = total.get(code);
          if (sum === undefined) continue;
          sum.orders += open.orders;
          sum.returns += open.returns;
        }
      }
      return total;
    },
  };
}

/** Whether nothing is open: an area that closes may go off. */
export const nothingOpen = (open: OpenWork | undefined): boolean =>
  open === undefined || (open.orders === 0 && open.returns === 0);
