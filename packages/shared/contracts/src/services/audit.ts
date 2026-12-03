// The audit service's side of the contracts (docs/tasks/05-audit/TASK.md, D-486): the services whose
// actions audit keeps. Each service gives its list with `defineAuditActions` in its own contract
// file and joins it here; audit takes in the `<service>.audit.recorded` event of each one.
import type { AuditActions } from '../audit.ts';
import type { Service } from '../constants/services.ts';

/** The services that write `<service>.audit.recorded`, one list each. Identity is the first to join. */
export const AUDIT_PRODUCERS: readonly AuditActions<Service>[] = Object.freeze([]);
