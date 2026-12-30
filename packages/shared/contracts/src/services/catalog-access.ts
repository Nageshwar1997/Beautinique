// What the gateway's and audit's contracts take from catalog's, in a file of its own: Master's first
// load has these without the forms of a seller's application (D-506).
import { defineAuditActions } from '../audit.ts';
import { definePermission } from '../permission.ts';

/** A seller's own application: only the account's own (SR-034, D-551 rule 3). */
const applicationManage = definePermission({
  name: 'catalog.application.manage',
  scope: 'self',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Approving or rejecting a seller (D-084 rule 1): one team for all of India. No role has it yet (D-552 rule 2). */
const sellerDecide = definePermission({
  name: 'catalog.seller.decide',
  scope: 'national',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Changing catalog's settings from Master (SR-043, D-522). */
const settingsChange = definePermission({
  name: 'catalog.settings.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

export const catalogPermissions = Object.freeze({
  applicationManage,
  sellerDecide,
  settingsChange,
});

/** The actions of catalog that audit keeps (D-486 rule 4, SR-076). */
export const catalogAuditActions = defineAuditActions('catalog', {
  'application.sent': {
    description: 'A seller sent their application to Seller Ops.',
    shown: ['status', 'agreementVersion'],
  },
  'application.takenBack': {
    description: 'A seller took their application back before it was answered.',
    shown: ['status'],
  },
  'application.approved': {
    description: 'An application was approved: its seller and its brand are made.',
    shown: ['status', 'sellerId'],
  },
  'application.rejected': {
    description: 'An application was sent back, with the sections to put right.',
    shown: ['status', 'sections'],
  },
  'setting.changed': {
    description: 'A setting of catalog was changed from Master, with the reason.',
    shown: ['value', 'usesDefault'],
  },
});
