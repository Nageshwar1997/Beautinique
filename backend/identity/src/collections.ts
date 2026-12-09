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
import { devicesCollection } from './devices.ts';
import { signInFailuresCollection, signInLocksCollection } from './lockout.ts';
import { sessionsCollection } from './sessions.ts';
import { signInTicketsCollection } from './sign-in.ts';

/**
 * The identity database (TASK 08 §3.9, §3.10): the accounts, the allowlist, the passwords, the
 * codes and their counts, the sign-in locks, the sign-in's tickets, the devices and the sessions,
 * and the platform collections of the audit events' outbox, the dispatcher's lease and the release
 * step (docs/ARCHITECTURE.md §10.2). The authenticator joins with its subtask.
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
  devicesCollection,
  sessionsCollection,
  outboxCollection,
  leasesCollection,
  migrationsCollection,
]);
