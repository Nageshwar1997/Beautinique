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

import {
  applicationsCollection,
  brandsCollection,
  closedSellersCollection,
  sellerDocumentsCollection,
  sellersCollection,
  storeStatesCollection,
} from './records.ts';

/**
 * The catalog database (TASK 11 §4, D-552): the applications of sellers with their documents, the
 * sellers that were approved with their brands and their new states (D-553), what stays of the closed
 * stores and the sealed copies of the rest (D-554 rule 13), its settings (D-522), and the platform
 * collections of its events' outbox, its inbox, the daily job's timers, the leases and the release
 * step (docs/ARCHITECTURE.md §10.2).
 */
export const catalogCollections = defineCollections('catalog', [
  applicationsCollection,
  sellerDocumentsCollection,
  sellersCollection,
  brandsCollection,
  storeStatesCollection,
  closedSellersCollection,
  sealedRecordsCollection,
  settingsCollection,
  outboxCollection,
  processedEventsCollection,
  deadLettersCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
