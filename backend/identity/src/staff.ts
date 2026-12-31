import type { Outbox } from '@beautinique/backend-events';
import { withTransaction } from '@beautinique/backend-mongo';
import {
  conflict,
  forbidden,
  notFound,
  validationFailed,
  type CallContext,
  type Grant,
} from '@beautinique/backend-server-kit';
import { addIstDays, istDay, type Clock } from '@beautinique/shared-clock';
import {
  GRANT_DAYS_MAX,
  GRANT_ENDING_DAYS,
  isSubRoleId,
  type StaffAccountRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import type { AccountRecord, Accounts } from './accounts.ts';
import { appendAudit, type AuditRecord, type ChangeContext } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import { grantExists, subRoleDeleted } from './errors.ts';
import type { GivenGrantRecord, GivenRole, GivenScope, GrantRecord } from './grant-records.ts';
import { appointingGrant, endOf, lastDayOf, type AreaOf, type Grants } from './grants.ts';
import { endSessionsOf, type Sessions } from './sessions.ts';
import type { PlaceView, StaffPlaces } from './staff-places.ts';
import type { SubRoleOf, SubRoles } from './sub-roles.ts';

/** The staff accounts of one page. */
export const STAFF_PAGE = 50;

/** Who gives, changes or takes away a role, as the route's permission check knows them. */
export interface Appointer {
  accountId: string;
  /** Their grants that hold the permission of the change: whose staff they see (`ownStaff`). */
  grants: readonly Grant[];
  /** The grants that reach a place; a 404 when none does (SR-033). */
  reach: (area: AreaOf) => readonly Grant[];
  /** What the change's audit entry says of them, with the grant that let them. */
  contextWith: (grant: Grant) => ChangeContext;
  call: CallContext;
}

export interface StaffGrantView {
  id: string;
  place: PlaceView | null;
  since: string;
  lastDay: string;
  endsSoon: boolean;
}

export interface StaffMemberView {
  accountId: string;
  name: string | null;
  email: string;
  /** `null` with no role yet, and with a sub-role. */
  role: StaffAccountRole | null;
  subRole: SubRoleOf | null;
  you: boolean;
  joinedAt: string;
  grants: StaffGrantView[];
  /** It has a place now that the reader does not see: never which (D-547 rule 1). */
  elsewhere: boolean;
}

export interface StaffListQuery {
  role?: StaffAccountRole | SubRoleId | undefined;
  find?: string | undefined;
  cursor?: string | undefined;
}

export interface StaffDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Accounts;
  grants: Grants;
  sessions: Sessions;
  places: StaffPlaces;
  subRoles: Pick<SubRoles, 'among' | 'hold'>;
  outbox: Outbox;
  notify: Pick<NotifyClient, 'raiseAlert'>;
}

export interface GiveRole {
  accountId: string;
  /** `null` for a role for all of India. */
  placeCode: number | null;
  lastDay: string;
}
/** A role that an account has in a place. */
export interface HeldRole {
  accountId: string;
  grantId: string;
}
/** Who reads the list, with their grants that let them, and in which request. */
export interface StaffReader {
  accountId: string;
  grants: readonly Grant[];
  call: CallContext;
}

export interface Staff {
  /**
   * The staff accounts with their role and places, the newest first, a page at a time: everyone for
   * Master, and for a State Admin or a Super Admin those who have, or had, a role that they give in
   * a place of their own area, with the places there alone (D-547 rule 1).
   */
  list(
    query: StaffListQuery,
    reader: StaffReader,
  ): Promise<{ staff: StaffMemberView[]; next: string | null }>;
  /**
   * Gives an account its own role in one more place, until the end of a day; one for all of India is
   * given again once it has ended.
   */
  give(input: GiveRole, by: Appointer): Promise<StaffGrantView>;
  /** Moves a role's last day. */
  change(input: HeldRole & { lastDay: string }, by: Appointer): Promise<StaffGrantView>;
  /** Takes a role in a place away, at once; with the last one, the account's sessions end. */
  remove(input: HeldRole, by: Appointer): Promise<void>;
}

/** A place in an audit entry: its level and its LGD code, `subDistrict:4185`; or `national`. */
export const placeText = (scope: GivenScope): string =>
  scope.type === 'national' ? scope.type : `${scope.type}:${scope.id}`;

/** A role's last day: today at the soonest, and a year from today at the latest (D-545 rule 4). */
export function checkLastDay(lastDay: string, now: Date): void {
  const today = istDay(now);
  const message =
    lastDay < today
      ? 'The last day is today or a later day.'
      : lastDay > addIstDays(today, GRANT_DAYS_MAX)
        ? `A role is given for ${String(GRANT_DAYS_MAX)} days at most.`
        : undefined;
  if (message !== undefined) throw validationFailed([{ path: 'lastDay', message }]);
}

/** Whether a role ends within `GRANT_ENDING_DAYS`, by the days of the IST calendar. */
export const endsSoon = (end: Date, now: Date): boolean =>
  lastDayOf(end) <= addIstDays(istDay(now), GRANT_ENDING_DAYS);

/** A role as an audit entry and an alert name it: a sub-role by its name then, not its id. */
export const roleTextOf = (role: GivenRole, subRole: SubRoleOf | null): string =>
  subRole?.name ?? role;

/** A role that was given, for the owner (SR-078): the ids only, and one alert for each grant. */
export const grantGivenAlert = (grant: GivenGrantRecord, roleText: string) => ({
  kind: 'identity.grant.given' as const,
  service: 'identity' as const,
  key: grant._id.toHexString(),
  details: {
    accountId: grant.accountId,
    role: roleText,
    place: placeText(grant.scope),
    lastDay: lastDayOf(grant.validUntil),
  },
});

/** A place and an end of a role: a grant's, or an invite's. */
export interface InPlace {
  scope: GivenScope;
  validUntil: Date;
}

/** What an audit entry shows of a role in a place. */
export const grantFields = (roleText: string, grant: InPlace) => ({
  role: roleText,
  place: placeText(grant.scope),
  lastDay: lastDayOf(grant.validUntil),
});

const isGiven = (grant: GrantRecord): grant is GivenGrantRecord => grant.scope.type !== 'global';

/**
 * The staff and their roles in places (TASK 08 §3.17, D-545). A change asks three things in turn: is
 * the place inside the caller's own area (404), does a role of theirs appoint this one, and is the
 * account another than their own (403, SR-037). One more place goes only to an account that the
 * caller sees in the list (404): the others are Master's to place (D-547 rule 1). Each change writes
 * its audit event in its transaction, and the session cache hears of it once it has committed, so the
 * next call of the account has its new roles.
 */
export function createStaff(deps: StaffDeps): Staff {
  const { client, db, clock, accounts, grants, sessions, places, subRoles, outbox } = deps;

  const viewOf = (grant: GrantRecord, place: PlaceView | null): StaffGrantView => ({
    id: grant._id.toHexString(),
    place,
    since: grant.validFrom.toISOString(),
    lastDay: lastDayOf(grant.validUntil),
    endsSoon: endsSoon(grant.validUntil, clock.now()),
  });

  // An account has one role for good, that of its grants, also of those that have ended (D-017).
  const roleOf = (held: readonly GrantRecord[] | undefined): StaffAccountRole | SubRoleId | null =>
    (held?.[0]?.role as StaffAccountRole | SubRoleId | undefined) ?? null;

  function mayAppoint(by: Appointer, accountId: string, role: GivenRole, area: AreaOf): Grant {
    const grant = appointingGrant(by.reach(area), role);
    if (accountId === by.accountId) throw forbidden();
    return grant;
  }

  // The name of a role for the audit and the alert.
  const textOf = async (role: GivenRole) => roleTextOf(role, (await subRoles.among([role]))(role));

  const audit = (
    session: ClientSession,
    change: Pick<AuditRecord, 'name' | 'before' | 'after' | 'of'> & {
      name: 'grant.given' | 'grant.changed' | 'grant.removed';
    },
    accountId: string,
    context: ChangeContext,
  ) =>
    appendAudit(outbox, db, session, {
      ...change,
      target: { type: 'account', id: accountId },
      version: 0,
      context,
    });

  // The grant that a change is of, with its place and the caller's own right to it.
  async function held(accountId: string, grantId: string, by: Appointer) {
    const grant = await grants.givenGrant(accountId, grantId);
    if (grant === undefined) throw notFound();
    const place = (await places.known([grant.scope], by.call))(grant.scope);
    const context = by.contextWith(mayAppoint(by, accountId, grant.role, place.area));
    return { grant, place: place.view, context, roleText: await textOf(grant.role) };
  }

  return Object.freeze({
    async list({ role, find, cursor }: StaffListQuery, reader: StaffReader) {
      const { call } = reader;
      const own = await places.ownStaff(reader.grants, call);
      const amongOwn = async ({ scopes, sees }: NonNullable<typeof own>) => [
        ...new Set(
          (await grants.inPlaces(scopes))
            .filter((grant) => sees(grant) && (role === undefined || grant.role === role))
            .map((grant) => grant.accountId),
        ),
      ];
      const found: AccountRecord[] = await accounts.page({
        family: 'staff',
        find,
        among:
          own !== undefined
            ? await amongOwn(own)
            : role === undefined
              ? undefined
              : await grants.accountsOf(role),
        before: cursor,
        limit: STAFF_PAGE + 1,
      });
      const page = found.slice(0, STAFF_PAGE);
      const all = await grants.ofAccounts(page.map((account) => account._id.toHexString()));
      const now = all.filter((grant) => grants.isNow(grant));
      const allOf = Map.groupBy(all, (grant) => grant.accountId);
      const seen = own === undefined ? now : now.filter(own.sees);
      const nowOf = Map.groupBy(now, (grant) => grant.accountId);
      const seenOf = Map.groupBy(seen, (grant) => grant.accountId);
      const [placeOf, subRoleOf] = await Promise.all([
        places.known(
          seen.filter(isGiven).map((grant) => grant.scope),
          call,
        ),
        subRoles.among(all.map((grant) => grant.role)),
      ]);
      const last = found.length > STAFF_PAGE ? page.at(-1) : undefined;
      return {
        staff: page.map((account) => {
          const accountId = account._id.toHexString();
          const itsRole = roleOf(allOf.get(accountId));
          const isSub = isSubRoleId(itsRole);
          const shown = seenOf.get(accountId) ?? [];
          return {
            accountId,
            name: account.name ?? null,
            email: account.emailNorm,
            role: isSub ? null : itsRole,
            subRole: isSub ? subRoleOf(itsRole) : null,
            you: accountId === reader.accountId,
            joinedAt: account.createdAt.toISOString(),
            grants: shown.map((grant) =>
              viewOf(grant, isGiven(grant) ? placeOf(grant.scope).view : null),
            ),
            elsewhere: (nowOf.get(accountId)?.length ?? 0) > shown.length,
          };
        }),
        next: last?._id.toHexString() ?? null,
      };
    },

    async give({ accountId, placeCode, lastDay }: GiveRole, by: Appointer) {
      checkLastDay(lastDay, clock.now());
      const account = await accounts.byId(accountId);
      const its = await grants.ofAccounts([accountId]);
      const role = roleOf(its);
      if (account?.family !== 'staff' || account.status !== 'active' || role === null) {
        throw notFound();
      }
      // Master's own role is the laptop's alone to give (D-488).
      if (role === 'master') throw forbidden();
      const place = await places.forRole(role, placeCode, by.call);
      const context = by.contextWith(mayAppoint(by, accountId, role, place.area));
      const own = await places.ownStaff(by.grants, by.call);
      if (own !== undefined && !its.some(own.sees)) throw notFound();
      const roleText = await textOf(role);
      // The same place given twice at once: the database lets one of them in, and the other runs again
      // and finds its record.
      const given = await withTransaction(
        client,
        async (session) => {
          if (isSubRoleId(role) && !(await subRoles.hold(role, session))) throw subRoleDeleted();
          const grant = await grants.give(
            {
              accountId,
              role,
              code: placeCode,
              validUntil: endOf(lastDay),
              grantedBy: by.accountId,
            },
            session,
          );
          if (grant === undefined) throw grantExists(place.view !== null);
          await audit(
            session,
            { name: 'grant.given', before: null, after: grantFields(roleText, grant) },
            accountId,
            context,
          );
          return grant;
        },
        { clock },
      );
      await sessions.forgetAccounts([accountId]);
      await deps.notify.raiseAlert(grantGivenAlert(given, roleText), by.call);
      return viewOf(given, place.view);
    },

    async change({ accountId, grantId, lastDay }: HeldRole & { lastDay: string }, by: Appointer) {
      checkLastDay(lastDay, clock.now());
      const { grant, place, context, roleText } = await held(accountId, grantId, by);
      const changed = { ...grant, validUntil: endOf(lastDay) };
      if (changed.validUntil.getTime() === grant.validUntil.getTime()) return viewOf(grant, place);
      await withTransaction(
        client,
        async (session) => {
          // Its place may have ended since it was read, and the sub-role been deleted with that.
          const { role } = grant;
          if (isSubRoleId(role) && !(await subRoles.hold(role, session))) throw conflict();
          if (!(await grants.moveEnd(grant, changed.validUntil, session))) throw conflict();
          const { lastDay: was, ...of } = grantFields(roleText, grant);
          await audit(
            session,
            // Its role and its place are as they were: the entry says them still.
            { name: 'grant.changed', of, before: { lastDay: was }, after: { lastDay } },
            accountId,
            context,
          );
        },
        { clock },
      );
      await sessions.forgetAccounts([accountId]);
      return viewOf(changed, place);
    },

    async remove({ accountId, grantId }: HeldRole, by: Appointer) {
      const { grant, context, roleText } = await held(accountId, grantId, by);
      await withTransaction(
        client,
        async (session) => {
          if (!(await grants.moveEnd(grant, clock.now(), session))) throw conflict();
          await audit(
            session,
            { name: 'grant.removed', before: grantFields(roleText, grant), after: null },
            accountId,
            context,
          );
          if (!(await grants.anyLeft(grant, session))) {
            await endSessionsOf(db, clock, [accountId], 'role', session);
          }
        },
        { clock },
      );
      await sessions.forgetAccounts([accountId]);
    },
  });
}
