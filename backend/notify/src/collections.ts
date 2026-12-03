import { timersCollection } from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import { emailDayCountsCollection, emailJobsCollection } from './email/records.ts';

/**
 * The notify database (TASK 07 §5): the emails' records and the days' counts, and the platform
 * collections of the release step, the ticker's leases and its timers (docs/ARCHITECTURE.md §10.2).
 * The inbox, the push subscriptions and the digests join with their subtasks.
 */
export const notifyCollections = defineCollections('notify', [
  emailJobsCollection,
  emailDayCountsCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
