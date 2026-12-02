import { randomUUID } from 'node:crypto';

import { createTicker, type Alert, type JobQueues, type Ticker } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import { bindFacade, type ServiceModule } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { MongoClient } from 'mongodb';

import { notifyCollections } from './collections.ts';
import type { NotifyKeys } from './config.ts';
import { brevoTransport } from './email/brevo.ts';
import { DEFAULT_CAPS, createDayCaps, type EmailCaps } from './email/caps.ts';
import { createCodeEmails } from './email/codes.ts';
import { INBOX_FAKE, inboxTransport } from './email/inbox.ts';
import {
  createQueuedEmails,
  type QueuedEmail,
  type QueuedTemplate,
  type RecipientResolver,
} from './email/queued.ts';
import type { EmailTransport } from './email/transport.ts';
import { notifyFacade } from './facade.ts';
import type { NotifyLogger } from './logger.ts';

/** A small pool: the one process holds a client for each of the services' clusters (D-479). */
export const NOTIFY_POOL_SIZE = 3;

/** How long an email's record and a day's counts stay (tech, TASK 07 §5): a setting later. */
export const EMAIL_RECORD_DAYS = 30;

/** The templates that queued emails use (D-482): the owner's alerts and the orders' join later. */
export const QUEUED_TEMPLATES: ReadonlyMap<string, QueuedTemplate> = new Map();

/**
 * Until identity joins the gateway (D-478 step 5) nobody's address can be looked up: a queued
 * email's job fails and is tried again by the queue. No queued email is asked for before then.
 */
export const IDENTITY_NOT_JOINED: RecipientResolver = Object.freeze({
  emailOf: () =>
    Promise.reject(new Error('Identity has not joined the gateway: no address to send to.')),
});

export interface NotifyServiceOptions {
  /** The app user's client: its data only. */
  client: MongoClient;
  /** The release user's client, for the schema at start only (docs/ARCHITECTURE.md §10.4 rule 5). */
  releaseClient: MongoClient;
  dbName: string;
  transport: EmailTransport;
  clock: Clock;
  logger: NotifyLogger;
  /** The process's job queues (the composition root's), which start their workers after the modules. */
  jobs: JobQueues;
  alert: Alert;
  recipients: RecipientResolver;
  templates?: ReadonlyMap<string, QueuedTemplate>;
  /** The day's caps now: the settings' defaults until their store is there. */
  caps?: () => EmailCaps;
  /** Told once a day, by the email that takes the day past the warning share (D-142 rule 6). */
  onCapWarning?: (day: string) => void;
  /** This process, for the leases. */
  instance?: string;
  tickMs?: number;
  bootDelayMs?: number;
}

export interface NotifyService extends ServiceModule {
  /** Records a queued email and puts it on its line (D-482); the address is looked up at the send. */
  queueEmail(email: QueuedEmail): Promise<string>;
  /** Sends one queued email's job now (the queue's worker does the same). */
  runEmailJob(recordId: string): Promise<void>;
  /** One tick of the ticker: the next day's line is let out and lost jobs are put back. */
  tick(): Promise<void>;
}

/**
 * The notify service (docs/tasks/07-notify/TASK.md, D-482): the codes' emails in identity's call,
 * and the queued emails by line within the day's cap. At start the release step makes its schema
 * with the release user, its job kind joins the process's queues, and its ticker starts.
 */
export function createNotifyService(options: NotifyServiceOptions): NotifyService {
  const { client, releaseClient, dbName, transport, clock, logger, jobs, alert } = options;
  const instance = options.instance ?? randomUUID();
  const capsNow = options.caps ?? (() => DEFAULT_CAPS);
  const onWarn = (day: string): void => {
    logger.warn({ day }, "The day's emails passed the warning share of the cap (D-142 rule 6).");
    options.onCapWarning?.(day);
  };
  const db = client.db(dbName);
  const caps = createDayCaps(db, { keepDays: EMAIL_RECORD_DAYS });
  const shared = {
    db,
    clock,
    caps,
    capsNow,
    transport,
    keepDays: EMAIL_RECORD_DAYS,
    logger,
    onWarn,
  };
  const codes = createCodeEmails(shared);
  const queued = createQueuedEmails({
    ...shared,
    recipients: options.recipients,
    templates: options.templates ?? QUEUED_TEMPLATES,
  });
  let ticker: Ticker | undefined;

  return {
    service: 'notify',
    facades: [
      bindFacade(notifyFacade, {
        sendCode: async (input) => {
          await codes.send({ ...input, requestedAt: new Date(input.requestedAt) });
          return null;
        },
      }),
    ],
    calls: [],
    readiness: [
      {
        name: 'mongo:notify',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      { name: 'ticker:notify', check: () => Promise.resolve(ticker !== undefined) },
    ],
    fakes: transport.name === 'inbox' ? [INBOX_FAKE] : [],
    queueEmail: (email) => queued.queue(email),
    runEmailJob: (recordId) => queued.run(recordId),
    async tick() {
      if (ticker === undefined) throw new Error('The notify service has not started.');
      await ticker.tick();
    },
    async start() {
      try {
        const released = await releaseSchema(releaseClient.db(dbName), notifyCollections, {
          clock,
          owner: instance,
        });
        if (released.kind === 'ran') {
          logger.info({ changes: released.changes }, 'The notify schema was released.');
        }
      } finally {
        await releaseClient.close();
      }
      const serviceJobs = jobs.service('notify', { db, kinds: [queued.kind] });
      queued.attach(serviceJobs);
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'notify',
        handlers: [],
        queues: serviceJobs,
        logger,
        alert,
        ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
        ...(options.bootDelayMs === undefined ? {} : { bootDelayMs: options.bootDelayMs }),
      });
      ticker.start();
    },
    async stop() {
      const running = ticker;
      ticker = undefined;
      await running?.stop();
      await releaseClient.close();
      await client.close();
    },
  };
}

export interface OpenNotifyDeps {
  clock: Clock;
  logger: NotifyLogger;
  jobs: JobQueues;
  alert: Alert;
  recipients: RecipientResolver;
}

/** The email transport of the config: Brevo live, the laptop's inbox otherwise (D-482). */
export function transportOf(config: NotifyKeys): EmailTransport {
  return config.NOTIFY_EMAIL_TRANSPORT === 'brevo'
    ? brevoTransport({ apiKey: config.NOTIFY_EMAIL_KEY, sender: config.NOTIFY_EMAIL_SENDER })
    : inboxTransport({ sender: config.NOTIFY_EMAIL_SENDER });
}

/** The service with its own clients of its cluster, from its config. */
export function openNotifyService(config: NotifyKeys, deps: OpenNotifyDeps): NotifyService {
  const client = createMongoClient({
    uri: config.NOTIFY_MONGO_URI,
    appName: 'bq-notify',
    maxPoolSize: NOTIFY_POOL_SIZE,
  });
  const releaseClient = createMongoClient({
    uri: config.NOTIFY_RELEASE_MONGO_URI,
    appName: 'bq-notify-release',
    maxPoolSize: 1,
  });
  return createNotifyService({
    ...deps,
    client,
    releaseClient,
    dbName: config.NOTIFY_MONGO_DB,
    transport: transportOf(config),
  });
}
