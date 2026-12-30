// notify's permissions, in a file of their own: an app's first load has these without the inbox and the
// alerts (D-506).
import { definePermission } from '../permission.ts';

/** A person reads their own inbox, in any app. */
const inboxRead = definePermission({
  name: 'notify.inbox.read',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

/** The owner's ops box: the owner and the Head of Operations (D-142 rule 6, D-483). */
const opsInboxRead = definePermission({
  name: 'notify.ops_inbox.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** The owner's security box (SR-078, D-483). */
const securityInboxRead = definePermission({
  name: 'notify.security_inbox.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** This device gets the alerts of the boxes its account reads, by browser push (SR-101, D-401). */
const alertDeviceManage = definePermission({
  name: 'notify.alert_device.manage',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * A person's own news by browser push, on the browser they are signed in on (SR-074, D-541 rule 2):
 * the subscription is bound to the session, and goes with it.
 */
const pushManage = definePermission({
  name: 'notify.push.manage',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * Turning off the alerts of another device of the account, such as a lost phone (SR-101, D-535):
 * with a fresh step-up, so a stolen session cannot silence the owner's own devices.
 */
const alertDeviceRemove = definePermission({
  name: 'notify.alert_device.remove',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * Changing notify's settings from Master (SR-043, D-522): the day's email caps, the alerts' repeat
 * and the inboxes' days. With a fresh step-up, never a sub-role's.
 */
const settingsChange = definePermission({
  name: 'notify.settings.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

export const notifyPermissions = Object.freeze({
  inboxRead,
  opsInboxRead,
  securityInboxRead,
  pushManage,
  alertDeviceManage,
  alertDeviceRemove,
  settingsChange,
});
