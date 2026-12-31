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

import { assetsCollection, unknownFilesCollection, uploadDaysCollection } from './records.ts';

/**
 * The media database (TASK 06 §5): the files' records, the accounts' upload days, the weekly
 * match's marks, and the platform collections (docs/ARCHITECTURE.md §10.2) of the release step, of
 * the ticker (the retention jobs' timers, and the encodes a queue lost), of the kill switches'
 * settings and of their audit events' outbox (D-521), and of its inbox (D-554 rule 12).
 */
export const mediaCollections = defineCollections('media', [
  assetsCollection,
  uploadDaysCollection,
  unknownFilesCollection,
  settingsCollection,
  outboxCollection,
  processedEventsCollection,
  deadLettersCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
