import { timersCollection } from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import { assetsCollection, unknownFilesCollection, uploadDaysCollection } from './records.ts';

/**
 * The media database (TASK 06 §5): the files' records, the accounts' upload days, the weekly
 * match's marks, and the platform collections (docs/ARCHITECTURE.md §10.2) of the release step and
 * of the ticker (the retention jobs' timers, and the encodes a queue lost).
 */
export const mediaCollections = defineCollections('media', [
  assetsCollection,
  uploadDaysCollection,
  unknownFilesCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
