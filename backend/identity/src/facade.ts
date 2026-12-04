// The one part of the identity service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { email, null as nullOf, strictObject, string, union } from 'zod';

const OBJECT_ID = /^[a-f0-9]{24}$/;

/**
 * The calls other services make on identity (docs/ARCHITECTURE.md §2.3). `emailOf` is notify's
 * resolver (D-482, D-488): where an account's queued email goes, looked up at the send, or `null`
 * when the account is no longer there.
 */
export const identityFacade = defineFacade('identity', {
  emailOf: {
    input: strictObject(
      { accountId: string('accountId is required.').regex(OBJECT_ID, 'accountId is an id.') },
      'emailOf takes { accountId } and nothing else.',
    ),
    output: union([email(), nullOf()]),
  },
});
