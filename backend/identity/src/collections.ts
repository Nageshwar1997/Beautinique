import { sealedRecordsCollection } from '@beautinique/backend-crypto/mongo';
import {
  deadLettersCollection,
  outboxCollection,
  processedEventsCollection,
  settingsCollection,
  timersCollection,
} from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import { accountsCollection } from './accounts.ts';
import { allowlistCollection } from './allowlist.ts';
import { authenticatorsCollection } from './authenticators.ts';
import { closedAccountsCollection, closedEmailsCollection } from './closed-accounts.ts';
import { codeCountsCollection, codesCollection } from './codes.ts';
import { consentsCollection } from './consents.ts';
import { credentialsCollection } from './credentials.ts';
import { devicesCollection } from './devices.ts';
import {
  grantsCollection,
  nationalGrantsCollection,
  rolesCollection,
  sellerGrantsCollection,
  storeGrantsCollection,
  storeLimitsCollection,
  subRoleGrantsCollection,
} from './grant-records.ts';
import {
  invitesCollection,
  nationalInvitesCollection,
  storeInvitesCollection,
  subRoleInvitesCollection,
} from './invite-records.ts';
import { knownBrowsersCollection } from './known-browsers.ts';
import { signInFailuresCollection, signInLocksCollection } from './lockout.ts';
import { policyVersionsCollection } from './policies.ts';
import { sessionsCollection } from './sessions.ts';
import { setupTokensCollection } from './setup.ts';
import { signInTicketsCollection } from './sign-in.ts';
import { signUpsCollection } from './sign-up.ts';

/**
 * The identity database (TASK 08 §3.9 to §3.11): the accounts, the allowlist, the passwords, the
 * codes and their counts, the sign-in locks, the sign-in's tickets, the sign-ups under way with the
 * consents they end in (D-551), the versions of the policies (D-552), the devices, the sessions, the authenticators, the setup tokens, the
 * staff's invites (D-545), the roles and the grants, the sub-roles' own grants and invites (D-546),
 * those for all of India, the roles of the sellers' people in their stores (D-553), those that the
 * stores' owners give with their invites and limits, and the browsers that an account with no
 * authenticator signed in from (D-554), the ids of the closed accounts with where their last email
 * goes, the sealed copies of the legal hold, its settings (D-522), and the platform collections of the audit events' outbox, its inbox of the others'
 * events, the daily job's timers, the leases and the release step (docs/ARCHITECTURE.md §10.2).
 */
export const identityCollections = defineCollections('identity', [
  accountsCollection,
  allowlistCollection,
  credentialsCollection,
  codesCollection,
  codeCountsCollection,
  signInFailuresCollection,
  signInLocksCollection,
  signInTicketsCollection,
  signUpsCollection,
  consentsCollection,
  policyVersionsCollection,
  devicesCollection,
  knownBrowsersCollection,
  sessionsCollection,
  authenticatorsCollection,
  setupTokensCollection,
  invitesCollection,
  subRoleInvitesCollection,
  nationalInvitesCollection,
  storeInvitesCollection,
  rolesCollection,
  grantsCollection,
  subRoleGrantsCollection,
  nationalGrantsCollection,
  sellerGrantsCollection,
  storeGrantsCollection,
  storeLimitsCollection,
  closedAccountsCollection,
  closedEmailsCollection,
  sealedRecordsCollection,
  settingsCollection,
  outboxCollection,
  processedEventsCollection,
  deadLettersCollection,
  timersCollection,
  leasesCollection,
  migrationsCollection,
]);
