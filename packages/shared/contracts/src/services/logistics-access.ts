// logistics's permissions, in a file of their own: a staff app's first load has these without the
// service's routes and forms (D-506).
import { definePermission } from '../permission.ts';

/** Reading the location master and its imports: the owner's now; area roles come with ST-5 of identity. */
const locationRead = definePermission({
  name: 'logistics.location.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** Starting an import, sending its parts and its dry run (D-528): Master's, never a sub-role's. */
const locationImport = definePermission({
  name: 'logistics.location.import',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Applying a dry run (D-528 rule 3): with a fresh code, as in D-185's list. */
const locationApply = definePermission({
  name: 'logistics.location.apply',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** Reading the areas, their switches, hubs and warehouses, and the staff list (D-529). */
const areaRead = definePermission({
  name: 'logistics.area.read',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** A state's switch (D-015): Master's, with a fresh code (D-185). */
const stateSwitch = definePermission({
  name: 'logistics.state.switch',
  scope: 'state',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A district's switch (D-015): its Super Admin's, and a role above. */
const districtSwitch = definePermission({
  name: 'logistics.district.switch',
  scope: 'district',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A sub-district's switch, which is its hub's too (D-529 rule 1): its Admin's, and a role above. */
const subDistrictSwitch = definePermission({
  name: 'logistics.sub_district.switch',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A district's main warehouse and its roster (D-529 rules 2 and 3): Super Admin now, Logistics Head too in phase 6. */
const warehouseManage = definePermission({
  name: 'logistics.warehouse.manage',
  scope: 'district',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** A sub-district's hub and its roster (D-529 rules 2 and 3): Admin now, Logistics Head too in phase 6. */
const hubManage = definePermission({
  name: 'logistics.hub.manage',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/** The one staff list (D-022): only Master changes it, with a fresh code (D-529 rule 4). */
const staffPlanChange = definePermission({
  name: 'logistics.staff_plan.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * An area's delivery settings (D-538 rule 5): Master's now, the Logistics Head's too in phase 6;
 * with the reason and a fresh code (D-185).
 */
const deliverySettingsChange = definePermission({
  name: 'logistics.delivery_settings.change',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * "Looks right" on a pincode in the data of the Admin's sub-district (D-531 rule 5), and "Look
 * again", which takes it back (D-536): each kept in the audit trail, with no code.
 */
const pincodeLook = definePermission({
  name: 'logistics.pincode.look',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/**
 * A pincode's primary in a state, among its data's sub-districts there, or an unmapped one on the
 * Admin's own sub-district (D-531 rule 5, D-534 rule 3): with the reason and a fresh code (D-185).
 */
const pincodePrimary = definePermission({
  name: 'logistics.pincode.primary',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * A primary outside the pincode's data (D-531 rule 5, D-534 rule 4): a Super Admin in their
 * district, Master in any state; with the reason and a fresh code.
 */
const pincodeOverride = definePermission({
  name: 'logistics.pincode.override',
  scope: 'district',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** A person's own waitlist (D-541 rule 1): the pincodes they want delivery to. */
const waitlistManage = definePermission({
  name: 'logistics.waitlist.manage',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: false,
});

/** How many wait, and where: Master's look at what to open next (D-541 rule 4). */
const waitlistRead = definePermission({
  name: 'logistics.waitlist.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/**
 * A state's page and its legal checklist (D-541 rules 7 and 8): its State Admin's, and a role above.
 * The app shows "State" to who holds it, since only a state-wide scope reaches it.
 */
const legalManage = definePermission({
  name: 'logistics.legal.manage',
  scope: 'state',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

export const logisticsPermissions = Object.freeze({
  locationRead,
  locationImport,
  locationApply,
  areaRead,
  stateSwitch,
  districtSwitch,
  subDistrictSwitch,
  warehouseManage,
  hubManage,
  staffPlanChange,
  deliverySettingsChange,
  pincodeLook,
  pincodePrimary,
  pincodeOverride,
  waitlistManage,
  waitlistRead,
  legalManage,
});
