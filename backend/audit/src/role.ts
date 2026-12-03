// The custom role of the audit app user (D-486 rule 1, AC-AUDIT-3): the one list of what it may do,
// collection by collection. The containers' tests make the role and its user from it; on Atlas the
// owner makes the role from it (docs/OWNER_TASKS.md).

/** The role's name on the audit cluster. */
export const AUDIT_APP_ROLE = 'bqAuditApp';

export type RoleAction = 'find' | 'insert' | 'update' | 'remove';

/**
 * What the app user may do on each collection. The entries, the days, the chunks, the security
 * events and the records of events taken are only added and read; old ones go by TTL. The timers and
 * the dead letters are updated by the platform's helpers, and the leases are also removed.
 */
export const AUDIT_APP_PRIVILEGES: Readonly<Record<string, readonly RoleAction[]>> = Object.freeze({
  audit_entries: ['find', 'insert'],
  audit_days: ['find', 'insert'],
  audit_chunks: ['find', 'insert'],
  security_events: ['find', 'insert'],
  processed_events: ['find', 'insert'],
  timers: ['find', 'insert', 'update'],
  dead_letters: ['find', 'insert', 'update'],
  leases: ['find', 'insert', 'update', 'remove'],
  migrations: ['find'],
});

/** The privileges as `createRole` takes them, on the database `db`. */
export function auditAppPrivileges(db: string) {
  return Object.entries(AUDIT_APP_PRIVILEGES).map(([collection, actions]) => ({
    resource: { db, collection },
    actions: [...actions],
  }));
}
