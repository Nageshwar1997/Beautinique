// The gateway's permissions, in a file of their own: Master's first load has these without the ops
// page and the settings (D-506).
import { definePermission } from '../permission.ts';

/** The ops page (D-508): the owner and the Head of Operations. */
const opsStatusRead = definePermission({
  name: 'gateway.ops_status.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** A dead letter or a failed timer tried again, one at a time (D-508): the same two. */
const deadLetterRetry = definePermission({
  name: 'gateway.dead_letter.retry',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** The day of the last backup, written by hand (D-508, docs/OPERATIONS.md §7 rule 6): the owner. */
const backupRecord = definePermission({
  name: 'gateway.backup.record',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** The kill switches and their state (SR-009, D-521): the owner's. */
const killSwitchRead = definePermission({
  name: 'gateway.kill_switch.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Turning a kill switch on or off: the owner's, with a fresh step-up (D-185). */
const killSwitchChange = definePermission({
  name: 'gateway.kill_switch.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * The settings and their values (SR-043, D-522): the owner's, with no code. Changing one is its
 * own service's permission, which the service checks (`<service>.settings.change`).
 */
const settingsRead = definePermission({
  name: 'gateway.settings.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

export const gatewayPermissions = Object.freeze({
  opsStatusRead,
  deadLetterRetry,
  backupRecord,
  killSwitchRead,
  killSwitchChange,
  settingsRead,
});
