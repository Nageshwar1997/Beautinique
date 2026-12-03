import { APPS, SCOPE_TYPES } from '@beautinique/shared-contracts';
import { array, boolean, enum as enumOf, number, strictObject, string, type output } from 'zod';

/**
 * Where a grant reaches: a type (`self`, `seller`, an area level, `national`, `global`) and, for
 * `seller` and the area levels below `national`, the id (the seller, the state, the district...).
 */
export const scopeSchema = strictObject(
  {
    type: enumOf(SCOPE_TYPES, 'type must be a scope type.'),
    id: string('id must be text.').min(1, 'id must not be empty.').optional(),
  },
  'A scope is { type, id } and nothing else.',
);

export type Scope = output<typeof scopeSchema>;

/**
 * One permission that an account holds through a role, for one scope, for a time (docs/ARCHITECTURE.md
 * §11 rule 3: a grant is an account, a role, a scope and a time). The role goes in an audit entry
 * of what the permission allowed (D-486).
 */
export const grantSchema = strictObject(
  {
    role: string('role is required.').min(1, 'role must not be empty.'),
    /** `<service>.<resource>.<action>`. */
    permission: string('permission is required.').min(1, 'permission must not be empty.'),
    scope: scopeSchema,
    /** UTC milliseconds. A grant that has not begun is not in force. */
    validFrom: number('validFrom must be a number.').optional(),
    /** UTC milliseconds. A grant has an end (SR-037): it is not in force at this moment or later. */
    validUntil: number('validUntil must be a number.').optional(),
  },
  'A grant is { role, permission, scope, validFrom, validUntil } and nothing else.',
);

export type Grant = output<typeof grantSchema>;

/**
 * Who is asking, as the gateway (or the facade call) gives it: the account, the app of the token
 * (`aud`, SR-031), the session and the device it was signed in on, and what the account may do.
 * Plain data, so it can be kept as JSON (SR-029) and sent in a signed call. The session and the
 * device come from the server's own record (identity's token), never from what the client sends:
 * a browser push subscription is bound to one of them (SR-074, SR-101, D-482).
 */
export const actorSchema = strictObject(
  {
    accountId: string('accountId is required.').min(1, 'accountId must not be empty.'),
    /**
     * The person the account belongs to: the owner's accounts are one person (D-017, D-047). An
     * audit entry carries it (SR-076, D-486).
     */
    personId: string('personId is required.').min(1, 'personId must not be empty.'),
    app: enumOf(APPS, 'app must be one of the apps.'),
    /** The session of the token. */
    sessionId: string('sessionId is required.').min(1, 'sessionId must not be empty.'),
    /** The device the session was signed in on: it stays when the session ends (D-401). */
    deviceId: string('deviceId is required.').min(1, 'deviceId must not be empty.'),
    /** The account has an authenticator set up. */
    authenticator: boolean('authenticator must be true or false.'),
    /** UTC milliseconds until which the last authenticator code counts as fresh (D-185). */
    stepUpUntil: number('stepUpUntil must be a number.').optional(),
    grants: array(grantSchema, 'grants must be a list.'),
  },
  'An actor is { accountId, personId, app, sessionId, deviceId, authenticator, stepUpUntil, grants } and nothing else.',
);

export type Actor = output<typeof actorSchema>;

/** The place of a thing in the areas, from the smallest to the largest. A level that is not known is left out. */
export interface Area {
  state?: string;
  district?: string;
  subDistrict?: string;
  hub?: string;
  warehouse?: string;
}

/** What a request is about, as the handler knows it from its own database: who owns it and where it is. */
export interface Resource {
  /** The account that owns it (for the `self` scope). */
  ownerId?: string;
  sellerId?: string;
  area?: Area;
}
