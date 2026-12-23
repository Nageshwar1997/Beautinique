import { outboxCollection, timersCollection } from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import {
  areaSwitchesCollection,
  hubsCollection,
  staffPlansCollection,
  warehousesCollection,
} from './areas.ts';
import { areaSettingsCollection } from './delivery.ts';
import { locationImportPartsCollection, locationImportsCollection } from './imports.ts';
import { legalChecklistsCollection } from './legal.ts';
import {
  districtsCollection,
  pincodesCollection,
  statesCollection,
  subDistrictsCollection,
} from './places.ts';
import { waitlistCollection } from './waitlist-store.ts';

/**
 * The logistics database (TASK 10 §5): the location master and its imports, the areas' switches,
 * hubs, warehouses and staff list (D-529), their delivery settings (D-538), the waitlist and the
 * states' legal checklists (D-541), and the platform collections (docs/ARCHITECTURE.md §10.2) of
 * the release step, of the ticker (its timers, and the jobs a queue lost) and of the outbox.
 */
export const logisticsCollections = defineCollections('logistics', [
  statesCollection,
  districtsCollection,
  subDistrictsCollection,
  pincodesCollection,
  locationImportsCollection,
  locationImportPartsCollection,
  areaSwitchesCollection,
  hubsCollection,
  warehousesCollection,
  staffPlansCollection,
  areaSettingsCollection,
  waitlistCollection,
  legalChecklistsCollection,
  outboxCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
