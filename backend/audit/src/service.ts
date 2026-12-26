import { randomUUID } from 'node:crypto';

import {
  createInbox,
  createTicker,
  dailyJob,
  isUnavailable,
  onEvent,
  openDeadLetters,
  TIMERS_COLLECTION,
  type Alert,
  type Ticker,
  type TimerRecord,
  opsFacadeOf,
  opsImplementation,
} from '@beautinique/backend-events';
import {
  createMongoClient,
  QUERY_MAX_TIME_MS,
  releasedFingerprint,
  watchPoolWait,
} from '@beautinique/backend-mongo';
import {
  bindFacade,
  createOwedAlerts,
  createServerKit,
  serviceUnavailable,
  type AppError,
  type FacadeResolver,
  type Logger,
  type ServerKitOptions,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import { logsFacade } from '@beautinique/service-logs/facade';
import { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import { AUDIT_PRODUCERS, type AuditActions, type Service } from '@beautinique/shared-contracts';
import { MongoError, type MongoClient } from 'mongodb';
import { ZodError } from 'zod';

import { logsAnchors } from './anchors.ts';
import {
  createChain,
  JOB_MAX_TIME_MS,
  type Chain,
  type ChainAlert,
  type ChainAlertKind,
} from './chain.ts';
import { AUDIT_ENTRIES, auditCollections, SECURITY_EVENTS } from './collections.ts';
import {
  entryOfAction,
  entryOfDenied,
  entryOfEvent,
  withHash,
  type AuditEntry,
  type StoredEntry,
} from './entries.ts';
import { auditFacade } from './facade.ts';
import { createReader } from './read.ts';
import { auditRegistrations } from './routes.ts';
import { createSecurityCounter, singleRecord, type SecurityRecord } from './security.ts';

/** A small pool: the one process holds a client for each of the services' clusters (D-479). */
export const AUDIT_POOL_SIZE = 3;

/**
 * The chain's own client: one read of its jobs may take `JOB_MAX_TIME_MS` on the server, so its
 * connections wait a little longer than that for an answer. The writes stay on the other client,
 * where one that has gone silent ends in 10 seconds: a producer's events wait behind it.
 */
export const CHAIN_POOL_SIZE = 2;
export const CHAIN_SOCKET_TIMEOUT_MS = JOB_MAX_TIME_MS + 10_000;

/** How often the counts of a minute that has ended are written. */
export const COUNT_FLUSH_MS = 10_000;

/** What audit writes; each has its own alert when it cannot be written (SR-100 rule 4). */
const WRITES = ['entry', 'denied', 'security'] as const;
type Write = (typeof WRITES)[number];

/**
 * A good write puts its alert right only after this long with no failed one. An event whose entry is
 * refused each time comes back every minute between good writes: put right at once, its alert would
 * be raised again, with its push and its email, at every try.
 */
export const WRITES_QUIET_MS = 10 * 60_000;

/** How long a caller is told to wait when audit cannot write (a 503). */
export const RETRY_AFTER_SECONDS = 30;

/** The daily jobs of the chain (D-486 rules 6 to 8), in IST, after the day they are for. */
export const DAY_CLOSE_JOB = Object.freeze({
  kind: 'audit.day.close',
  at: { hour: 0, minute: 10 },
});
export const CHAIN_VERIFY_JOB = Object.freeze({
  kind: 'audit.chain.verify',
  at: { hour: 0, minute: 30 },
});
export const CHUNK_JOB = Object.freeze({ kind: 'audit.chunk.daily', at: { hour: 0, minute: 50 } });

/** The keys the service is opened with (its config, `loadAuditConfig`). */
export interface AuditKeys {
  readonly AUDIT_MONGO_URI: string;
  readonly AUDIT_MONGO_DB: string;
}

/** Runs `work` every `ms`; gives the function that stops it. */
export type Every = (ms: number, work: () => void) => () => void;

const everyInterval: Every = (ms, work) => {
  const timer = setInterval(work, ms);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
};

export interface AuditServiceOptions {
  client: MongoClient;
  /** The client of the chain's long reads, which the service closes too; `client` when not given. */
  chainClient?: MongoClient;
  dbName: string;
  clock: Clock;
  logger: Logger & { warn(fields: Readonly<Record<string, unknown>>, message: string): void };
  /** The clients of the other services' facades: notify's `raiseAlert` and `resolveAlert`. */
  facades: FacadeResolver;
  /** The ops alerts of the inbox (a dead letter). */
  alert: Alert;
  /** Who asks a route: the gateway's session (D-486 rule 9). */
  actorOf: ServerKitOptions['actorOf'];
  /** The kit's hook of a denied call: audit's own `recordDenied`, through the gateway. */
  onDenied?: ServerKitOptions['onDenied'];
  /** The services whose `<service>.audit.recorded` audit takes in: `AUDIT_PRODUCERS` live. */
  producers?: readonly AuditActions<Service>[];
  every?: Every;
  countedKeysMax?: number;
  /** This process, for the ticker's lease. */
  instance?: string;
  tickMs?: number;
  bootDelayMs?: number;
}

export interface AuditService extends ServiceModule {
  /** Writes the counts held now (the end of the process does it too). */
  flushCounts(): Promise<void>;
  /** The chain's days, checks and chunks; its jobs run them on the ticker. */
  readonly chain: Chain;
  /** One tick of the ticker: the due jobs of the chain. */
  tick(): Promise<void>;
}

// A transaction the driver tries again by itself: it is not audit's failure to write.
const transient = (thrown: unknown): boolean =>
  thrown instanceof MongoError && thrown.hasErrorLabel('TransientTransactionError');

/**
 * The audit service (docs/tasks/05-audit/TASK.md, D-486): an entry for every audited action of the
 * services (their `<service>.audit.recorded`), every denied call and every security event. Its app
 * user may only insert and find most of its collections (rule 1), so at start it checks the schema's
 * fingerprint and does not make it. When it cannot write, the event is held and tried again with no
 * count and no dead letter, and a severity 1 alert goes (SR-100 rule 4).
 */
export function createAuditService({
  client,
  chainClient = client,
  dbName,
  clock,
  logger,
  facades,
  alert,
  actorOf,
  onDenied,
  producers = AUDIT_PRODUCERS,
  every = everyInterval,
  countedKeysMax,
  instance = randomUUID(),
  tickMs,
  bootDelayMs,
}: AuditServiceOptions): AuditService {
  const db = client.db(dbName);
  const poolWait = watchPoolWait(client);
  const entries = db.collection<StoredEntry>(AUDIT_ENTRIES);
  const security = db.collection<SecurityRecord & { recordedAt: Date }>(SECURITY_EVENTS);
  const counter = createSecurityCounter(countedKeysMax);
  const notify = facades(notifyFacade);
  let stopTimer: (() => void) | undefined;
  let ticker: Ticker | undefined;

  const raiseNow = (
    kind: 'audit.write.failed' | 'audit.schema.mismatch' | ChainAlertKind,
    key: string,
    details: Readonly<Record<string, string | number>>,
  ): Promise<unknown> =>
    notify.raiseAlert(
      { kind, service: 'audit', key, details: { ...details } },
      { actor: undefined, requestId: `alert-${randomUUID()}` },
    );
  // An alert of the chain is raised inside its job: one that notify does not take fails the job,
  // which tries again.
  const raiseInJob: ChainAlert = async (kind, key, details) => {
    try {
      await raiseNow(kind, key, details);
    } catch (failed) {
      logger.error({ err: failed, kind, key }, 'An alert of audit could not be raised.');
      // Our own input is wrong: it would be refused each time.
      if (!(failed instanceof ZodError)) throw failed;
    }
  };
  // The others have no job: they are held, and told again at the next beat.
  const owedAlerts = createOwedAlerts({ logger });
  const raise = (kind: 'audit.write.failed' | 'audit.schema.mismatch', what: string) =>
    owedAlerts.tell(
      { kind, key: what },
      () => raiseNow(kind, what, { what }),
      'An alert of audit could not be raised.',
    );
  const resolve = (
    kind: 'audit.write.failed' | 'audit.schema.mismatch' | 'audit.chunk.behind',
    key: string,
  ) =>
    owedAlerts.tell(
      { kind, key },
      () =>
        notify.resolveAlert(
          { kind, service: 'audit', key },
          { actor: undefined, requestId: `alert-${randomUUID()}` },
        ),
      'An alert of audit could not be resolved.',
    );

  const chain = createChain({
    db: chainClient.db(dbName),
    clock,
    anchors: logsAnchors(facades(logsFacade), () => `audit-chain-${randomUUID()}`),
    alert: raiseInJob,
    chunkedLate: (day) => resolve('audit.chunk.behind', day),
    logger,
  });
  // Whether the close of `day`, or of a day before it, is still to be tried: late after a sleep or a
  // failure, so its day is not missing yet. A close given up (`failed`) is, and the check says so.
  const closeIsDue = async (day: string): Promise<boolean> =>
    (await db
      .collection<TimerRecord>(TIMERS_COLLECTION)
      .findOne(
        { kind: DAY_CLOSE_JOB.kind, status: 'pending', ref: { $lte: day } },
        { projection: { _id: 1 }, maxTimeMS: QUERY_MAX_TIME_MS },
      )) !== null;
  const chainJobs = [
    dailyJob({
      ...DAY_CLOSE_JOB,
      run: async (day) => {
        await chain.close(day);
      },
    }),
    dailyJob({
      ...CHAIN_VERIFY_JOB,
      run: async (day) => {
        // Not one of the check's tries: it waits a minute for the close, and asks again.
        if (await closeIsDue(day)) throw serviceUnavailable(RETRY_AFTER_SECONDS);
        await chain.verify(day);
      },
    }),
    dailyJob({
      ...CHUNK_JOB,
      run: async (day) => {
        await chain.chunk(day);
      },
    }),
  ];

  // When each write last failed, for as long as its alert may be open. An older process may have left
  // one open, so the start counts as a failure of each.
  const failedAt = new Map<Write, number>(WRITES.map((what) => [what, clock.now().getTime()]));
  const written = (...whats: readonly Write[]): void => {
    for (const what of whats) {
      const at = failedAt.get(what);
      if (at === undefined || clock.now().getTime() - at < WRITES_QUIET_MS) continue;
      failedAt.delete(what);
      void resolve('audit.write.failed', what);
    }
  };

  // Audit could not write: an error line and an alert, and a 503 so that the caller tries again.
  const notWritten = (what: Write, thrown: unknown): AppError => {
    failedAt.set(what, clock.now().getTime());
    logger.error({ err: thrown, what }, 'Audit could not write.');
    void raise('audit.write.failed', what);
    return serviceUnavailable(RETRY_AFTER_SECONDS);
  };

  const writeEntry = async (entry: AuditEntry): Promise<void> => {
    try {
      await entries.insertOne(withHash(entry));
    } catch (thrown) {
      throw notWritten(entry.eventId === null ? 'denied' : 'entry', thrown);
    }
    // One collection takes both.
    written('entry', 'denied');
  };

  const writeSecurity = async (records: readonly SecurityRecord[]): Promise<void> => {
    if (records.length === 0) return;
    const recordedAt = clock.now();
    try {
      await security.insertMany(records.map((record) => ({ ...record, recordedAt })));
    } catch (thrown) {
      throw notWritten('security', thrown);
    }
    written('security');
  };

  // The counts are written in the background: a failure is already a log line and an alert.
  const writeCounts = (records: readonly SecurityRecord[]): void => {
    writeSecurity(records).catch(() => undefined);
  };

  const kit = createServerKit({
    clock,
    logger,
    actorOf,
    ...(onDenied === undefined ? {} : { onDenied }),
  });
  const router = kit.router(
    'audit',
    auditRegistrations({
      kit,
      reader: createReader({ db, clock }),
      clock,
      writeEntry,
      // The owner's read of the request logs is logs' to answer (D-402, D-493).
      requestLines: (query, requestId) =>
        facades(logsFacade).requestLines(query, { actor: undefined, requestId }),
    }),
  );

  const inbox = createInbox({
    subscriber: 'audit',
    client,
    db,
    clock,
    logger,
    alert,
    // A cluster that refuses every write refuses the inbox's own records first (SR-100 rule 4).
    onRefusedWrite: (thrown) => {
      notWritten('entry', thrown);
    },
    handlers: producers.map((producer) =>
      onEvent(producer.event, async (event, { session }) => {
        const entry = entryOfEvent(event, clock.now());
        try {
          await entries.insertOne(withHash(entry), { session });
        } catch (thrown) {
          if (isUnavailable(thrown) || transient(thrown)) throw thrown;
          throw notWritten('entry', thrown);
        }
        written('entry', 'denied');
      }),
    ),
  });

  // At this release's schema once, at it for good: a new schema comes with a new release, and
  // an instance of the old one stays ready while the laptop releases the new one (D-400). The
  // first read that finds it resolves the mismatch alert, this process's or an older one's.
  let atSchema = false;
  let stopped = false;
  const releasedNow = async (): Promise<string | undefined> => {
    // A client whose first connection failed stays closed until it connects again; for one that is
    // connected this does nothing. Not after the stop: it would open the client again.
    if (!stopped) await Promise.all([client.connect(), chainClient.connect()]);
    const released = await releasedFingerprint(db);
    if (released === auditCollections.fingerprint && !atSchema) {
      atSchema = true;
      await resolve('audit.schema.mismatch', 'fingerprint');
    }
    return released;
  };
  const isAtSchema = async (): Promise<boolean> => {
    if (!atSchema) await releasedNow();
    return atSchema;
  };

  const checkSchema = async (): Promise<void> => {
    try {
      const released = await releasedNow();
      if (atSchema) return;
      logger.error(
        { released: released ?? 'none', planned: auditCollections.fingerprint },
        'The audit database is not at the schema of this release: run `npm run db:release -- audit` from the laptop (D-400).',
      );
      await raise('audit.schema.mismatch', 'fingerprint');
    } catch (error) {
      logger.error({ err: error }, 'The schema of the audit database could not be checked.');
    }
  };

  return {
    service: 'audit',
    router,
    facades: [
      bindFacade(auditFacade, {
        recordDenied: async (call) => {
          await writeEntry(entryOfDenied(call, clock.now()));
          return null;
        },
        recordSecurity: async (event) => {
          await writeSecurity([singleRecord(event)]);
          return null;
        },
        countSecurity: (event) => {
          writeCounts(counter.add(event));
          return Promise.resolve(null);
        },
        recordAction: async (record) => {
          await writeEntry(entryOfAction(record, clock.now()));
          return null;
        },
      }),
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('audit'),
        opsImplementation({
          service: 'audit',
          db,
          clock,
          timers: chainJobs,
          ticker: () => ticker,
          outbox: false,
        }),
      ),
    ],
    calls: ['notify', 'logs'],
    readiness: [
      {
        name: 'mongo:audit',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      // Not at the release's schema, its writes would go where no validator and no TTL are (D-485).
      { name: 'schema:audit', check: isAtSchema },
      { name: 'ticker:audit', check: () => Promise.resolve(ticker !== undefined) },
    ],
    fakes: [],
    inboxes: [inbox],
    // Its part of the ops snapshot: its dead letters and its pool's longest wait (D-494).
    probe: async () => ({
      deadLetters: await openDeadLetters(db),
      dbPoolWaitMs: poolWait.take(),
    }),
    chain,
    flushCounts: () => writeSecurity(counter.drain()).catch(() => undefined),
    async tick() {
      if (ticker === undefined) throw new Error('The audit service has not started.');
      await ticker.tick();
    },
    async start() {
      await checkSchema();
      stopTimer = every(COUNT_FLUSH_MS, () => {
        void owedAlerts.tellOwed();
        writeCounts(counter.due(clock.now()));
        // Until the laptop's release, each beat connects and reads again; the start has said what is
        // missing, and a database out of reach is the writes' and /ready's to say.
        if (!atSchema) void isAtSchema().catch(() => false);
      });
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'audit',
        handlers: chainJobs,
        logger,
        alert,
        ...(tickMs === undefined ? {} : { tickMs }),
        ...(bootDelayMs === undefined ? {} : { bootDelayMs }),
      });
      ticker.start();
    },
    async stop() {
      stopTimer?.();
      stopped = true;
      const running = ticker;
      ticker = undefined;
      await running?.stop();
      await writeSecurity(counter.drain()).catch(() => undefined);
      poolWait.stop();
      await chainClient.close();
      await client.close();
    },
  };
}

/** The service with its own clients of its cluster, from its config. */
export function openAuditService(
  config: AuditKeys,
  deps: Omit<AuditServiceOptions, 'client' | 'dbName'>,
): AuditService {
  const client = createMongoClient({
    uri: config.AUDIT_MONGO_URI,
    appName: 'bq-audit',
    maxPoolSize: AUDIT_POOL_SIZE,
  });
  const chainClient = createMongoClient({
    uri: config.AUDIT_MONGO_URI,
    appName: 'bq-audit-chain',
    maxPoolSize: CHAIN_POOL_SIZE,
    socketTimeoutMS: CHAIN_SOCKET_TIMEOUT_MS,
  });
  return createAuditService({ ...deps, client, chainClient, dbName: config.AUDIT_MONGO_DB });
}
