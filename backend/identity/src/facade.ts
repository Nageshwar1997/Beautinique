// The one part of the identity service that another service may import (docs/RULES.md CR-13).
import { actorSchema, defineFacade } from '@beautinique/backend-server-kit';
import { APPS } from '@beautinique/shared-contracts';
import { boolean, email, enum as enumOf, null as nullOf, strictObject, string, union } from 'zod';

const OBJECT_ID = /^[a-f0-9]{24}$/;
/** The longest access token that is read at all (identity's `TOKEN_MAX_LENGTH`): the gateway turns a longer one away first. */
export const ACCESS_TOKEN_MAX = 2_048;

/**
 * The calls other services make on identity (docs/ARCHITECTURE.md §2.3). `emailOf` is notify's
 * resolver (D-482, D-488): where an account's queued email goes, looked up at the send, or `null`
 * when the account is no longer there. `authenticate` is the gateway's check of a session (D-489,
 * Q-414): the access cookie's token and the app give the actor, or why not. A call that is not the
 * user's own act (`X-Activity: background`, SR-094) does not count as one.
 */
export const identityFacade = defineFacade('identity', {
  emailOf: {
    input: strictObject(
      { accountId: string('accountId is required.').regex(OBJECT_ID, 'accountId is an id.') },
      'emailOf takes { accountId } and nothing else.',
    ),
    output: union([email(), nullOf()]),
  },
  authenticate: {
    input: strictObject(
      {
        token: string('token is required.')
          .min(1, 'token must not be empty.')
          .max(ACCESS_TOKEN_MAX, 'token is 2048 characters or less.'),
        app: enumOf(APPS, 'app must be one of the apps.'),
        background: boolean('background must be true or false.'),
      },
      'authenticate takes { token, app, background } and nothing else.',
    ),
    output: union([
      strictObject({ actor: actorSchema }),
      strictObject({ problem: enumOf(['invalid', 'ended']) }),
    ]),
  },
});
