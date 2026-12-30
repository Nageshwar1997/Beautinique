import { dailyJob, type Outbox, type TimerHandler } from '@beautinique/backend-events';
import { withTransaction } from '@beautinique/backend-mongo';
import { istDay, type Clock } from '@beautinique/shared-clock';
import { storeStateOpenedEvent } from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';

import type { LogisticsClient } from './applications.ts';
import type { Documents } from './documents.ts';
import type { CatalogLogger } from './logger.ts';
import { SELLERS, STORE_STATES, type SellerRecord, type StoreStateRecord } from './records.ts';

const DAY_MS = 86_400_000;

/** In the morning: the news is in the app when the day begins. */
export const NEW_STATES_JOB = Object.freeze({
  kind: 'catalog.storeStates.daily',
  at: Object.freeze({ hour: 9, minute: 0 }),
});

/** What one run did: only counts. */
export interface NewStatesCounts {
  /** The news of a state, one for each seller and state. */
  told: number;
  /** New states that nobody came back to, deleted with their file. */
  deleted: number;
}

export interface NewStates {
  daily(): Promise<NewStatesCounts>;
  readonly jobs: readonly TimerHandler[];
}

/**
 * Once a day (D-553 rule 10): a state whose warehouse opened is news to every seller who has it not,
 * once each; and the GSTIN of a new state that is not with Seller Ops, and that nobody touched for as
 * long as an application stays, goes with its file.
 */
export function createNewStates(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  documents: Documents;
  logistics: LogisticsClient;
  /** Days an untouched one stays: an application's own. */
  staysDays: () => number;
  logger: CatalogLogger;
}): NewStates {
  const { client, db, clock, outbox, documents, logistics, staysDays, logger } = options;
  const sellers = db.collection<SellerRecord>(SELLERS);
  const requests = db.collection<StoreStateRecord>(STORE_STATES);

  /** Tells one seller of the states it has not heard of: each once, however often this runs. */
  async function tell(
    seller: Pick<SellerRecord, '_id' | 'accountId'>,
    open: ReadonlyMap<number, string>,
    requestId: string,
  ): Promise<number> {
    return withTransaction(
      client,
      async (session) => {
        const now = await sellers.findOne({ _id: seller._id }, { session });
        if (now === null) return 0;
        const known = new Set([...now.statesTold, ...now.gstins.map((one) => one.stateCode)]);
        const news = [...open].filter(([code]) => !known.has(code));
        if (news.length === 0) return 0;
        await sellers.updateOne(
          { _id: seller._id },
          { $addToSet: { statesTold: { $each: news.map(([code]) => code) } } },
          { session },
        );
        const sellerId = seller._id.toHexString();
        for (const [code, stateName] of news) {
          await outbox.append(db, session, storeStateOpenedEvent, {
            aggregate: { type: 'seller', id: `${sellerId}:${String(code)}`, version: 1 },
            actor: { type: 'system', id: 'catalog' },
            correlationId: requestId,
            causationId: requestId,
            data: { sellerId, accountId: seller.accountId, stateName },
          });
        }
        return news.length;
      },
      { clock },
    );
  }

  async function daily(): Promise<NewStatesCounts> {
    const now = clock.now();
    const requestId = `catalog-states-${istDay(now)}`;
    const states = await logistics.states({}, { actor: undefined, requestId });
    const open = new Map(states.filter((one) => one.warehouse).map((one) => [one.code, one.name]));
    let told = 0;
    // Only those with one to hear of: on most days nobody.
    const behind = sellers.find(
      { status: 'active', statesTold: { $not: { $all: [...open.keys()] } } },
      { projection: { accountId: 1 } },
    );
    if (open.size > 0)
      for await (const seller of behind) told += await tell(seller, open, requestId);

    let deleted = 0;
    const old = {
      status: { $in: ['toDo' as const, 'rejected' as const] },
      touchedAt: { $lt: new Date(now.getTime() - staysDays() * DAY_MS) },
    };
    for await (const { _id } of requests.find(old, { projection: { _id: 1 } })) {
      const gone = await withTransaction(
        client,
        async (session) => {
          // One that its seller came back to at this moment stays.
          const removed = await requests.deleteOne({ _id, ...old }, { session });
          if (removed.deletedCount === 0) return false;
          await documents.drop({ applicationId: _id.toHexString() }, session);
          return true;
        },
        { clock },
      );
      if (gone) {
        deleted += 1;
        await documents.finishDrops(_id.toHexString(), requestId);
      }
    }
    logger.info({ told, deleted }, 'The daily work of the sellers’ new states ran.');
    return { told, deleted };
  }

  // Only the last whole IST day runs: the days a long sleep missed would do the same work again.
  const lastWholeDay = (): string => istDay(new Date(clock.now().getTime() - DAY_MS));
  return {
    daily,
    jobs: [
      dailyJob({
        ...NEW_STATES_JOB,
        run: async (day) => {
          if (day === lastWholeDay()) await daily();
        },
      }),
    ],
  };
}
