import { deadLettersCollection, processedEventsCollection } from '@beautinique/backend-events';
import {
  defineCollection,
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

export const AUDIT_ENTRIES = 'audit_entries';
export const SECURITY_EVENTS = 'security_events';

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
  indexes: [{ name: 'recordedAt_1', key: { recordedAt: 1 } }],
  expiry: {
    job: "Audit's chunk job (docs/tasks/05-audit/TASK.md §3 rule 7, ST-4): an old day goes into a gzip chunk, and only then its entries go, by a TTL from the chunk's age.",
  },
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
  ],
  expiry: { ttlIndex: 'recordedAt_ttl' },
  accountDelete: {
    none: 'A security event is kept for its 1 year (D-194, SR-100): it holds ids, and goes by TTL.',
  },
});

/** The audit database: its entries and security events, and the platform collections it uses. */
export const auditCollections = defineCollections('audit', [
  auditEntriesCollection,
  securityEventsCollection,
  processedEventsCollection,
  deadLettersCollection,
  leasesCollection,
  migrationsCollection,
]);
