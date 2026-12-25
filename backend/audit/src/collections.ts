import {
  deadLettersCollection,
  processedEventsCollection,
  timersCollection,
} from '@beautinique/backend-events';
import {
  defineCollection,
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';
import { AUDIT_FRESH_DAYS } from '@beautinique/shared-contracts';

export const AUDIT_ENTRIES = 'audit_entries';
export const SECURITY_EVENTS = 'security_events';
export const AUDIT_DAYS = 'audit_days';
export const AUDIT_CHUNKS = 'audit_chunks';

/**
 * How old a closed day is before its entries go into a gzip chunk (docs/ARCHITECTURE.md §10.8 rule
 * 3, D-487): a constant of the code, changed only with a release (`npm run db:release -- audit`).
 */
export const CHUNK_AGE_DAYS = 30;

/** How long an entry is kept as it is: 15 days after its day's chunk is due (D-487). */
export const ENTRY_TTL_DAYS = AUDIT_FRESH_DAYS;

/** How long a security event is kept: 1 year (D-194, SR-100). */
export const SECURITY_EVENT_TTL_DAYS = 365;

const DAY_SECONDS = 24 * 60 * 60;

const ID = { bsonType: 'string', minLength: 1, maxLength: 64 };
const ID_OR_NULL = { bsonType: ['string', 'null'], minLength: 1, maxLength: 64 };

/**
 * One audited action, or one denied call (docs/tasks/05-audit/TASK.md §3 rules 1 and 2, AC-AUDIT-6):
 * who, by which role, in which app and session; what, on which thing, in which scope; the changes
 * (hidden but for the shown fields), the reason, the result, the IP, the browser, the request, when
 * it happened and when audit wrote it, and the hash of all of it. The app user may only insert and
 * find (D-486 rule 1): an entry never changes.
 */
export const auditEntriesCollection = defineCollection({
  name: AUDIT_ENTRIES,
  retention: 'book',
  schema: {
    bsonType: 'object',
    required: [
      'eventId',
      'service',
      'action',
      'permission',
      'actor',
      'result',
      'changes',
      'occurredAt',
      'recordedAt',
      'contentHash',
    ],
    properties: {
      eventId: ID_OR_NULL,
      service: ID,
      action: { bsonType: 'string', minLength: 1, maxLength: 128 },
      permission: { bsonType: ['string', 'null'], minLength: 1, maxLength: 128 },
      actor: { bsonType: ['object', 'null'] },
      result: { enum: ['succeeded', 'denied'] },
      changes: { bsonType: 'array', maxItems: 100 },
      occurredAt: { bsonType: 'date' },
      recordedAt: { bsonType: 'date' },
      contentHash: { bsonType: 'string', pattern: '^[0-9a-f]{64}$' },
    },
  },
  indexes: [
    // Descending: a database of the first release has `recordedAt_1`, and two indexes may not
    // share a key, so one release makes this one and drops that one.
    {
      name: 'recordedAt_ttl',
      key: { recordedAt: -1 },
      expireAfterSeconds: ENTRY_TTL_DAYS * DAY_SECONDS,
    },
    // The order of a day's chain, and of a page that is read (the newest first).
    { name: 'recordedAt_1__id_1', key: { recordedAt: 1, _id: 1 } },
    { name: 'requestId_1', key: { requestId: 1 } },
  ],
  // The chunk job puts a day in `audit_chunks` after CHUNK_AGE_DAYS; the TTL comes 15 days later.
  expiry: { ttlIndex: 'recordedAt_ttl' },
  accountDelete: {
    none: 'An audit entry is kept for its legal time (D-194, SR-076): it holds ids, and the fields that are not shown only by name.',
  },
});

/**
 * One security event, or the count of one kind from one network and account in one minute
 * (SR-100 rule 2, D-486 rule 5). Kept 1 year by TTL (D-194).
 */
export const securityEventsCollection = defineCollection({
  name: SECURITY_EVENTS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['kind', 'counted', 'count', 'firstAt', 'lastAt', 'recordedAt'],
    properties: {
      kind: { bsonType: 'string', minLength: 1, maxLength: 128 },
      counted: { bsonType: 'bool' },
      count: { bsonType: 'int', minimum: 1 },
      accountId: ID_OR_NULL,
      firstAt: { bsonType: 'date' },
      lastAt: { bsonType: 'date' },
      recordedAt: { bsonType: 'date' },
    },
  },
  indexes: [
    {
      name: 'recordedAt_ttl',
      key: { recordedAt: 1 },
      expireAfterSeconds: SECURITY_EVENT_TTL_DAYS * DAY_SECONDS,
    },
    { name: 'recordedAt_1__id_1', key: { recordedAt: 1, _id: 1 } },
  ],
  expiry: { ttlIndex: 'recordedAt_ttl' },
  accountDelete: {
    none: 'A security event is kept for its 1 year (D-194, SR-100): it holds ids, and goes by TTL.',
  },
});

const DAY = { bsonType: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' };
const SHA256 = { bsonType: 'string', pattern: '^[0-9a-f]{64}$' };
const COUNT = { bsonType: ['int', 'long'], minimum: 0 };

/**
 * One closed IST day of the chain (D-486 rule 6): its count, the hash of the day before, and its own
 * hash over that, the day, the count and each entry's hash in order. Only added and read.
 */
export const auditDaysCollection = defineCollection({
  name: AUDIT_DAYS,
  retention: 'book',
  schema: {
    bsonType: 'object',
    required: ['day', 'count', 'previousHash', 'hash', 'closedAt'],
    properties: {
      day: DAY,
      count: COUNT,
      previousHash: SHA256,
      hash: SHA256,
      closedAt: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'day_unique', key: { day: 1 }, unique: true }],
  expiry: {
    never:
      'A day of the chain is a few bytes, kept as long as the entries it holds together (D-194).',
  },
  accountDelete: { none: 'A day holds a day, a count and hashes: no account.' },
});

/**
 * An old day's entries as gzip JSON lines (docs/ARCHITECTURE.md §10.8 rule 3, D-487): parts
 * `0..n-1`, each with its SHA-256, and then the part `done`, written once the parts were read back
 * and gave the day's hash again. Only added and read.
 */
export const auditChunksCollection = defineCollection({
  name: AUDIT_CHUNKS,
  retention: 'book',
  schema: {
    bsonType: 'object',
    required: ['day', 'part', 'count', 'chunkedAt'],
    properties: {
      day: DAY,
      part: { bsonType: ['int', 'string'] },
      count: COUNT,
      chunkedAt: { bsonType: 'date' },
    },
    oneOf: [
      {
        required: ['sha256', 'data'],
        properties: {
          part: { bsonType: 'int', minimum: 0 },
          sha256: SHA256,
          data: { bsonType: 'binData' },
        },
      },
      {
        required: ['parts'],
        properties: { part: { enum: ['done'] }, parts: COUNT },
      },
    ],
  },
  indexes: [{ name: 'day_1_part_1', key: { day: 1, part: 1 }, unique: true }],
  expiry: {
    never:
      'The chunks are the audit entries for their legal time (D-194); the TTL takes only the entries that are in them.',
  },
  accountDelete: {
    none: 'A chunk holds audit entries, kept for their legal time (D-194, SR-076).',
  },
});

/** The audit database: its entries, days, chunks and security events, and the platform's collections. */
export const auditCollections = defineCollections('audit', [
  auditEntriesCollection,
  auditDaysCollection,
  auditChunksCollection,
  securityEventsCollection,
  timersCollection,
  processedEventsCollection,
  deadLettersCollection,
  leasesCollection,
  migrationsCollection,
]);
