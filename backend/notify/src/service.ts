import { randomUUID } from 'node:crypto';

import type { SealingKey } from '@beautinique/backend-crypto';
import {
  createDispatcher,
  createInbox as createEventInbox,
  createOutbox,
  createSettings,
  createTicker,
  onEvent,
  openDeadLetters,
  opsFacadeOf,
  opsImplementation,
  outboxAgeSeconds,
  settingsFacadeOf,
  settingsImplementation,
  type Alert,
  type DeliveryTransport,
  type Dispatcher,
  type JobQueues,
  type Settings,
  type Ticker,
} from '@beautinique/backend-events';
import { createMongoClient, releaseSchema, watchPoolWait } from '@beautinique/backend-mongo';
import {
  bindFacade,
  createServerKit,
  type ServerKitOptions,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  notifyAuditActions,
  staffShortChangedEvent,
  waitlistOpenedEvent,
} from '@beautinique/shared-contracts';
import type { MongoClient } from 'mongodb';

import { alertSettings, createAlerts } from './alerts/alerts.ts';
import { createAlertDays } from './alerts/days.ts';
import { accountClosedHandler } from './closed.ts';
import { notifyCollections } from './collections.ts';
import type { NotifyKeys } from './config.ts';
import { brevoTransport } from './email/brevo.ts';
import { createDayCaps, type EmailCaps } from './email/caps.ts';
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
import { createInbox, type AccountItem, type InboxDays } from './inbox/inbox.ts';
import { INBOX_TEMPLATES, type InboxTemplate } from './inbox/templates.ts';
import type { NotifyLogger } from './logger.ts';
import { createNotices } from './notices/notices.ts';
import { sellerNewsHandlers } from './notices/seller-news.ts';
import { createStaffShortNews } from './notices/staff-short.ts';
import { createOtherAlertDevices } from './push/other-devices.ts';
import { createPersonDevices } from './push/person-devices.ts';
import { createAlertDevices } from './push/subscriptions.ts';
import {
  fakePushTransport,
  PUSH_FAKE,
  webPushTransport,
  type PushTransport,
} from './push/transport.ts';
import { notifyRegistrations } from './routes.ts';
import { capsOf, checkNotifySettings, inboxDaysOf, NOTIFY_SETTINGS } from './settings.ts';
import { QUEUED_TEMPLATES } from './templates/alert.ts';
import { securityEmailTemplate } from './templates/security.ts';
import { staffShortEmailTemplate } from './templates/staff-short.ts';

export { QUEUED_TEMPLATES } from './templates/alert.ts';

/** A small pool: the one process holds a client for each of the services' clusters (D-479). */
export const NOTIFY_POOL_SIZE = 3;

/** Who takes notify's events: audit keeps its settings' changes (D-486 rule 2, D-522). */
export const NOTIFY_SUBSCRIPTIONS = Object.freeze({ 'notify.audit.recorded': ['audit'] });

/** How long an email's record and a day's counts stay (tech, TASK 07 §5): a setting later. */
export const EMAIL_RECORD_DAYS = 30;

export interface NotifyServiceOptions {
  /** The app user's client: its data only. */
  client: MongoClient;
  /** The release user's client, for the schema at start only (docs/ARCHITECTURE.md §10.4 rule 5). */
  releaseClient: MongoClient;
  dbName: string;
  transport: EmailTransport;
  push: PushTransport;
  /** The owner's address of the grave alerts (D-483). */
  alertEmail: string;
  /** The public key of the legal hold (D-554 rule 15). */
  holdKey: SealingKey;
  clock: Clock;
  logger: NotifyLogger;
  /** Who asks a route: the gateway's checked session (its ST-3); `undefined` is a 401. */
  actorOf: ServerKitOptions['actorOf'];
  /** Told of every 403 of a signed-in actor, so audit keeps it (D-486 rule 5). */
  onDenied?: ServerKitOptions['onDenied'];
  /** The process's job queues (the composition root's), which start their workers after the modules. */
  jobs: JobQueues;
  alert: Alert;
  recipients: RecipientResolver;
  /** How the dispatcher reaches audit's inbox: its settings' audit events (D-522). */
  delivery: DeliveryTransport;
  /** More queued emails' templates, besides the grave alert's own. */
  templates?: ReadonlyMap<string, QueuedTemplate>;
  inboxTemplates?: ReadonlyMap<string, InboxTemplate>;
  /** The day's caps now: its settings' copy (D-522), unless a test gives its own. */
  caps?: () => EmailCaps;
  inboxDays?: () => InboxDays;
  alertRepeatMinutes?: () => number;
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
  /** Puts an item in an account's own inbox (orders and areas, with their subtasks). */
  addToInbox(item: AccountItem): Promise<string>;
  /** Sends one person's owed news now, by push or by email (the queue's worker does the same). */
  runNotice(itemId: string): Promise<void>;
  /** Tells who answers for a place short of staff now (the queue's worker does the same). */
  tellStaffShort(siteId: string): Promise<void>;
  /** Sends a person's email about their places short of staff now (the queue's worker does the same). */
  emailStaffShort(accountId: string): Promise<void>;
  /** Pushes one alert item's owed push now (the queue's worker does the same). */
  runAlertPush(itemId: string): Promise<void>;
  /** The daily test push of one IST day (the ticker's timer does the same). */
  testAlertDevices(day: string): Promise<void>;
  /** One tick of the ticker: due timers, the next day's line, and lost jobs put back. */
  tick(): Promise<void>;
  /** Its settings, which Master changes (D-522): the process's copy and the store. */
  readonly settings: Settings;
}

/**
 * The notify service (docs/tasks/07-notify/TASK.md, D-482, D-483): the codes' emails in identity's
 * call, the queued emails by line within the day's cap, the in-app inbox and the owner's boxes, the
 * owner's alerts with their push, grave email and daily test push, and people's own news from the
 * other services' events (D-541). At start the release step makes its schema with the release user,
 * its job kinds join the process's queues, and its ticker starts.
 */
export function createNotifyService(options: NotifyServiceOptions): NotifyService {
  const { client, releaseClient, dbName, transport, push, clock, logger, jobs, alert } = options;
  const instance = options.instance ?? randomUUID();
  const db = client.db(dbName);
  const poolWait = watchPoolWait(client);
  const outbox = createOutbox({ service: 'notify', subscriptions: NOTIFY_SUBSCRIPTIONS, clock });
  const dispatcher: Dispatcher = createDispatcher({
    db,
    clock,
    owner: instance,
    subscriptions: NOTIFY_SUBSCRIPTIONS,
    transport: options.delivery,
    logger,
  });
  let started = false;
  const settings = createSettings({
    service: 'notify',
    client,
    db,
    clock,
    outbox,
    audit: notifyAuditActions,
    settings: NOTIFY_SETTINGS,
    check: checkNotifySettings,
    logger,
  });
  const capsNow = options.caps ?? (() => capsOf(settings));
  const inboxDays = options.inboxDays ?? (() => inboxDaysOf(settings));
  const caps = createDayCaps(db, { keepDays: EMAIL_RECORD_DAYS });

  // The 80% warning is an alert of its own in the ops box (D-142 rule 6, D-483), once a day.
  const onWarn = (day: string): void => {
    alerts
      .raise({ kind: 'notify.emailCap.warning', service: 'notify', key: day })
      .catch((error: unknown) => {
        logger.error({ err: error, day }, "The warning of the day's emails could not be raised.");
      });
  };
  const providerAway = { kind: 'notify.emailProvider.away', service: 'notify' } as const;
  const queued = createQueuedEmails({
    db,
    clock,
    caps,
    capsNow,
    transport,
    keepDays: EMAIL_RECORD_DAYS,
    logger,
    onWarn,
    onAway: () => alerts.raise(providerAway),
    onBack: () => alerts.resolve(providerAway),
    recipients: options.recipients,
    alertEmail: options.alertEmail,
    // The grave alert's template is always there; a caller adds its own (the orders', the tests').
    templates: new Map([...QUEUED_TEMPLATES, ...(options.templates ?? [])]),
    freshParams: new Map([[staffShortEmailTemplate.id, (email) => staffShort.emailParams(email)]]),
  });
  const codes = createCodeEmails({
    db,
    clock,
    caps,
    capsNow,
    transport,
    keepDays: EMAIL_RECORD_DAYS,
    logger,
    onWarn,
  });
  // A box with no device left is a grave alert (SR-101); `alerts` is there by the time it is told.
  const devices = createAlertDevices({
    db,
    clock,
    onLost: (box) => alerts.raise({ kind: 'notify.alertPush.lost', service: 'notify', key: box }),
  });
  const alerts = createAlerts({
    db,
    clock,
    devices,
    transport: push,
    queueEmail: (email) => queued.queue(email),
    repeatMinutes: options.alertRepeatMinutes ?? (() => settings.get(alertSettings.repeatMinutes)),
    boxDays: () => inboxDays().boxDays,
    logger,
  });
  const inbox = createInbox({
    db,
    clock,
    templates: options.inboxTemplates ?? INBOX_TEMPLATES,
    days: inboxDays,
    logger,
  });
  const personDevices = createPersonDevices({
    db,
    clock,
    liveSessions: (sessionIds) => options.recipients.liveSessions(sessionIds),
  });
  const notices = createNotices({
    db,
    clock,
    inbox,
    devices: personDevices,
    transport: push,
    queueEmail: (email) => queued.queue(email),
    logger,
  });
  const staffShort = createStaffShortNews({
    client,
    db,
    clock,
    inbox,
    areaStaff: (places) => options.recipients.areaStaff(places),
    alerts,
    queueEmail: (email) => queued.queue(email),
  });
  // The events of the other services that are someone's news (TASK 07 §3.4).
  const events = createEventInbox({
    subscriber: 'notify',
    client,
    db,
    clock,
    logger,
    alert,
    handlers: [
      onEvent(waitlistOpenedEvent, async ({ data }, { session }) => {
        await notices.add(
          {
            accountId: data.accountId,
            template: 'areaOpened@1',
            params: { pincode: data.pincode },
          },
          session,
        );
      }),
      onEvent(staffShortChangedEvent, async ({ aggregate, data }, { session }) => {
        await staffShort.changed(aggregate.id, aggregate.version, data, session);
      }),
      ...sellerNewsHandlers({ notices, inbox }),
      accountClosedHandler({
        db,
        clock,
        holdKey: options.holdKey,
        addEmail: (email, session) => queued.add(email, session),
      }),
    ],
  });
  const kit = createServerKit({
    clock,
    logger,
    actorOf: options.actorOf,
    ...(options.onDenied === undefined ? {} : { onDenied: options.onDenied }),
  });
  const router = kit.router(
    'notify',
    notifyRegistrations({
      kit,
      inbox,
      devices,
      otherDevices: createOtherAlertDevices({ client, db, clock, outbox, devices }),
      personDevices,
      publicKey: push.publicKey,
      testDevice: (accountId, deviceId) => alerts.testDevice(accountId, deviceId),
      alertDays: createAlertDays({ db, clock, devices }),
      clock,
    }),
  );
  let ticker: Ticker | undefined;

  return {
    service: 'notify',
    router,
    facades: [
      bindFacade(notifyFacade, {
        sendCode: async (input) => {
          const { browser, requestedAt, ...rest } = input;
          await codes.send({
            ...rest,
            requestedAt: new Date(requestedAt),
            ...(browser === undefined ? {} : { browser }),
          });
          return null;
        },
        sendSecurity: async ({ id, accountId, app, kind, at, browser, place }) => {
          await queued.queue({
            ...(id === undefined ? {} : { id }),
            line: 'other',
            template: securityEmailTemplate.id,
            app,
            recipient: { kind: 'account', accountId },
            params: {
              kind,
              app,
              at,
              ...(browser === undefined ? {} : { browser }),
              ...(place === undefined ? {} : { place }),
            },
          });
          return null;
        },
        raiseAlert: async (input) => {
          await alerts.raise(input);
          return null;
        },
        resolveAlert: async (input) => {
          await alerts.resolve(input);
          return null;
        },
        forgetPush: async ({ sessionId }) => {
          await personDevices.forget(sessionId);
          return null;
        },
      }),
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('notify'),
        opsImplementation({
          service: 'notify',
          db,
          clock,
          timers: [alerts.testTimer, alerts.morningTimer],
          ticker: () => ticker,
          outbox: true,
        }),
      ),
      // Its settings on Master's page, which only the gateway asks for (D-522).
      bindFacade(settingsFacadeOf('notify'), settingsImplementation(settings)),
    ],
    calls: [],
    readiness: [
      {
        name: 'mongo:notify',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      { name: 'dispatcher:notify', check: () => Promise.resolve(started) },
      { name: 'ticker:notify', check: () => Promise.resolve(ticker !== undefined) },
    ],
    fakes: [
      ...(transport.name === 'inbox' ? [INBOX_FAKE] : []),
      ...(push.name === 'fake' ? [PUSH_FAKE] : []),
    ],
    inboxes: [events],
    // Its part of the ops snapshot: its outbox's age, its dead letters and its pool's longest wait
    // (D-494).
    probe: async () => ({
      outboxAgeSeconds: await outboxAgeSeconds(db, clock.now()),
      deadLetters: await openDeadLetters(db),
      dbPoolWaitMs: poolWait.take(),
    }),
    queueEmail: (email) => queued.queue(email),
    runEmailJob: (recordId) => queued.run(recordId),
    addToInbox: (item) => inbox.addForAccount(item),
    runNotice: (itemId) => notices.run(itemId),
    tellStaffShort: (siteId) => staffShort.tell(siteId),
    emailStaffShort: (accountId) => staffShort.email(accountId),
    runAlertPush: (itemId) => alerts.run(itemId),
    testAlertDevices: (day) => alerts.testDay(day),
    settings,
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
      await settings.start();
      dispatcher.start();
      started = true;
      const serviceJobs = jobs.service('notify', {
        db,
        kinds: [queued.kind, alerts.pushKind, notices.kind, ...staffShort.kinds],
      });
      queued.attach(serviceJobs);
      alerts.attach(serviceJobs);
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'notify',
        handlers: [alerts.testTimer, alerts.morningTimer],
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
      settings.stop();
      if (started) await dispatcher.stop();
      started = false;
      poolWait.stop();
      await releaseClient.close();
      await client.close();
    },
  };
}

export interface OpenNotifyDeps {
  clock: Clock;
  logger: NotifyLogger;
  actorOf: ServerKitOptions['actorOf'];
  onDenied?: ServerKitOptions['onDenied'];
  jobs: JobQueues;
  alert: Alert;
  recipients: RecipientResolver;
  /** How its dispatcher reaches audit's inbox (D-522). */
  delivery: DeliveryTransport;
}

/** The email transport of the config: Brevo live, the laptop's inbox otherwise (D-482). */
export function transportOf(config: NotifyKeys): EmailTransport {
  return config.NOTIFY_EMAIL_TRANSPORT === 'brevo'
    ? brevoTransport({ apiKey: config.NOTIFY_EMAIL_KEY, sender: config.NOTIFY_EMAIL_SENDER })
    : inboxTransport({ sender: config.NOTIFY_EMAIL_SENDER });
}

/** The push transport of the config: the browsers' push services live, the fake otherwise (D-482). */
export function pushOf(
  config: NotifyKeys,
  deps: Pick<OpenNotifyDeps, 'clock' | 'logger'>,
): PushTransport {
  return config.NOTIFY_PUSH_TRANSPORT === 'webpush'
    ? webPushTransport({
        keys: {
          publicKey: config.NOTIFY_VAPID_PUBLIC_KEY,
          privateKey: config.NOTIFY_VAPID_PRIVATE_KEY,
        },
        subject: config.NOTIFY_VAPID_SUBJECT,
        clock: deps.clock,
      })
    : fakePushTransport(deps.logger);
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
    socketTimeoutMS: 0,
  });
  return createNotifyService({
    ...deps,
    client,
    releaseClient,
    dbName: config.NOTIFY_MONGO_DB,
    transport: transportOf(config),
    push: pushOf(config, deps),
    alertEmail: config.NOTIFY_ALERT_EMAIL,
    holdKey: config.NOTIFY_HOLD_PUBLIC_KEY,
  });
}
