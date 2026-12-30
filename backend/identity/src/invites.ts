import { hashToken, newTotpSecret, randomToken, verifyTotp } from '@beautinique/backend-crypto';
import type { Outbox } from '@beautinique/backend-events';
import { isDuplicateKey, timeOf, withTransaction } from '@beautinique/backend-mongo';
import {
  notFound,
  validationFailed,
  type AppError,
  type CallContext,
  type Grant,
} from '@beautinique/backend-server-kit';
import { istDay, type Clock } from '@beautinique/shared-clock';
import {
  baseRoleOf,
  INVITE_HOURS,
  isNationalRole,
  isSubRoleId,
  STAFF_ROLE_APPS,
  type App,
  type AppointedRole,
} from '@beautinique/shared-contracts';
import {
  ObjectId,
  type ClientSession,
  type Collection,
  type Db,
  type Filter,
  type MongoClient,
} from 'mongodb';

import type { Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { appendAudit, type ChangeContext } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import type { Authenticators } from './authenticators.ts';
import type { Credentials } from './credentials.ts';
import {
  codeWrong,
  inviteExists,
  inviteNotAllowlisted,
  inviteOtherApp,
  setupInvalid,
  staffElsewhere,
  staffExists,
  subRoleNotFound,
} from './errors.ts';
import type { GivenRole, GrantRecord } from './grant-records.ts';
import {
  appointingGrant,
  endOf,
  givingGrant,
  scopeOf,
  type AreaOf,
  type Grants,
} from './grants.ts';
import {
  INVITE_ATTEMPTS,
  INVITES,
  NATIONAL_INVITES,
  SUB_ROLE_INVITES,
  type InviteRecord,
} from './invite-records.ts';
import { emailOrRefuse, notAllowlisted } from './reset.ts';
import type { KnownPlace, OwnStaff, PlaceView, StaffPlaces } from './staff-places.ts';
import {
  checkLastDay,
  grantFields,
  grantGivenAlert,
  roleTextOf,
  type Appointer,
  type InPlace,
  type StaffReader,
} from './staff.ts';
import type { SubRoleOf, SubRoles } from './sub-roles.ts';

/** A code is 32 random bytes, like a setup token's: 43 base64url characters. */
const CODE_BYTES = 32;
const HOUR_MS = 3_600_000;
/** The most invites a list shows, of each kind of role. */
export const INVITES_MAX = 500;

export interface InviteView {
  id: string;
  name: string;
  email: string;
  /** `null` for an invite to a sub-role. */
  role: AppointedRole | null;
  subRole: SubRoleOf | null;
  /** `null` for a role for all of India. */
  place: PlaceView | null;
  lastDay: string;
  sentAt: string | null;
  expiresAt: string;
  expired: boolean;
  /** Its sender may not give the role any more: its code opens nothing until it is sent again. */
  stopped: boolean;
}

export interface NewInvite {
  name: string;
  email: string;
  role: GivenRole;
  /** `null` for a role for all of India. */
  placeCode: number | null;
  lastDay: string;
}

/** The last step of an invite: the password, the authenticator's first code, and the app it is in. */
export interface AcceptInvite {
  codeHash: string;
  password: string;
  code: string;
  app: App;
  context: ChangeContext;
}

export interface Invites {
  /**
   * The invites that wait, the newest first: those to a role of the system, and those to a sub-role.
   * A State Admin and a Super Admin see those of their own staff (D-547 rule 1).
   */
  list(reader: StaffReader): Promise<{ invites: InviteView[]; subRoleInvites: InviteView[] }>;
  /** Invites an email of the allowlist, and sends its code there (SR-025). */
  create(invite: NewInvite, by: Appointer): Promise<InviteView>;
  /** Sends a new code; the one before stops working. */
  sendAgain(inviteId: string, by: Appointer): Promise<InviteView>;
  cancel(inviteId: string, by: Appointer): Promise<void>;
  /** The first step of an accept: the invite's email, with a new authenticator secret kept for it. */
  start(codeHash: string, app: App, call: CallContext): Promise<{ email: string; secret: string }>;
  /**
   * The last step: the account with its name, its role in the place, the password, the
   * authenticator and ten recovery codes, with their audit events, all in one transaction that
   * takes the invite away. Whoever sent it may still give the role then, or nothing is written: an
   * invite of staff who were taken away opens nothing (D-547 rule 4).
   */
  accept(input: AcceptInvite): Promise<{ accountId: string; recoveryCodes: string[] }>;
}

export interface InvitesDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Accounts;
  allowlist: Allowlist;
  grants: Grants;
  credentials: Credentials;
  authenticators: Authenticators;
  places: StaffPlaces;
  subRoles: Pick<SubRoles, 'among' | 'hold'>;
  outbox: Outbox;
  /** The code's email, which says whether it went; and the owner's alert, which never fails. */
  notify: Pick<NotifyClient, 'sendCode' | 'raiseAlert'>;
  /** An email of an invite that did not go: the list says so, and it is sent again. */
  onNotSent: (requestId: string, error: unknown) => void;
}

/** The app of an invite's role: its code works in that one only (SR-025). */
const appOf = (role: GivenRole) => STAFF_ROLE_APPS[baseRoleOf(role)][0];
/** That app's name: a State Admin and a Super Admin share theirs, and Seller Ops the Admins'. */
const appNameOf = (role: GivenRole) => (appOf(role) === 'admin' ? 'Admin' : 'Super Admin');

function checkApp(role: GivenRole, app: App): void {
  if (app !== appOf(role)) throw inviteOtherApp(appNameOf(role));
}

/** The code of an invite's place; `null` for all of India. */
const codeOf = ({ scope }: InviteRecord): number | null =>
  scope.type === 'national' ? null : Number(scope.id);

const inPlace = (invite: InviteRecord): InPlace => ({
  scope: invite.scope,
  validUntil: endOf(invite.lastDay),
});

export function createInvites(deps: InvitesDeps): Invites {
  const { client, db, clock, accounts, allowlist, grants, credentials, authenticators } = deps;
  const { places, subRoles, outbox, notify } = deps;
  const ofAreas = db.collection<InviteRecord>(INVITES);
  const ofSubRoles = db.collection<InviteRecord>(SUB_ROLE_INVITES);
  const national = db.collection<InviteRecord>(NATIONAL_INVITES);
  const nameOf = (role: GivenRole) =>
    isSubRoleId(role) ? SUB_ROLE_INVITES : isNationalRole(role) ? NATIONAL_INVITES : INVITES;
  const storeOf = (role: GivenRole) => db.collection<InviteRecord>(nameOf(role));
  const inAny = async (filter: Filter<InviteRecord>): Promise<InviteRecord | null> => {
    const found = await Promise.all(
      [ofAreas, ofSubRoles, national].map((from) => from.findOne(filter, timeOf())),
    );
    return found.find((invite) => invite !== null) ?? null;
  };

  const ended = (invite: InviteRecord, now: Date): boolean =>
    invite.expiresAt <= now ||
    invite.attempts >= INVITE_ATTEMPTS ||
    // Its role would be over before it began.
    invite.lastDay < istDay(now);
  const live = (codeHash: string, now: Date) => ({
    codeHash,
    expiresAt: { $gt: now },
    attempts: { $lt: INVITE_ATTEMPTS },
    lastDay: { $gte: istDay(now) },
  });

  const viewOf = (
    invite: InviteRecord,
    subRole: SubRoleOf | null,
    place: PlaceView | null,
    stopped = false,
  ): InviteView => ({
    id: invite._id.toHexString(),
    name: invite.name,
    email: invite.emailNorm,
    role: isSubRoleId(invite.role) ? null : invite.role,
    subRole,
    place,
    lastDay: invite.lastDay,
    sentAt: invite.sentAt?.toISOString() ?? null,
    expiresAt: invite.expiresAt.toISOString(),
    expired: ended(invite, clock.now()),
    stopped,
  });

  const newCode = (now: Date) => {
    const code = randomToken(CODE_BYTES);
    return {
      code,
      fields: {
        codeHash: hashToken(code),
        pendingSecret: null,
        attempts: 0,
        sentAt: null,
        expiresAt: new Date(now.getTime() + INVITE_HOURS * HOUR_MS),
      },
    };
  };

  // The code goes out once its invite is written: one that does not go leaves an invite that says
  // so, to be sent again, and never a code that is in no invite.
  async function send(invite: InviteRecord, code: string, call: Appointer['call']) {
    try {
      await notify.sendCode(
        {
          to: invite.emailNorm,
          app: appOf(invite.role),
          purpose: 'invite',
          code,
          validMinutes: INVITE_HOURS * 60,
          requestedAt: clock.now().toISOString(),
        },
        { actor: undefined, requestId: call.requestId },
      );
    } catch (error) {
      deps.onNotSent(call.requestId, error);
      return invite;
    }
    const sentAt = clock.now();
    await storeOf(invite.role).updateOne(
      { _id: invite._id, codeHash: invite.codeHash },
      { $set: { sentAt } },
    );
    return { ...invite, sentAt };
  }

  const audit = (
    session: ClientSession,
    name: 'invite.created' | 'invite.sentAgain' | 'invite.cancelled',
    invite: InviteRecord,
    subRole: SubRoleOf | null,
    context: ChangeContext,
  ) => {
    const { lastDay, ...asked } = grantFields(roleTextOf(invite.role, subRole), inPlace(invite));
    const fields = name === 'invite.created' ? { ...asked, lastDay } : asked;
    return appendAudit(outbox, db, session, {
      name,
      target: { type: 'invite', id: invite._id.toHexString() },
      version: 0,
      // Sent again, it is as it was: the entry still says of which role and place.
      before: name === 'invite.cancelled' ? fields : null,
      after: name === 'invite.cancelled' ? null : fields,
      context,
    });
  };

  async function byId(inviteId: string): Promise<InviteRecord> {
    const invite = await inAny({ _id: ObjectId.createFromHexString(inviteId) });
    if (invite === null) throw notFound();
    return invite;
  }

  const subRoleOf = async (role: GivenRole) => (await subRoles.among([role]))(role);
  // The newest of a part, or of what the reader sees of it.
  const newest = async (from: Collection<InviteRecord>, own: OwnStaff | undefined) => {
    const ids = own === undefined ? {} : { 'scope.id': { $in: own.scopes.map(({ id }) => id) } };
    const found = await from.find(ids, timeOf()).sort({ _id: -1 }).limit(INVITES_MAX).toArray();
    // A state and a district may have the same code, so the level decides here.
    return own === undefined ? found : found.filter(own.sees);
  };

  const refuseUnlessAllowed = async (emailNorm: string, by: Grant): Promise<void> => {
    if (await allowlist.isAllowed(emailNorm)) return;
    throw inviteNotAllowlisted(by.scope.type === 'global');
  };

  // Why an email cannot be invited: it has an account or an invite. Of one that the sender does not
  // see, the answer says only to ask Master (D-547 rule 2).
  async function takenBy(emailNorm: string, by: Appointer): Promise<AppError | undefined> {
    const seesOneOf = async (its: readonly Pick<GrantRecord, 'role' | 'scope'>[]) => {
      const own = await places.ownStaff(by.grants, by.call);
      return own === undefined || its.some(own.sees);
    };
    const account = await accounts.byEmail(emailNorm, 'staff');
    if (account !== undefined) {
      const its = await grants.ofAccounts([account._id.toHexString()]);
      return (await seesOneOf(its)) ? staffExists() : staffElsewhere();
    }
    // Each of the three takes an email once by its index; this looks in the others too. Two made at
    // the same moment, in two of them, are both there to be cancelled: the first accepted has the email.
    const invite = await inAny({ emailNorm });
    if (invite === null) return undefined;
    return (await seesOneOf([invite])) ? inviteExists() : staffElsewhere();
  }

  const grantsNow = async (accountIds: readonly string[]) =>
    (await grants.ofAccounts(accountIds)).filter((grant) => grants.isNow(grant));

  // Where the invite's place is, to ask whether its sender may still give the role there. Master's
  // role reaches every place, so logistics is asked only for the others.
  async function areaForSender({ invitedBy, role, scope }: InviteRecord, call: CallContext) {
    const anywhere: AreaOf = {};
    const held = await grantsNow([invitedBy]);
    return scope.type === 'national' || givingGrant(held, { role, area: anywhere }) !== undefined
      ? { held, area: anywhere }
      : { held, area: await places.areaOf(scope, call) };
  }

  return Object.freeze({
    async list({ grants: its, call }: StaffReader) {
      const own = await places.ownStaff(its, call);
      const [toAreas, toSubRoles, toIndia] = await Promise.all([
        newest(ofAreas, own),
        newest(ofSubRoles, own),
        newest(national, own),
      ]);
      const toRoles = [...toAreas, ...toIndia].sort((a, b) =>
        b._id.toHexString().localeCompare(a._id.toHexString()),
      );
      const all = [...toRoles, ...toSubRoles];
      const [placeOf, itsSubRole, held] = await Promise.all([
        places.known(
          all.map((invite) => invite.scope),
          call,
        ),
        subRoles.among(toSubRoles.map((invite) => invite.role)),
        grantsNow([...new Set(all.map((invite) => invite.invitedBy))]),
      ]);
      const heldBy = Map.groupBy(held, (grant) => grant.accountId);
      const isStopped = ({ invitedBy, role }: InviteRecord, { area, found }: KnownPlace) => {
        const ofSender = heldBy.get(invitedBy) ?? [];
        // Where the place is could not be read now: only a sender with no role at all is sure.
        if (!found && ofSender.length > 0) return false;
        return givingGrant(ofSender, { role, area }) === undefined;
      };
      const view = (invite: InviteRecord) => {
        const place = placeOf(invite.scope);
        return viewOf(invite, itsSubRole(invite.role), place.view, isStopped(invite, place));
      };
      return { invites: toRoles.map(view), subRoleInvites: toSubRoles.map(view) };
    },

    async create({ name, email, role, placeCode, lastDay }: NewInvite, by: Appointer) {
      const { emailNorm } = emailOrRefuse(email);
      const now = clock.now();
      checkLastDay(lastDay, now);
      const place = await places.forRole(role, placeCode, by.call);
      const lets = appointingGrant(by.reach(place.area), role);
      const context = by.contextWith(lets);
      const subRole = await subRoleOf(role);
      await refuseUnlessAllowed(emailNorm, lets);
      const taken = await takenBy(emailNorm, by);
      if (taken !== undefined) throw taken;
      const { code, fields } = newCode(now);
      const invite: InviteRecord = {
        _id: new ObjectId(),
        emailNorm,
        name,
        role,
        scope: scopeOf(role, placeCode),
        lastDay,
        invitedBy: by.accountId,
        createdAt: now,
        ...fields,
      };
      await withTransaction(
        client,
        async (session) => {
          if (isSubRoleId(role) && !(await subRoles.hold(role, session))) throw subRoleNotFound();
          await storeOf(role).insertOne(invite, { session });
          await audit(session, 'invite.created', invite, subRole, context);
        },
        { clock },
      ).catch(async (error: unknown) => {
        // Made by someone else since it was looked for.
        if (isDuplicateKey(error)) throw (await takenBy(emailNorm, by)) ?? inviteExists();
        throw error;
      });
      return viewOf(await send(invite, code, by.call), subRole, place.view);
    },

    async sendAgain(inviteId: string, by: Appointer) {
      const before = await byId(inviteId);
      const now = clock.now();
      const place = await places.forRole(before.role, codeOf(before), by.call);
      const lets = appointingGrant(by.reach(place.area), before.role);
      const context = by.contextWith(lets);
      if (before.lastDay < istDay(now)) {
        throw validationFailed([
          {
            path: 'lastDay',
            message: 'The last day of this role has passed. Cancel the invite and make a new one.',
          },
        ]);
      }
      const subRole = await subRoleOf(before.role);
      await refuseUnlessAllowed(before.emailNorm, lets);
      const { code, fields } = newCode(now);
      const invite: InviteRecord = { ...before, ...fields, invitedBy: by.accountId };
      await withTransaction(
        client,
        async (session) => {
          const written = await storeOf(before.role).updateOne(
            { _id: before._id },
            { $set: { ...fields, invitedBy: by.accountId } },
            { session },
          );
          // Accepted or cancelled since it was read.
          if (written.matchedCount !== 1) throw notFound();
          await audit(session, 'invite.sentAgain', invite, subRole, context);
        },
        { clock },
      );
      return viewOf(await send(invite, code, by.call), subRole, place.view);
    },

    async cancel(inviteId: string, by: Appointer) {
      const invite = await byId(inviteId);
      const { area } = (await places.known([invite.scope], by.call))(invite.scope);
      const context = by.contextWith(appointingGrant(by.reach(area), invite.role));
      const subRole = await subRoleOf(invite.role);
      await withTransaction(
        client,
        async (session) => {
          const gone = await storeOf(invite.role).deleteOne({ _id: invite._id }, { session });
          if (gone.deletedCount !== 1) throw notFound();
          await audit(session, 'invite.cancelled', invite, subRole, context);
        },
        { clock },
      );
    },

    async start(codeHash: string, app: App, call: CallContext) {
      const invite = await inAny(live(codeHash, clock.now()));
      if (invite === null) throw setupInvalid();
      checkApp(invite.role, app);
      if (!(await allowlist.isAllowed(invite.emailNorm))) throw notAllowlisted();
      const { held, area } = await areaForSender(invite, call);
      if (givingGrant(held, { role: invite.role, area }) === undefined) throw setupInvalid();
      const secret = newTotpSecret();
      const pendingSecret = authenticators.sealPending(secret, {
        collection: nameOf(invite.role),
        recordId: codeHash,
      });
      // One conditional write: an invite accepted, sent again or run out by now gets no secret.
      const kept = await storeOf(invite.role).updateOne(live(codeHash, clock.now()), {
        $set: { pendingSecret },
      });
      if (kept.matchedCount !== 1) throw setupInvalid();
      return { email: invite.emailNorm, secret };
    },

    async accept({ codeHash, password, code, app, context }: AcceptInvite) {
      const invite = await inAny(live(codeHash, clock.now()));
      if (invite === null || invite.pendingSecret === null) throw setupInvalid();
      const { emailNorm, name, role, pendingSecret } = invite;
      const waiting = storeOf(role);
      checkApp(role, app);
      if (!(await allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      // The password's own checks first (SR-013): a 400 that says why, with no try taken.
      const prepared = await credentials.prepare(password);
      const secret = authenticators.openPending(pendingSecret, {
        collection: nameOf(role),
        recordId: codeHash,
      });
      // A new secret has used no code yet.
      const step = verifyTotp(secret, code, { now: clock.now().getTime(), after: 0 });
      if (step === undefined) {
        await waiting.updateOne(live(codeHash, clock.now()), { $inc: { attempts: 1 } });
        throw codeWrong();
      }
      const roleText = roleTextOf(role, await subRoleOf(role));
      const { area } = await areaForSender(invite, {
        actor: undefined,
        requestId: context.requestId,
      });
      const done = await withTransaction(
        client,
        async (session) => {
          // A sub-role with an invite is never deleted, so this one is there (D-546 rule 4).
          const spent = await waiting.deleteOne(
            { ...live(codeHash, clock.now()), pendingSecret },
            { session },
          );
          if (spent.deletedCount !== 1) throw setupInvalid();
          // Asked here and not before: a sender taken away at this moment is one or the other.
          const sender = { accountId: invite.invitedBy, role, area };
          if (!(await grants.stillGives(sender, session))) throw setupInvalid();
          const account = await accounts.create(
            {
              family: 'staff',
              emailNorm,
              personId: await accounts.personOf(emailNorm, session),
              name,
            },
            session,
          );
          const accountId = account._id.toHexString();
          const grant = await grants.give(
            {
              accountId,
              role,
              code: codeOf(invite),
              validUntil: endOf(invite.lastDay),
              grantedBy: invite.invitedBy,
            },
            session,
          );
          // A new account has no grant yet, so it always gets one.
          if (grant === undefined) throw setupInvalid();
          await credentials.save(accountId, prepared, session);
          const recoveryCodes = await authenticators.enroll({ accountId, secret, step }, session);
          const target = { type: 'account', id: accountId };
          const own = { target, version: 0, before: null, context, accountId };
          await appendAudit(outbox, db, session, {
            ...own,
            name: 'invite.accepted',
            after: grantFields(roleText, grant),
          });
          await appendAudit(outbox, db, session, {
            ...own,
            name: 'authenticator.enrolled',
            after: { purpose: 'invite' },
          });
          return { accountId, recoveryCodes, grant };
        },
        { clock },
      );
      await notify.raiseAlert(grantGivenAlert(done.grant, roleText), {
        actor: undefined,
        requestId: context.requestId,
      });
      return { accountId: done.accountId, recoveryCodes: done.recoveryCodes };
    },
  });
}
