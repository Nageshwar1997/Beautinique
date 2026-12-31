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

/**
 * Reading the sellers' applications (D-553 rules 3 to 5): Seller Ops for all of India, and Master,
 * who sees what each form says and never opens a document.
 */
const sellerRead = definePermission({
  name: 'catalog.seller.read',
  scope: 'national',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Opening a document of an application: Seller Ops alone, and audited each time (D-552 rule 8). */
const documentOpen = definePermission({
  name: 'catalog.document.open',
  scope: 'national',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Approving or rejecting a seller, and the GSTIN of one more state (D-084 rule 1, D-553 rule 3): one team for all of India. */
const sellerDecide = definePermission({
  name: 'catalog.seller.decide',
  scope: 'national',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Answering an appeal (D-084 rule 3, D-553 rule 6): the Lead's, and never of their own rejection. */
const appealAnswer = definePermission({
  name: 'catalog.appeal.answer',
  scope: 'national',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * An approved seller's own record, for its own people (SR-034, D-553 rule 7). Without an authenticator:
 * three of the store's roles sign in with a code by email (D-554 rule 4), and the record has only what
 * the business is, its brands, its states and their GSTINs.
 */
const storeRead = definePermission({
  name: 'catalog.store.read',
  scope: 'seller',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: false,
});

/** Sending the GSTIN of one more state for the store (D-553 rule 10): the Account Owner's. */
const storeStateAdd = definePermission({
  name: 'catalog.store_state.add',
  scope: 'seller',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * Reading and changing who customers reach at an approved store (D-554 rule 1): at once, with an audit
 * entry. The Account Owner's: the name and the phone in it are of a person.
 */
const storeContactsChange = definePermission({
  name: 'catalog.store_contacts.change',
  scope: 'seller',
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
  sellerRead,
  documentOpen,
  sellerDecide,
  appealAnswer,
  storeRead,
  storeStateAdd,
  storeContactsChange,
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
  'document.opened': {
    description: 'A document of a seller was opened by Seller Ops.',
    shown: ['kind', 'documentId'],
  },
  'appeal.sent': {
    description: 'A seller appealed the answer to their application.',
    shown: ['appeal'],
  },
  'appeal.takenBack': {
    description: 'A seller took their appeal back before it was answered.',
    shown: ['appeal'],
  },
  'appeal.answered': {
    description: 'An appeal was answered: the seller is made, or the answer stays.',
    shown: ['appeal', 'status', 'sellerId'],
  },
  'storeState.sent': {
    description: 'A seller sent the GSTIN of one more state to Seller Ops.',
    shown: ['state', 'status'],
  },
  'storeState.takenBack': {
    description: 'A seller took the GSTIN of one more state back before it was answered.',
    shown: ['state', 'status'],
  },
  'storeState.approved': {
    description: 'The GSTIN of one more state was approved: the state is on the store.',
    shown: ['state', 'status'],
  },
  'storeState.rejected': {
    description: 'The GSTIN of one more state was sent back, with a reason.',
    shown: ['state', 'status', 'reason'],
  },
  'storeContacts.changed': {
    description:
      'An Account Owner changed who customers reach at their store: which part, and never a name, an email or a phone.',
    shown: [],
  },
  'store.closed': {
    description:
      'A store closed with its owner’s account: its brand and its GSTINs are free, and its files stay their years.',
    shown: ['status'],
  },
  'setting.changed': {
    description: 'A setting of catalog was changed from Master, with the reason.',
    shown: ['value', 'usesDefault'],
  },
});
