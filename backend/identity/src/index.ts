// The identity service as the gateway joins it (docs/tasks/08-identity/TASK.md, D-488). Another
// service imports only `@beautinique/service-identity/facade` (docs/RULES.md CR-13).
export { ACCOUNT_FAMILIES, familyOf, type AccountFamily } from './accounts.ts';
export { identityCollections } from './collections.ts';
export { identityConfig, loadIdentityConfig, type IdentityKeys } from './config.ts';
export { normalizeEmail } from './email.ts';
export { LEAK_CHECKS } from './leak-check.ts';
export {
  createIdentityService,
  IDENTITY_SUBSCRIPTIONS,
  LEAK_CHECK_FAKE,
  leakCheckOf,
  openIdentityService,
  type IdentityService,
  type IdentityServiceOptions,
  type OpenIdentityDeps,
} from './service.ts';
export {
  createSessionCache,
  noSessionCache,
  SESSION_CACHE_PREFIX,
  SESSION_CACHE_TTL_MS,
  type CacheClient,
  type SessionCache,
} from './session-cache.ts';
export { codeSettings, lockSettings, storeStaffSettings } from './settings.ts';
