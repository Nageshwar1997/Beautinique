// The logistics service (docs/tasks/10-logistics/TASK.md): the module the gateway joins, and what
// its tests and the laptop's commands use.
export { logisticsCollections } from './collections.ts';
export { loadLogisticsConfig, logisticsConfig, SERVICE_DIR, type LogisticsKeys } from './config.ts';
export {
  assembleParts,
  dryRun,
  samePincode,
  type LocationRows,
  type MasterNow,
  type RowCounts,
} from './dry-run.ts';
export {
  APPLY_BATCH,
  APPLY_ROWS_PER_SECOND,
  applyPlan,
  createImports,
  importView,
  LOCATION_IMPORT_PARTS,
  LOCATION_IMPORTS,
  type ApplyAsk,
  type ApplyStep,
  type ImportRecord,
  type Imports,
  type ImportsOptions,
  type StartImport,
} from './imports.ts';
export type { LogisticsLogger } from './logger.ts';
export type { OpenWorkSource } from './open-work.ts';
export {
  DISTRICTS,
  PINCODES,
  PRIMARY_BY,
  STATES,
  SUB_DISTRICTS,
  type DistrictRecord,
  type FormerName,
  type PincodeRecord,
  type PrimaryBy,
  type StateRecord,
  type SubDistrictRecord,
} from './places.ts';
export { logisticsRegistrations, type LogisticsRoutesOptions } from './routes.ts';
export {
  createLogisticsService,
  LOGISTICS_POOL_SIZE,
  LOGISTICS_SUBSCRIPTIONS,
  openLogisticsService,
  type LogisticsService,
  type LogisticsServiceOptions,
  type OpenLogisticsDeps,
} from './service.ts';
