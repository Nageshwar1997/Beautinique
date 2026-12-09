import type { PermissionDefinition, ScopeType } from '@beautinique/shared-contracts';

import type { Actor, Grant, Resource, Scope } from './actor.ts';

export type Denial = 'unauthenticated' | 'forbidden' | 'not-found' | 'step-up-required';

/**
 * The answer: allowed, with the grants that allow it (their role and scope go in an audit entry,
 * D-486) and their scopes; or not, and why.
 */
export type Decision =
  | { allowed: true; grants: readonly Grant[]; scopes: readonly Scope[] }
  | { allowed: false; reason: Denial };

// The grants that reach a permission, by the scope the permission applies to (docs/ARCHITECTURE.md
// §11 rule 4): `global` holds `national`, which holds `state`, `district`, `subDistrict` and `hub`;
// a warehouse is inside its district. `self` and `seller` are reached only by their own kind and by
// `global`. A `Set` for each, made once, so each check is a lookup.
// A scope type with the scope types of a grant that reach it; `global` reaches every one.
const reach = (...types: ScopeType[]): ReadonlySet<ScopeType> => new Set([...types, 'global']);
const REACHED_BY: Readonly<Record<ScopeType, ReadonlySet<ScopeType>>> = Object.freeze({
  self: reach('self'),
  seller: reach('seller'),
  hub: reach('hub', 'subDistrict', 'district', 'state', 'national'),
  subDistrict: reach('subDistrict', 'district', 'state', 'national'),
  district: reach('district', 'state', 'national'),
  state: reach('state', 'national'),
  warehouse: reach('warehouse', 'district', 'state', 'national'),
  national: reach('national'),
  global: reach(),
});

// The scope types whose grant names its place by an id: a seller, or an area. One without its id
// reaches no place (SR-034, SR-035), so it is no grant at all: not for a resource, and not for a
// list, whose handler would filter by an id that is not there. A `Record`, so a new scope type
// cannot be left out.
const NAMES_A_PLACE: Readonly<Record<ScopeType, boolean>> = Object.freeze({
  self: false,
  seller: true,
  hub: true,
  subDistrict: true,
  district: true,
  state: true,
  warehouse: true,
  national: false,
  global: false,
});

function placed(scope: Scope): boolean {
  return !NAMES_A_PLACE[scope.type] || (scope.id ?? '') !== '';
}

// Does this grant reach this resource? A grant of the account's own things needs the resource to be
// its own; of a seller or an area, the resource must be that seller's or inside that area; a
// `national` or `global` grant reaches every one. What the resource does not say cannot be proven:
// the grant of a seller or an area always has its id (`placed`), which a missing one never equals.
function reaches(grant: Scope, resource: Resource, actor: Actor): boolean {
  switch (grant.type) {
    case 'global':
    case 'national':
      return true;
    case 'self':
      // An account id is never empty (actorSchema), so a resource without an owner is no one's.
      return resource.ownerId === actor.accountId;
    case 'seller':
      return resource.sellerId === grant.id;
    default:
      return resource.area?.[grant.type] === grant.id;
  }
}

function inForce(grant: Grant, at: number): boolean {
  return (
    (grant.validFrom === undefined || grant.validFrom <= at) &&
    (grant.validUntil === undefined || at < grant.validUntil)
  );
}

/**
 * Whether an actor may use a permission, for a resource (docs/ARCHITECTURE.md §11 rule 7, SR-032): a
 * pure function, with no I/O and no clock of its own (`now` is given). The answer is the first
 * that applies:
 *
 * - no actor: `unauthenticated` (401);
 * - no grant in force for the permission (a grant of a seller or an area without its id is none),
 *   or the permission asks for an authenticator that the account has not set up: `forbidden` (403);
 * - a resource that no grant reaches: `not-found` (404), the same as a thing that is not there
 *   (SR-033);
 * - a permission that asks for a step-up, and the last code is no longer fresh: `step-up-required`
 *   (403, D-185).
 *
 * With no resource (a route that lists or creates) the scopes of the grants in force are given, so
 * that the handler can filter its query by them (SR-033, SR-034). With a resource, only the
 * scopes that reach it.
 */
export function authorize(
  actor: Actor | undefined,
  permission: PermissionDefinition,
  resource: Resource | undefined,
  now: Date,
): Decision {
  if (actor === undefined) return { allowed: false, reason: 'unauthenticated' };

  // One pass over the grants of the account, which are few (they have an end, SR-037).
  const at = now.getTime();
  const reachedBy = REACHED_BY[permission.scope];
  const held = actor.grants.filter(
    (grant) =>
      grant.permission === permission.name &&
      inForce(grant, at) &&
      reachedBy.has(grant.scope.type) &&
      placed(grant.scope),
  );
  if (held.length === 0 || (permission.authenticator && !actor.authenticator)) {
    return { allowed: false, reason: 'forbidden' };
  }

  const grants = held.filter(
    (grant) => resource === undefined || reaches(grant.scope, resource, actor),
  );
  if (grants.length === 0) return { allowed: false, reason: 'not-found' };

  if (permission.stepUp && (actor.stepUpUntil === undefined || actor.stepUpUntil <= at)) {
    return { allowed: false, reason: 'step-up-required' };
  }
  return { allowed: true, grants, scopes: grants.map((grant) => grant.scope) };
}
