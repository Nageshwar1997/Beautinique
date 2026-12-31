// The one part of the identity service that another service may import (docs/RULES.md CR-13).
import { actorSchema, defineFacade } from '@beautinique/backend-server-kit';
import { APPS } from '@beautinique/shared-contracts';
import {
  array,
  boolean,
  email,
  enum as enumOf,
  int,
  iso,
  null as nullOf,
  strictObject,
  string,
  union,
} from 'zod';

const OBJECT_ID = /^[a-f0-9]{24}$/;
/** The most sessions one question asks about: an account's browsers with push are a few. */
export const LIVE_SESSIONS_MAX = 100;
/** The most places one question asks the staff of: those of one person's email. */
export const STAFFED_PLACES_MAX = 100;
/** The longest access token that is read at all (identity's `TOKEN_MAX_LENGTH`): the gateway turns a longer one away first. */
export const ACCESS_TOKEN_MAX = 2_048;

const placeCode = (key: string) =>
  int(`${key} is a place's code.`).min(1, `${key} is a place's code.`);

/**
 * The calls other services make on identity (docs/ARCHITECTURE.md §2.3). `emailOf` is notify's
 * resolver (D-482, D-488): where an account's queued email goes, looked up at the send, or `null`
 * when the account is no longer there. `authenticate` is the gateway's check of a session (D-489,
 * Q-414): the access cookie's token and the app give the actor, or why not. A call that is not the
 * user's own act (`X-Activity: background`, SR-094) does not count as one. `liveSessions` is
 * notify's question before a person's push (SR-074): which of these sessions have not ended.
 * `areaStaff` is notify's too: the accounts that answer for some places now, in the order asked
 * (D-549 rule 3). `sellerConsents` is catalog's, before a seller's application is started and sent
 * (D-552 rules 6 and 7): which version of the seller agreement is the one of now, what they agreed
 * to, and whether to the notice of now. `isStoreStaff` is catalog's before a decision on a seller
 * (D-553 rule 11, D-554 rule 11): whether the person is one of a store's own people, who decide on none.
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
  liveSessions: {
    input: strictObject(
      {
        sessionIds: array(
          string('A session id is text.').regex(OBJECT_ID, 'A session id is an id.'),
          'sessionIds is a list.',
        ).max(LIVE_SESSIONS_MAX, `sessionIds has at most ${String(LIVE_SESSIONS_MAX)}.`),
      },
      'liveSessions takes { sessionIds } and nothing else.',
    ),
    output: array(string()),
  },
  areaStaff: {
    input: strictObject(
      {
        places: array(
          strictObject(
            {
              stateCode: placeCode('stateCode'),
              districtCode: placeCode('districtCode'),
              subDistrictCode: placeCode('subDistrictCode').nullable(),
            },
            'A place is { stateCode, districtCode, subDistrictCode }.',
          ),
          'places is a list.',
        ).max(STAFFED_PLACES_MAX, `places has at most ${String(STAFFED_PLACES_MAX)}.`),
      },
      'areaStaff takes { places } and nothing else.',
    ),
    output: array(
      strictObject({
        admins: array(string()),
        superAdmins: array(string()),
        stateAdmins: array(string()),
      }),
    ),
  },
  isStoreStaff: {
    input: strictObject(
      { personId: string('personId is required.').regex(OBJECT_ID, 'personId is an id.') },
      'isStoreStaff takes { personId } and nothing else.',
    ),
    output: boolean(),
  },
  sellerConsents: {
    input: strictObject(
      { accountId: string('accountId is required.').regex(OBJECT_ID, 'accountId is an id.') },
      'sellerConsents takes { accountId } and nothing else.',
    ),
    output: strictObject({
      agreement: strictObject({
        current: string(),
        agreed: strictObject({ version: string(), at: iso.datetime() }).nullable(),
      }),
      noticeAgreed: boolean(),
    }),
  },
});
