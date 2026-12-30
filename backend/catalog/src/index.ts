// The catalog service (docs/tasks/11-catalog/TASK.md): the module the gateway joins, and what its
// tests and the laptop's commands use.
export { catalogCollections } from './collections.ts';
export { catalogConfig, loadCatalogConfig, SERVICE_DIR, type CatalogKeys } from './config.ts';
export type { CatalogLogger } from './logger.ts';
export { catalogRegistrations, type CatalogRoutesOptions } from './routes.ts';
export {
  CATALOG_POOL_SIZE,
  CATALOG_SUBSCRIPTIONS,
  createCatalogService,
  openCatalogService,
  type CatalogService,
  type CatalogServiceOptions,
  type OpenCatalogDeps,
} from './service.ts';
