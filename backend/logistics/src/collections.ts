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
import {
  districtsCollection,
  pincodesCollection,
  statesCollection,
  subDistrictsCollection,
} from './places.ts';

/**
 * The logistics database (TASK 10 §5): the location master and its imports, the areas' switches,
 * hubs, warehouses and staff list (D-529), their delivery settings (D-538), and the platform
 * collections (docs/ARCHITECTURE.md §10.2) of the release step, of the ticker (the jobs a queue
 * lost) and of the import's audit events' outbox (D-528 rule 3).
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
  outboxCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
