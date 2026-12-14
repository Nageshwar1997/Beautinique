import {
  defineCollection,
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

export const LOG_CHUNKS = 'log_chunks';
export const AUDIT_ANCHORS = 'audit_anchors';
export const ERRORS = 'errors';
export const OPS_HOURS = 'ops_hours';
export const OPS_DAILY = 'ops_daily';
export const OPS_WAKES = 'ops_wakes';
export const OPS_BACKUPS = 'ops_backups';

/**
 * How long request logs are kept (D-250 rule 5, D-285, CL-106): 180 days now, and 365 from about
 * 13 May 2027. The logs app user cannot change an index (D-400), so the change is a release from
 * the laptop (`npm run db:release -- logs`).
 */
export const LOG_TTL_DAYS = 180;

const DAY_SECONDS = 24 * 60 * 60;

/** One document is one gzip chunk of request lines (docs/ARCHITECTURE.md §8 rule 2, §10.8 rule 5). */
export const logChunksCollection = defineCollection({
  name: LOG_CHUNKS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['startAt', 'endAt', 'count', 'data'],
    properties: {
      startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' },
      count: { bsonType: 'int', minimum: 1 },
      data: { bsonType: 'binData' },
    },
  },
  indexes: [
    { name: 'startAt_ttl', key: { startAt: 1 }, expireAfterSeconds: LOG_TTL_DAYS * DAY_SECONDS },
  ],
  expiry: { ttlIndex: 'startAt_ttl' },
  accountDelete: {
    none: 'A line has an account id and never an email (SR-077); it is kept for the legal time and goes by TTL (CL-106).',
  },
});

/**
 * The last hash of each closed day of the audit chain, outside the audit cluster (SR-100 rule 1,
 * D-486 rule 8). The logs app user only inserts and finds: an anchor never changes.
 */
export const auditAnchorsCollection = defineCollection({
  name: AUDIT_ANCHORS,
  retention: 'book',
  schema: {
    bsonType: 'object',
    required: ['day', 'hash', 'count', 'anchoredAt'],
    properties: {
      day: { bsonType: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      hash: { bsonType: 'string', pattern: '^[0-9a-f]{64}$' },
      count: { bsonType: ['int', 'long'], minimum: 0 },
      anchoredAt: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'day_unique', key: { day: 1 }, unique: true }],
  expiry: {
    never:
      'An anchor is a few bytes a day, kept as long as the audit days it checks (D-194); the cluster stays far from full (docs/ARCHITECTURE.md §11).',
  },
  accountDelete: { none: 'An anchor holds a day, a hash and a count: no account.' },
});

/** How long the errors' records are kept (D-493): long enough to tell an old bug from a new one. */
export const ERRORS_TTL_DAYS = 90;
/** How long an hour of the ops snapshot is kept (D-493): its day's summary stays longer. */
export const OPS_HOURS_TTL_DAYS = 30;
/** How long a day's summary is kept (D-493). */
export const OPS_DAILY_TTL_DAYS = 400;

/**
 * The errors by fingerprint (§3.2, D-493): one record a fingerprint and a window, with its count,
 * first and last time and one cleaned sample. The app user only inserts: a count is a new record.
 */
export const errorsCollection = defineCollection({
  name: ERRORS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: [
      'fingerprint',
      'source',
      'where',
      'type',
      'message',
      'count',
      'firstAt',
      'lastAt',
      'recordedAt',
    ],
    properties: {
      fingerprint: { bsonType: 'string', pattern: '^([0-9a-f]{16}|overflow)$' },
      source: { enum: ['server', 'app'] },
      where: { bsonType: 'string', maxLength: 32 },
      type: { bsonType: 'string', maxLength: 64 },
      code: { bsonType: 'string', maxLength: 64 },
      message: { bsonType: 'string', maxLength: 300 },
      stack: { bsonType: 'string', maxLength: 2000 },
      route: { bsonType: 'string', maxLength: 200 },
      appVersion: { bsonType: 'string', maxLength: 16 },
      count: { bsonType: ['int', 'long'], minimum: 1 },
      firstAt: { bsonType: 'date' },
      lastAt: { bsonType: 'date' },
      recordedAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'fingerprint', key: { fingerprint: 1 } },
    {
      name: 'recordedAt_ttl',
      key: { recordedAt: 1 },
      expireAfterSeconds: ERRORS_TTL_DAYS * DAY_SECONDS,
    },
  ],
  expiry: { ttlIndex: 'recordedAt_ttl' },
  accountDelete: {
    none: 'An error holds a cleaned message and stack (SR-098): no account, no email.',
  },
});

/**
 * One process's hour of the ops snapshot (§3.3, D-493): how many samples, and the largest and the
 * mean of each measure. The day's summary is made from them.
 */
export const opsHoursCollection = defineCollection({
  name: OPS_HOURS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['hour', 'instance', 'samples', 'measures'],
    properties: {
      hour: { bsonType: 'date' },
      instance: { bsonType: 'string', maxLength: 64 },
      samples: { bsonType: 'int', minimum: 1 },
      measures: { bsonType: 'object' },
    },
  },
  indexes: [
    {
      name: 'hour_ttl',
      key: { hour: 1 },
      expireAfterSeconds: OPS_HOURS_TTL_DAYS * DAY_SECONDS,
    },
  ],
  expiry: { ttlIndex: 'hour_ttl' },
  accountDelete: { none: 'An hour of the snapshot holds measures of the process: no account.' },
});

/**
 * A day's summary (§3.3 rule 1, D-493): the ops measures and the errors of one IST day, written once
 * by the first process to see the day end (its unique `day`).
 */
export const opsDailyCollection = defineCollection({
  name: OPS_DAILY,
  retention: 'agg',
  schema: {
    bsonType: 'object',
    required: ['day', 'ops', 'errors', 'createdAt'],
    properties: {
      day: { bsonType: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      ops: { bsonType: 'object' },
      errors: { bsonType: 'object' },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'day_unique', key: { day: 1 }, unique: true },
    {
      name: 'createdAt_ttl',
      key: { createdAt: 1 },
      expireAfterSeconds: OPS_DAILY_TTL_DAYS * DAY_SECONDS,
    },
  ],
  expiry: { ttlIndex: 'createdAt_ttl' },
  accountDelete: { none: "A day's summary holds counts and measures: no account." },
});

/** How long a wake of the server is kept: the ops page shows a day of them (D-508). */
export const OPS_WAKES_TTL_DAYS = 30;
/** How long a backup's day is kept: past a year, the page has long shown it red (D-508). */
export const OPS_BACKUPS_TTL_DAYS = 400;

/**
 * The wakes of the server (D-508): a process's start, and the end of its services' first pass,
 * each its own record of one `wakeId`. Logs only adds records (SR-100), so a wake is never updated.
 */
export const opsWakesCollection = defineCollection({
  name: OPS_WAKES,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['wakeId', 'kind', 'at', 'version'],
    properties: {
      wakeId: { bsonType: 'string', pattern: '^[0-9a-f]{24}$' },
      kind: { enum: ['booted', 'swept'] },
      at: { bsonType: 'date' },
      version: { bsonType: 'string', maxLength: 40 },
    },
  },
  indexes: [
    { name: 'at_ttl', key: { at: 1 }, expireAfterSeconds: OPS_WAKES_TTL_DAYS * DAY_SECONDS },
  ],
  expiry: { ttlIndex: 'at_ttl' },
  accountDelete: { none: 'A wake holds times and a version: no account.' },
});

/** The days of the backups, as the owner wrote them (D-508, docs/OPERATIONS.md §7 rule 6). */
export const opsBackupsCollection = defineCollection({
  name: OPS_BACKUPS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['day', 'note', 'recordedAt'],
    properties: {
      day: { bsonType: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
      note: { bsonType: 'string', maxLength: 120 },
      recordedAt: { bsonType: 'date' },
    },
  },
  indexes: [
    {
      name: 'recordedAt_ttl',
      key: { recordedAt: 1 },
      expireAfterSeconds: OPS_BACKUPS_TTL_DAYS * DAY_SECONDS,
    },
  ],
  expiry: { ttlIndex: 'recordedAt_ttl' },
  accountDelete: { none: 'A backup holds a day and a short note; who wrote it is in audit.' },
});

/** The logs database: its chunks, the audit anchors, and the platform collections of the release step. */
export const logsCollections = defineCollections('logs', [
  logChunksCollection,
  auditAnchorsCollection,
  errorsCollection,
  opsHoursCollection,
  opsDailyCollection,
  opsWakesCollection,
  opsBackupsCollection,
  leasesCollection,
  migrationsCollection,
]);
