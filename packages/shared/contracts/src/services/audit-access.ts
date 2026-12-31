// audit's permissions, in a file of their own: Master's first load has these without the lists of the
// audited actions of every service (D-506).
import { definePermission } from '../permission.ts';

/** Reading the audit entries (D-486 rule 9): the owner's, with the authenticator and a fresh step-up. */
const entriesRead = definePermission({
  name: 'audit.entries.read',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** Reading the security events (SR-100 rule 2), as the entries. */
const securityEventsRead = definePermission({
  name: 'audit.security_events.read',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

export const auditPermissions = Object.freeze({ entriesRead, securityEventsRead });
