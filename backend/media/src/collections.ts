import { timersCollection } from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import { assetsCollection, uploadDaysCollection } from './records.ts';

/**
 * The media database (TASK 06 §5): the files' records, the accounts' upload days, and the platform
 * collections (docs/ARCHITECTURE.md §10.2) of the release step and of the ticker, which puts back the
 * encodes a queue lost (its timers, the retention jobs', join with ST-5).
 */
export const mediaCollections = defineCollections('media', [
  assetsCollection,
  uploadDaysCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
