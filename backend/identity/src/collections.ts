import { outboxCollection } from '@beautinique/backend-events';
import {
  defineCollections,
  leasesCollection,
  migrationsCollection,
} from '@beautinique/backend-mongo';

import { accountsCollection } from './accounts.ts';
import { allowlistCollection } from './allowlist.ts';
import { codeCountsCollection, codesCollection } from './codes.ts';
import { credentialsCollection } from './credentials.ts';
import { signInFailuresCollection, signInLocksCollection } from './lockout.ts';

/**
 * The identity database in its first PR (TASK 08 §3.9): the accounts, the allowlist, the
 * passwords, the codes and their counts, the sign-in locks, and the platform collections of the
 * audit events' outbox, the dispatcher's lease and the release step (docs/ARCHITECTURE.md §10.2).
 * Sessions, devices and the authenticator join with their subtasks.
 */
export const identityCollections = defineCollections('identity', [
  accountsCollection,
  allowlistCollection,
  credentialsCollection,
  codesCollection,
  codeCountsCollection,
  signInFailuresCollection,
  signInLocksCollection,
  outboxCollection,
  leasesCollection,
  migrationsCollection,
]);
