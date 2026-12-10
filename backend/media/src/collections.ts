import { defineCollections, migrationsCollection } from '@beautinique/backend-mongo';

import { assetsCollection, uploadDaysCollection } from './records.ts';

/**
 * The media database (TASK 06 §5): the files' records, the accounts' upload days, and the release
 * step's platform collection (docs/ARCHITECTURE.md §10.2). The retention jobs' timers and leases join
 * with ST-5.
 */
export const mediaCollections = defineCollections('media', [
  assetsCollection,
  uploadDaysCollection,
  migrationsCollection,
]);
