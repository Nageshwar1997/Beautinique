import { sealedRecordsCollection } from '@beautinique/backend-crypto/mongo';
import {
  deadLettersCollection,
  outboxCollection,
  processedEventsCollection,
  settingsCollection,
  timersCollection,
} from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import { emailDayCountsCollection, emailJobsCollection } from './email/records.ts';
import { inboxCollection, inboxReadsCollection } from './inbox/records.ts';
import { staffShortsCollection } from './notices/staff-short.ts';
import { pushSubscriptionsCollection } from './push/subscriptions.ts';

/**
 * The notify database (TASK 07 §5): the emails' records and the days' counts, the inbox with the
 * owner's boxes and their reads, the push subscriptions of the alert devices and of people's own
 * browsers, the places short of staff that are still to be told (D-549), the sealed copies of the
 * closed accounts (D-554 rule 12), its settings (D-522), and the platform collections of its audit events' outbox, its inbox of the others' events, the release
 * step, the ticker's leases and its timers (docs/ARCHITECTURE.md §10.2). The digests join with their
 * subtask.
 */
export const notifyCollections = defineCollections('notify', [
  emailJobsCollection,
  emailDayCountsCollection,
  inboxCollection,
  inboxReadsCollection,
  pushSubscriptionsCollection,
  staffShortsCollection,
  sealedRecordsCollection,
  settingsCollection,
  outboxCollection,
  processedEventsCollection,
  deadLettersCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
