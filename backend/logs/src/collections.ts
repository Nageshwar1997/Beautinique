import {
  defineCollection,
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

export const LOG_CHUNKS = 'log_chunks';
export const AUDIT_ANCHORS = 'audit_anchors';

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

/** The logs database: its chunks, the audit anchors, and the platform collections of the release step. */
export const logsCollections = defineCollections('logs', [
  logChunksCollection,
  auditAnchorsCollection,
  leasesCollection,
  migrationsCollection,
]);
