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
  type AreaRole,
  type StaffAccountRole,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import type { AccountRecord, Accounts } from './accounts.ts';
import { appendAudit, type ChangeContext } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import { grantExists } from './errors.ts';
import type { AreaGrantRecord, AreaScope, GrantRecord } from './grant-records.ts';
import { appointingGrant, endOf, lastDayOf, type Grants } from './grants.ts';
import { endSessionsOf, type Sessions } from './sessions.ts';
import type { AreaOf, PlaceView, StaffPlaces } from './staff-places.ts';

/** The staff accounts of one page. */
export const STAFF_PAGE = 50;

/** Who gives, changes or takes away a role, as the route's permission check knows them. */
export interface Appointer {
  accountId: string;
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
  role: StaffAccountRole | null;
  you: boolean;
  joinedAt: string;
  grants: StaffGrantView[];
}

export interface StaffListQuery {
  role?: StaffAccountRole | undefined;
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
  outbox: Outbox;
  notify: Pick<NotifyClient, 'raiseAlert'>;
}

export interface GiveRole {
  accountId: string;
  placeCode: number;
  lastDay: string;
}
/** A role that an account has in a place. */
export interface HeldRole {
  accountId: string;
  grantId: string;
}
/** Who reads the list, and in which request. */
export interface StaffReader {
  accountId: string;
  call: CallContext;
}

export interface Staff {
  /** The staff accounts with their role and places, the newest first, a page at a time. */
  list(
    query: StaffListQuery,
    reader: StaffReader,
  ): Promise<{ staff: StaffMemberView[]; next: string | null }>;
  /** Gives an account its own role in one more place, until the end of a day. */
  give(input: GiveRole, by: Appointer): Promise<StaffGrantView>;
  /** Moves a role's last day. */
  change(input: HeldRole & { lastDay: string }, by: Appointer): Promise<StaffGrantView>;
  /** Takes a role in a place away, at once; with the last one, the account's sessions end. */
  remove(input: HeldRole, by: Appointer): Promise<void>;
}

/** A place in an audit entry: its level and its LGD code, `subDistrict:4185`. */
export const placeText = (scope: AreaScope): string => `${scope.type}:${scope.id}`;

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

/** A role that was given, for the owner (SR-078): the ids only, and one alert for each grant. */
export const grantGivenAlert = (grant: AreaGrantRecord) => ({
  kind: 'identity.grant.given' as const,
  service: 'identity' as const,
  key: grant._id.toHexString(),
  details: {
    accountId: grant.accountId,
    role: grant.role,
    place: placeText(grant.scope),
    lastDay: lastDayOf(grant.validUntil),
  },
});

/** A role in a place with its end: a grant's, or an invite's. */
export interface RoleInPlace {
  role: AreaRole;
  scope: AreaScope;
  validUntil: Date;
}

/** What an audit entry shows of a role in a place. */
export const grantFields = (grant: RoleInPlace) => ({
  role: grant.role,
  place: placeText(grant.scope),
  lastDay: lastDayOf(grant.validUntil),
});

const isArea = (grant: GrantRecord): grant is AreaGrantRecord => grant.scope.type !== 'global';

/**
 * The staff and their roles in places (TASK 08 §3.17, D-545). A change asks three things in turn: is
 * the place inside the caller's own area (404), does a role of theirs appoint this one, and is the
 * account another than their own (403, SR-037). Each change writes its audit event in its
 * transaction, and the session cache hears of it once it has committed, so the next call of the
 * account has its new roles.
 */
export function createStaff(deps: StaffDeps): Staff {
  const { client, db, clock, accounts, grants, sessions, places, outbox } = deps;

  const viewOf = (grant: GrantRecord, place: PlaceView | null): StaffGrantView => ({
    id: grant._id.toHexString(),
    place,
    since: grant.validFrom.toISOString(),
    lastDay: lastDayOf(grant.validUntil),
    endsSoon: endsSoon(grant.validUntil, clock.now()),
  });

  // An account has one role for good, that of its grants, also of those that have ended (D-017).
  const roleOf = (held: readonly GrantRecord[] | undefined): StaffAccountRole | null =>
    (held?.[0]?.role as StaffAccountRole | undefined) ?? null;

  function mayAppoint(by: Appointer, accountId: string, role: AreaRole, area: AreaOf): Grant {
    const grant = appointingGrant(by.reach(area), role);
    if (accountId === by.accountId) throw forbidden();
    return grant;
  }

  const audit = (
    session: ClientSession,
    name: 'grant.given' | 'grant.changed' | 'grant.removed',
    accountId: string,
    before: RoleInPlace | null,
    after: RoleInPlace | null,
    context: ChangeContext,
  ) =>
    appendAudit(outbox, db, session, {
      name,
      target: { type: 'account', id: accountId },
      version: 0,
      before: before === null ? null : grantFields(before),
      after: after === null ? null : grantFields(after),
      context,
    });

  // The grant that a change is of, with its place and the caller's own right to it.
  async function held(accountId: string, grantId: string, by: Appointer) {
    const grant = await grants.areaGrant(accountId, grantId);
    if (grant === undefined) throw notFound();
    const place = (await places.known([grant.scope], by.call))(grant.scope);
    const context = by.contextWith(mayAppoint(by, accountId, grant.role, place.area));
    return { grant, place: place.view, context };
  }

  return Object.freeze({
    async list({ role, find, cursor }: StaffListQuery, { accountId: reader, call }: StaffReader) {
      const found: AccountRecord[] = await accounts.staff({
        find,
        among: role === undefined ? undefined : await grants.accountsOf(role),
        before: cursor,
        limit: STAFF_PAGE + 1,
      });
      const page = found.slice(0, STAFF_PAGE);
      const all = await grants.ofAccounts(page.map((account) => account._id.toHexString()));
      const now = all.filter((grant) => grants.isNow(grant));
      const allOf = Map.groupBy(all, (grant) => grant.accountId);
      const nowOf = Map.groupBy(now, (grant) => grant.accountId);
      const placeOf = await places.known(
        now.filter(isArea).map((grant) => grant.scope),
        call,
      );
      const last = found.length > STAFF_PAGE ? page.at(-1) : undefined;
      return {
        staff: page.map((account) => {
          const accountId = account._id.toHexString();
          return {
            accountId,
            name: account.name ?? null,
            email: account.emailNorm,
            role: roleOf(allOf.get(accountId)),
            you: accountId === reader,
            joinedAt: account.createdAt.toISOString(),
            grants: (nowOf.get(accountId) ?? []).map((grant) =>
              viewOf(grant, isArea(grant) ? placeOf(grant.scope).view : null),
            ),
          };
        }),
        next: last?._id.toHexString() ?? null,
      };
    },

    async give({ accountId, placeCode, lastDay }: GiveRole, by: Appointer) {
      checkLastDay(lastDay, clock.now());
      const account = await accounts.byId(accountId);
      const role = roleOf(await grants.ofAccounts([accountId]));
      if (account?.family !== 'staff' || account.status !== 'active' || role === null) {
        throw notFound();
      }
      // Master's own role is the laptop's alone to give (D-488).
      if (role === 'master') throw forbidden();
      const place = await places.forRole(role, placeCode, by.call);
      const context = by.contextWith(mayAppoint(by, accountId, role, place.area));
      // The same place given twice at once: the database lets one of them in, and the other runs again
      // and finds its record.
      const given = await withTransaction(
        client,
        async (session) => {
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
          if (grant === undefined) throw grantExists();
          await audit(session, 'grant.given', accountId, null, grant, context);
          return grant;
        },
        { clock },
      );
      await sessions.forgetAccounts([accountId]);
      await deps.notify.raiseAlert(grantGivenAlert(given), by.call);
      return viewOf(given, place.view);
    },

    async change({ accountId, grantId, lastDay }: HeldRole & { lastDay: string }, by: Appointer) {
      checkLastDay(lastDay, clock.now());
      const { grant, place, context } = await held(accountId, grantId, by);
      const changed = { ...grant, validUntil: endOf(lastDay) };
      if (changed.validUntil.getTime() === grant.validUntil.getTime()) return viewOf(grant, place);
      await withTransaction(
        client,
        async (session) => {
          if (!(await grants.moveEnd(grant, changed.validUntil, session))) throw conflict();
          await audit(session, 'grant.changed', accountId, grant, changed, context);
        },
        { clock },
      );
      await sessions.forgetAccounts([accountId]);
      return viewOf(changed, place);
    },

    async remove({ accountId, grantId }: HeldRole, by: Appointer) {
      const { grant, context } = await held(accountId, grantId, by);
      await withTransaction(
        client,
        async (session) => {
          if (!(await grants.moveEnd(grant, clock.now(), session))) throw conflict();
          await audit(session, 'grant.removed', accountId, grant, null, context);
          if (!(await grants.anyLeft(accountId, session))) {
            await endSessionsOf(db, clock, [accountId], 'role', session);
          }
        },
        { clock },
      );
      await sessions.forgetAccounts([accountId]);
    },
  });
}
