import {
  outboxCollection,
  settingsCollection,
  timersCollection,
} from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import {
  applicationsCollection,
  brandsCollection,
  sellerDocumentsCollection,
  sellersCollection,
  storeStatesCollection,
} from './records.ts';

/**
 * The catalog database (TASK 11 §4, D-552): the applications of sellers with their documents, the
 * sellers that were approved with their brands and their new states (D-553), its settings (D-522), and the platform collections of
 * its events' outbox, the daily job's timers, the leases and the release step
 * (docs/ARCHITECTURE.md §10.2).
 */
export const catalogCollections = defineCollections('catalog', [
  applicationsCollection,
  sellerDocumentsCollection,
  sellersCollection,
  brandsCollection,
  storeStatesCollection,
  settingsCollection,
  outboxCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
